import { Router } from 'express';
import { z } from 'zod';
import type { Prisma, Priority, RecordSource, VisitType } from '@prisma/client';
import {
  bmi,
  clinicToday,
  dateFromYmd,
  fahrenheitToCelsius,
  sortQueue,
  vitalError,
  zonedStart,
} from '../../utils/domain';
import { audit, clientIp, emitQueue, HttpError, persistVitalAlerts, prisma } from '../../lib';
import { authed, parse, requireAuth, requireRole, wrap } from '../../middleware/auth';
import { vitalBody } from '../vitals/schema';
import { isCalendarDate } from '../../utils/schemas';

const router = Router();
router.use(requireAuth);

const queueInclude = {
  visit: {
    include: {
      patient: {
        select: {
          id: true,
          patientCode: true,
          fullName: true,
          sex: true,
          dateOfBirth: true,
          ageYears: true,
          mobile: true,
          allergies: true,
        },
      },
      doctor: { select: { id: true, name: true } },
      vitals: {
        orderBy: { recordedAt: 'desc' as const },
        take: 1,
        include: { recordedBy: { select: { id: true, name: true } } },
      },
    },
  },
} satisfies Prisma.QueueEntryInclude;

function presentQueue<T extends { priority: 'EMERGENCY' | 'NORMAL'; position: number }>(entries: T[]) {
  return sortQueue(entries);
}

async function clinicDay(clinicId: string, now = new Date()) {
  const clinic = await prisma.clinic.findUnique({ where: { id: clinicId }, select: { timezone: true } });
  const timeZone = clinic?.timezone || 'Asia/Kolkata';
  const ymd = clinicToday(timeZone, now);
  return { timeZone, ymd, tokenDate: dateFromYmd(ymd), dayStart: zonedStart(ymd, timeZone) };
}

export async function loadQueue(clinicId: string, ymd?: string) {
  const day = await clinicDay(clinicId);
  const tokenDate = ymd ? dateFromYmd(ymd) : day.tokenDate;
  const entries = await prisma.queueEntry.findMany({
    where: { clinicId, tokenDate },
    include: queueInclude,
    orderBy: { position: 'asc' },
  });
  return { date: ymd ?? day.ymd, entries: presentQueue(entries) };
}

router.get(
  '/',
  requireRole('DOCTOR', 'RECEPTIONIST', 'ADMIN'),
  wrap(async (req, res) => {
    const user = authed(req);
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    if (date !== undefined && !isCalendarDate(date)) throw new HttpError(400, 'Choose a valid queue date');
    res.json(await loadQueue(user.clinicId, date));
  }),
);

