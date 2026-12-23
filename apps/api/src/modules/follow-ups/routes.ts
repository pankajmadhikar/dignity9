import { Router } from 'express';
import { z } from 'zod';
import { clinicToday, dateFromYmd } from '../../utils/domain';
import { audit, clientIp, HttpError, prisma } from '../../lib';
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
    const { followUpAfter, reportAfter } = parse(z.object({
      followUpAfter: cursor,
      reportAfter: cursor,
    }), req.query);
    const [followUps, reportReviews] = await Promise.all([
      prisma.followUpTask.findMany({
        where: { clinicId: user.clinicId, status: { in: ['PENDING', 'RESCHEDULED'] } },
        orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
        take: pageSize + 1,
        ...(followUpAfter ? { cursor: { id: followUpAfter }, skip: 1 } : {}),
        select: {
          id: true, dueDate: true, status: true, instructions: true,
          patient: { select: { id: true, fullName: true, patientCode: true, mobile: true } },
          doctor: { select: { id: true, name: true } },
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
      followUps: followUps.slice(0, pageSize),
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
      }),
      req.body,
    );
    const task = await prisma.followUpTask.findFirst({ where: { id: req.params.id, clinicId: user.clinicId } });
    if (!task) throw new HttpError(404, 'Follow-up not found');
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
      const row = await tx.followUpTask.update({
        where: { id: task.id, updatedAt: task.updatedAt },
        data: {
          status: body.status,
          dueDate: date,
          reminderVersion: schedule ? { increment: 1 } : undefined,
          resolvedAt: body.status === 'RESCHEDULED' ? null : new Date(),
          resolvedById: body.status === 'RESCHEDULED' ? null : user.id,
        },
      });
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
    res.json({ task: updated });
  }),
);


export default router;
