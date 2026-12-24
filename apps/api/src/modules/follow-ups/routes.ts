import { Router } from 'express';
import { z } from 'zod';
import { clinicToday, dateFromYmd } from '../../utils/domain';
import { audit, clientIp, emitQueue, HttpError, prisma } from '../../lib';
import { authed, parse, requireAuth, requireRole, wrap } from '../../middleware/auth';
import { recordReminderDispatch } from '../../jobs/reminder-dispatch';
import { isCalendarDate } from '../../utils/schemas';

const router = Router();
router.use(requireAuth);
const pageSize = 25;
const cursor = z.string().trim().min(1).max(80).optional();

router.get(
  '/tasks',
  requireRole('DOCTOR', 'ADMIN', 'RECEPTIONIST'),
  wrap(async (req, res) => {
    const user = authed(req);
    const { followUpAfter, reportAfter, followUpView } = parse(z.object({
      followUpAfter: cursor,
      reportAfter: cursor,
      followUpView: z.enum(['open', 'overdue', 'upcoming', 'closed']).default('open'),
    }), req.query);
    const clinic = await prisma.clinic.findUniqueOrThrow({ where: { id: user.clinicId }, select: { timezone: true } });
    const today = clinicToday(clinic.timezone);
    const day = dateFromYmd(today);
    const open = ['PENDING', 'RESCHEDULED'] as const;
    await Promise.all([
      followUpAfter && prisma.followUpTask.findFirst({ where: { id: followUpAfter, clinicId: user.clinicId }, select: { id: true } })
        .then((task) => { if (!task) throw new HttpError(400, 'Invalid follow-up page'); }),
      reportAfter && prisma.labReport.findFirst({ where: { id: reportAfter, clinicId: user.clinicId }, select: { id: true } })
        .then((report) => { if (!report) throw new HttpError(400, 'Invalid report page'); }),
    ]);
    const [followUps, reportReviews] = await Promise.all([
      prisma.followUpTask.findMany({
        where: {
          clinicId: user.clinicId,
          status: followUpView === 'closed' ? { notIn: [...open] } : { in: [...open] },
          dueDate: followUpView === 'overdue' ? { lt: day } : followUpView === 'upcoming' ? { gte: day } : undefined,
        },
        orderBy: followUpView === 'closed' ? [{ dueDate: 'desc' }, { id: 'desc' }] : [{ dueDate: 'asc' }, { id: 'asc' }],
        take: pageSize + 1,
        ...(followUpAfter ? { cursor: { id: followUpAfter }, skip: 1 } : {}),
        select: {
          id: true, dueDate: true, status: true, instructions: true, updatedAt: true, reminderVersion: true,
          patient: { select: { id: true, fullName: true, patientCode: true, mobile: true, consentSms: true, consentWhatsapp: true } },
          doctor: { select: { id: true, name: true } },
          dispatches: { take: 1, orderBy: { version: 'desc' }, select: { version: true, queuedAt: true } },
          notifications: { where: { clinicId: user.clinicId }, take: 5, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: { occurrenceKey: true, status: true, channel: true, updatedAt: true } },
        },
      }),
      prisma.labReport.findMany({
        where: { clinicId: user.clinicId, reviewedAt: null },
        orderBy: [{ reportedAt: 'desc' }, { id: 'desc' }],
        take: pageSize + 1,
        ...(reportAfter ? { cursor: { id: reportAfter }, skip: 1 } : {}),
        select: {
          id: true, fileName: true, reportedAt: true,
          patient: { select: { id: true, fullName: true, patientCode: true } },
          labOrder: { select: { testName: true } },
        },
      }),
    ]);
    res.json({
      today,
      followUps: followUps.slice(0, pageSize).map(({ dispatches, notifications, reminderVersion, ...task }) => {
        const occurrence = notifications.find((item) => item.occurrenceKey === `${task.id}-${reminderVersion}`);
        const dispatch = dispatches.find((item) => item.version === reminderVersion);
        return {
          ...task,
          reminderStatus: occurrence?.status ?? (followUpView === 'closed' ? null : dispatch?.queuedAt ? 'QUEUED' : dispatch ? 'SCHEDULED' : null),
          reminderHistory: notifications.map(({ status, channel, updatedAt }) => ({ status, channel, updatedAt })),
        };
      }),
      reportReviews: reportReviews.slice(0, pageSize),
      nextFollowUpAfter: followUps.length > pageSize ? followUps[pageSize - 1].id : null,
      nextReportAfter: reportReviews.length > pageSize ? reportReviews[pageSize - 1].id : null,
    });
  }),
);

router.patch(
  '/tasks/:id',
  requireRole('DOCTOR', 'RECEPTIONIST', 'ADMIN'),
  wrap(async (req, res) => {
    const user = authed(req);
    const body = parse(
      z.object({
        status: z.enum(['COMPLETED', 'RESCHEDULED', 'DECLINED', 'UNREACHABLE', 'CANCELLED']),
        followUpDate: z.string().refine(isCalendarDate, 'Choose a valid follow-up date').optional(),
        reason: z.string().trim().max(500).optional(),
        expectedUpdatedAt: z.string().datetime().optional(),
      }),
      req.body,
    );
    const task = await prisma.followUpTask.findFirst({ where: { id: req.params.id, clinicId: user.clinicId } });
    if (!task) throw new HttpError(404, 'Follow-up not found');
    if (body.expectedUpdatedAt && body.expectedUpdatedAt !== task.updatedAt.toISOString()) {
      throw new HttpError(409, 'This follow-up changed. Check the latest date and status.');
    }
    if (!['PENDING', 'RESCHEDULED'].includes(task.status)) {
      if (body.status !== task.status) throw new HttpError(409, 'This follow-up has already been closed');
      res.json({ task });
      return;
    }
    if (body.status === 'RESCHEDULED' && !body.followUpDate) throw new HttpError(400, 'Choose the new follow-up date');
    if (body.status === 'CANCELLED' && !body.reason) throw new HttpError(400, 'Enter a reason for cancelling the follow-up');
    const date = body.status === 'RESCHEDULED' && body.followUpDate ? dateFromYmd(body.followUpDate) : undefined;
    const schedule = date && date.getTime() !== task.dueDate.getTime();
    const clinic = schedule ? await prisma.clinic.findUniqueOrThrow({
      where: { id: user.clinicId }, select: { timezone: true },
    }) : null;
    if (date && clinic && date.toISOString().slice(0, 10) < clinicToday(clinic.timezone)) {
      throw new HttpError(400, 'Choose a follow-up date that is today or later');
    }
    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.followUpTask.updateMany({
        where: { id: task.id, updatedAt: task.updatedAt },
        data: {
          status: body.status,
          dueDate: date,
          reminderVersion: schedule ? { increment: 1 } : undefined,
          resolvedAt: body.status === 'RESCHEDULED' ? null : new Date(),
          resolvedById: body.status === 'RESCHEDULED' ? null : user.id,
        },
      });
      if (!changed.count) throw new HttpError(409, 'This follow-up changed. Check the latest date and status.');
      const row = await tx.followUpTask.findUniqueOrThrow({ where: { id: task.id } });
      await audit(tx, {
        clinicId: user.clinicId,
        userId: user.id,
        action: 'task.update',
        entityType: 'FollowUpTask',
        entityId: task.id,
        metadata: { status: body.status, reason: body.reason ?? null },
        ip: clientIp(req),
      });
      if (schedule && clinic) await recordReminderDispatch(tx, row, clinic.timezone);
      return row;
    });
    emitQueue(req.app, user.clinicId);
    res.json({ task: updated });
  }),
);


export default router;