router.post(
  '/',
  requireRole('RECEPTIONIST', 'ADMIN', 'DOCTOR'),
  wrap(async (req, res) => {
    const user = authed(req);
    const body = parse(
      z.object({
        patientId: z.string().min(1),
        chiefComplaint: z.string().trim().min(3, 'Enter the reason for the visit').max(500),
        visitType: z.enum(['WALK_IN', 'APPOINTMENT']).optional(),
        scheduledAt: z.string().datetime().optional().nullable(),
        doctorId: z.string().optional().nullable(),
        priority: z.enum(['NORMAL', 'EMERGENCY']).optional(),
        priorityReason: z.string().trim().max(300).optional().nullable(),
        visitDate: z.string().refine(isCalendarDate, 'Choose a valid queue date').optional(),
        vitals: vitalBody.optional(),
      }),
      req.body,
    );
    if (body.priority === 'EMERGENCY' && !body.priorityReason) {
      throw new HttpError(400, 'Record why this visit is an emergency');
    }
    const complaintError = body.vitals ? vitalError(body.vitals) : null;
    if (complaintError) throw new HttpError(400, complaintError);

    const patient = await prisma.patient.findFirst({
      where: { id: body.patientId, clinicId: user.clinicId },
      select: { id: true },
    });
    if (!patient) throw new HttpError(404, 'Patient not found');

    let doctorId: string | null = null;
    if (body.doctorId) {
      const doctor = await prisma.user.findFirst({
        where: { id: body.doctorId, clinicId: user.clinicId, role: 'DOCTOR', isActive: true },
      });
      if (!doctor) throw new HttpError(400, 'Choose a doctor from this clinic');
      doctorId = doctor.id;
    }

    const day = await clinicDay(user.clinicId);
    const tokenDate = body.visitDate ? dateFromYmd(body.visitDate) : day.tokenDate;
    const created = await prisma.$transaction(async (tx) => {
      const open = await tx.queueEntry.findFirst({
        where: {
          clinicId: user.clinicId,
          status: { in: ['REGISTERED', 'WAITING', 'CALLED', 'IN_CONSULTATION'] },
          visit: { patientId: patient.id },
        },
      });
      if (open) throw new HttpError(409, 'This patient is already in an open queue');
      const last = await tx.queueEntry.aggregate({
        where: { clinicId: user.clinicId, tokenDate },
        _max: { tokenNumber: true, position: true },
      });
      const visit = await tx.visit.create({
        data: {
          clinicId: user.clinicId,
          patientId: patient.id,
          doctorId,
          visitType: (body.visitType ?? 'WALK_IN') as VisitType,
          chiefComplaint: body.chiefComplaint,
          scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null,
        },
      });
      let vitalId: string | null = null;
      if (body.vitals && hasMeasurement(body.vitals)) {
        const temperatureC = body.vitals.temperatureF == null ? null : fahrenheitToCelsius(body.vitals.temperatureF);
        const vital = await tx.vital.create({
          data: {
            visitId: visit.id,
            systolic: body.vitals.systolic ?? null,
            diastolic: body.vitals.diastolic ?? null,
            glucose: body.vitals.glucose ?? null,
            glucoseType: body.vitals.glucoseType ?? null,
            weightKg: body.vitals.weightKg ?? null,
            heightCm: body.vitals.heightCm ?? null,
            bmi: bmi(body.vitals.weightKg, body.vitals.heightCm),
            temperatureC,
            spo2: body.vitals.spo2 ?? null,
            pulse: body.vitals.pulse ?? null,
            source: (body.vitals.source ?? 'STAFF') as RecordSource,
            notes: body.vitals.notes ?? null,
            recordedById: user.id,
          },
        });
        vitalId = vital.id;
        await persistVitalAlerts(tx, {
          clinicId: user.clinicId,
          patientId: patient.id,
          visitId: visit.id,
          vitalId: vital.id,
          reading: {
            systolic: vital.systolic,
            diastolic: vital.diastolic,
            glucose: vital.glucose,
            temperatureC: vital.temperatureC,
            spo2: vital.spo2,
            pulse: vital.pulse,
          },
        });
      }
      const entry = await tx.queueEntry.create({
        data: {
          clinicId: user.clinicId,
          visitId: visit.id,
          tokenNumber: (last._max.tokenNumber ?? 0) + 1,
          tokenDate,
          position: (last._max.position ?? 0) + 1,
          status: 'WAITING',
          priority: (body.priority ?? 'NORMAL') as Priority,
          priorityReason: body.priorityReason ?? null,
        },
        include: queueInclude,
      });
      await audit(tx, {
        clinicId: user.clinicId,
        userId: user.id,
        action: 'visit.create',
        entityType: 'Visit',
        entityId: visit.id,
        metadata: { tokenNumber: entry.tokenNumber, vitalId, patientId: patient.id },
        ip: clientIp(req),
      });
      return entry;
    }, { isolationLevel: 'Serializable' });

    emitQueue(req.app, user.clinicId);
    res.status(201).json({ entry: created });
  }),
);

router.patch(
  '/:id',
  requireRole('RECEPTIONIST', 'DOCTOR', 'ADMIN'),
  wrap(async (req, res) => {
    const user = authed(req);
    const body = parse(
      z.object({
        status: z.enum(['WAITING', 'CANCELLED', 'NO_SHOW']).optional(),
        priority: z.enum(['NORMAL', 'EMERGENCY']).optional(),
        priorityReason: z.string().trim().max(300).optional().nullable(),
        statusNote: z.string().trim().max(300).optional().nullable(),
        reason: z.string().trim().min(3, 'Add a short reason for this queue change'),
        expectedUpdatedAt: z.string().datetime().optional(),
      }),
      req.body,
    );
    const updated = await prisma.$transaction(async (tx) => {
      const entry = await tx.queueEntry.findFirst({
        where: { id: req.params.id, clinicId: user.clinicId },
        include: { visit: true },
      });
      if (!entry) throw new HttpError(404, 'Queue entry not found');
      if (body.expectedUpdatedAt && body.expectedUpdatedAt !== entry.updatedAt.toISOString()) {
        throw new HttpError(409, 'The queue entry changed. Check the latest status before making another change.');
      }
      if (entry.status === 'COMPLETED') throw new HttpError(400, 'This visit is already complete');
      const priority = body.priority ?? entry.priority;
      const priorityReason = body.priorityReason === undefined ? entry.priorityReason : body.priorityReason;
      if (priority === 'EMERGENCY' && !priorityReason) throw new HttpError(400, 'Record why this visit is an emergency');
      if (body.status === 'WAITING') {
        if (!['NO_SHOW', 'CANCELLED', 'CALLED', 'IN_CONSULTATION'].includes(entry.status)) {
          throw new HttpError(400, 'This visit cannot be returned to the waiting list');
        }
        const open = await tx.queueEntry.findFirst({
          where: {
            clinicId: user.clinicId,
            id: { not: entry.id },
            status: { in: ['REGISTERED', 'WAITING', 'CALLED', 'IN_CONSULTATION'] },
            visit: { patientId: entry.visit.patientId },
          },
        });
        if (open) throw new HttpError(409, 'This patient already has another open queue entry');
      }
      const changed = await tx.queueEntry.update({
        where: { id: entry.id },
        data: {
          status: body.status,
          priority,
          priorityReason: priority === 'EMERGENCY' ? priorityReason : null,
          statusNote: body.statusNote,
          calledAt: body.status === 'WAITING' ? null : undefined,
          startedAt: body.status === 'WAITING' ? null : undefined,
        },
        include: queueInclude,
      });
      await audit(tx, {
        clinicId: user.clinicId,
        userId: user.id,
        action: 'queue.update',
        entityType: 'QueueEntry',
        entityId: entry.id,
        metadata: { reason: body.reason, from: entry.status, to: changed.status, priority: changed.priority },
        ip: clientIp(req),
      });
      return changed;
    }, { isolationLevel: 'Serializable' });
    emitQueue(req.app, user.clinicId);
    res.json({ entry: updated });
  }),
);

router.post(
  '/:id/reorder',
  requireRole('RECEPTIONIST', 'DOCTOR', 'ADMIN'),
  wrap(async (req, res) => {
    const user = authed(req);
    const body = parse(
      z.object({
        direction: z.enum(['up', 'down']),
        reason: z.string().trim().min(3, 'Add a short reason for the queue change'),
        expectedUpdatedAt: z.string().datetime().optional(),
      }),
      req.body,
    );
    const tokenDate = await prisma.$transaction(async (tx) => {
      const entry = await tx.queueEntry.findFirst({
        where: { id: req.params.id, clinicId: user.clinicId, status: { in: ['REGISTERED', 'WAITING', 'CALLED'] } },
      });
      if (!entry) throw new HttpError(404, 'Only a waiting patient can be reordered');
      if (body.expectedUpdatedAt && body.expectedUpdatedAt !== entry.updatedAt.toISOString()) {
        throw new HttpError(409, 'The queue entry moved. Check the latest queue before moving it again.');
      }
      const entries = presentQueue(await tx.queueEntry.findMany({
        where: {
          clinicId: user.clinicId,
          tokenDate: entry.tokenDate,
          priority: entry.priority,
          status: { in: ['REGISTERED', 'WAITING', 'CALLED'] },
        },
      }));
      const index = entries.findIndex((item) => item.id === entry.id);
      const neighbor = entries[index + (body.direction === 'up' ? -1 : 1)];
      if (!neighbor) throw new HttpError(400, 'There is no neighbouring patient in the same priority group');
      await tx.queueEntry.update({ where: { id: entry.id }, data: { position: neighbor.position } });
      await tx.queueEntry.update({ where: { id: neighbor.id }, data: { position: entry.position } });
      await audit(tx, {
        clinicId: user.clinicId,
        userId: user.id,
        action: 'queue.reorder',
        entityType: 'QueueEntry',
        entityId: entry.id,
        metadata: { reason: body.reason, direction: body.direction, swappedWith: neighbor.id },
        ip: clientIp(req),
      });
      return entry.tokenDate.toISOString().slice(0, 10);
    }, { isolationLevel: 'Serializable' });
    emitQueue(req.app, user.clinicId);
    res.json(await loadQueue(user.clinicId, tokenDate));
  }),
);

router.post(
  '/call-next',
  requireRole('DOCTOR'),
  wrap(async (req, res) => {
    const user = authed(req);
    const day = await clinicDay(user.clinicId);
    const entry = await prisma.$transaction(async (tx) => {
      const busy = await tx.queueEntry.findFirst({
        where: {
          clinicId: user.clinicId,
          status: { in: ['CALLED', 'IN_CONSULTATION'] },
          visit: { doctorId: user.id },
        },
      });
      if (busy) throw new HttpError(409, 'Finish or return the current patient before calling the next one');

      const waiting = presentQueue(
        await tx.queueEntry.findMany({
          where: {
            clinicId: user.clinicId,
            tokenDate: day.tokenDate,
            status: { in: ['WAITING', 'REGISTERED'] },
            OR: [{ visit: { doctorId: null } }, { visit: { doctorId: user.id } }],
          },
          include: queueInclude,
        }),
      );
      const next = waiting[0];
      if (!next) throw new HttpError(404, 'No patients are waiting');

      const updated = await tx.queueEntry.update({
        where: { id: next.id },
        data: {
          status: 'CALLED',
          calledAt: new Date(),
          visit: { update: { doctorId: user.id } },
        },
        include: queueInclude,
      });
      await audit(tx, {
        clinicId: user.clinicId,
        userId: user.id,
        action: 'queue.call',
        entityType: 'QueueEntry',
        entityId: updated.id,
        ip: clientIp(req),
      });
      return updated;
    }, { isolationLevel: 'Serializable' });
    emitQueue(req.app, user.clinicId);
    res.json({ entry });
  }),
);

router.post(
  '/:id/start',
  requireRole('DOCTOR'),
  wrap(async (req, res) => {
    const user = authed(req);
    const updated = await prisma.$transaction(async (tx) => {
      const entry = await tx.queueEntry.findFirst({
        where: { id: req.params.id, clinicId: user.clinicId },
        include: { visit: true },
      });
      if (!entry) throw new HttpError(404, 'Queue entry not found');
      if (entry.visit.doctorId && entry.visit.doctorId !== user.id) {
        throw new HttpError(403, 'Another doctor is assigned to this patient');
      }
      if (!['WAITING', 'REGISTERED', 'CALLED', 'IN_CONSULTATION'].includes(entry.status)) {
        throw new HttpError(400, 'This visit is not open for consultation');
      }
      const other = await tx.queueEntry.findFirst({
        where: {
          clinicId: user.clinicId,
          id: { not: entry.id },
          status: { in: ['CALLED', 'IN_CONSULTATION'] },
          visit: { doctorId: user.id },
        },
      });
      if (other) throw new HttpError(409, 'Finish the current consultation before starting another');

      const current = await tx.queueEntry.update({
        where: { id: entry.id },
        data: {
          status: 'IN_CONSULTATION',
          calledAt: entry.calledAt ?? new Date(),
          startedAt: entry.startedAt ?? new Date(),
          visit: { update: { doctorId: user.id } },
        },
        include: queueInclude,
      });
      await audit(tx, {
        clinicId: user.clinicId,
        userId: user.id,
        action: 'queue.start',
        entityType: 'QueueEntry',
        entityId: entry.id,
        ip: clientIp(req),
      });
      return current;
    }, { isolationLevel: 'Serializable' });
    emitQueue(req.app, user.clinicId);
    res.json({ entry: updated });
  }),
);

function hasMeasurement(vital: {
  systolic?: number | null;
  diastolic?: number | null;
  glucose?: number | null;
  weightKg?: number | null;
  heightCm?: number | null;
  temperatureF?: number | null;
  spo2?: number | null;
  pulse?: number | null;
}) {
  return [
    vital.systolic,
    vital.diastolic,
    vital.glucose,
    vital.weightKg,
    vital.heightCm,
    vital.temperatureF,
    vital.spo2,
    vital.pulse,
  ].some((value) => value != null);
}

export default router;
