import { Router } from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { bmi, clinicToday, dateFromYmd, fahrenheitToCelsius, vitalError } from '../../utils/domain';
import { audit, clientIp, emitQueue, HttpError, persistVitalAlerts, prisma } from '../../lib';
import { recordReminderDispatch } from '../../jobs/reminder-dispatch';
import { authed, canViewClinical, parse, requireAuth, requireRole, wrap } from '../../middleware/auth';
import { consultationBody } from '../../utils/schemas';
import { signatureStrokes } from '../../utils/signature';
import { snapshot, ownVisit, assertDoctorOwns, visitFollowUp } from './shared';
import { prescriptionPrintData } from '../prescriptions/pdf';
import { vitalBody } from '../vitals/schema';

const router = Router();
router.use(requireAuth);

router.get(
  '/dashboard',
  requireRole('DOCTOR', 'ADMIN', 'RECEPTIONIST'),
  wrap(async (req, res) => {
    const user = authed(req);
    const clinic = await prisma.clinic.findUniqueOrThrow({ where: { id: user.clinicId } });
    const today = clinicToday(clinic.timezone);
    const tokenDate = dateFromYmd(today);
    const entries = await prisma.queueEntry.findMany({
      where: {
        clinicId: user.clinicId,
        OR: user.role === 'DOCTOR' ? [
          { tokenDate },
          { status: { in: ['CALLED', 'IN_CONSULTATION'] }, visit: { doctorId: user.id } },
        ] : [{ tokenDate }],
      },
      include: {
        visit: {
          include: {
            patient: { select: { id: true, fullName: true, patientCode: true, sex: true, ageYears: true, dateOfBirth: true, mobile: true, allergies: true } },
            doctor: { select: { id: true, name: true } },
            vitals: { orderBy: { recordedAt: 'desc' }, take: 1 },
          },
        },
      },
    });
    const todayEntries = entries.filter((entry) => entry.tokenDate.getTime() === tokenDate.getTime());
    const count = (status: string) => todayEntries.filter((entry) => entry.status === status).length;
    const active = entries.find(
      (entry) =>
        (entry.status === 'IN_CONSULTATION' || entry.status === 'CALLED') && entry.visit.doctorId === user.id,
    );
    const waiting = todayEntries
      .filter((entry) => ['WAITING', 'REGISTERED'].includes(entry.status) && (!entry.visit.doctorId || entry.visit.doctorId === user.id))
      .sort((a, b) => (a.priority === b.priority ? a.position - b.position : a.priority === 'EMERGENCY' ? -1 : 1));
    const [reportReviews, followUps, alerts] = await Promise.all([
      prisma.labReport.findMany({
        where: { clinicId: user.clinicId, reviewedAt: null },
        orderBy: { reportedAt: 'desc' },
        take: 20,
        include: {
          patient: { select: { id: true, fullName: true, patientCode: true } },
          labOrder: { select: { id: true, testName: true, status: true } },
        },
      }),
      prisma.followUpTask.findMany({
        where: {
          clinicId: user.clinicId,
          status: { in: ['PENDING', 'RESCHEDULED'] },
          dueDate: { lte: tokenDate },
        },
        orderBy: { dueDate: 'asc' },
        take: 20,
        include: { patient: { select: { id: true, fullName: true, patientCode: true, mobile: true } } },
      }),
      prisma.clinicalAlert.findMany({
        where: { clinicId: user.clinicId, state: { in: ['GENERATED', 'ACKNOWLEDGED'] } },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: { patient: { select: { id: true, fullName: true, patientCode: true } } },
      }),
    ]);
    res.json({
      date: today,
      counts: {
        waiting: count('WAITING') + count('REGISTERED'),
        called: count('CALLED'),
        inConsultation: count('IN_CONSULTATION'),
        completed: count('COMPLETED'),
        noShow: count('NO_SHOW'),
        cancelled: count('CANCELLED'),
      },
      active: active ?? null,
      next: waiting[0] ?? null,
      waiting,
      completed: todayEntries.filter((entry) => entry.status === 'COMPLETED' && entry.visit.doctorId === user.id)
        .sort((a, b) => (b.completedAt?.getTime() ?? 0) - (a.completedAt?.getTime() ?? 0)).slice(0, 20),
      reportReviews: canViewClinical(user.role) || user.role === 'LAB' ? reportReviews : [],
      followUps,
      alerts,
    });
  }),
);

router.get(
  '/visits/:id',
  wrap(async (req, res) => {
    const user = authed(req);
    const visit = await ownVisit(user.clinicId, req.params.id);
    const clinical = canViewClinical(user.role);
    const history = req.query.history === '0' ? [] : await prisma.visit.findMany({
      where: { clinicId: user.clinicId, patientId: visit.patientId, id: { not: visit.id } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        doctor: { select: { id: true, name: true } },
        consultation: true,
        vitals: { orderBy: { recordedAt: 'desc' }, take: 1 },
        prescriptions: {
          where: { status: 'APPROVED' },
          orderBy: { version: 'desc' },
          omit: { approvalKey: true, approvalDigest: true, printSnapshot: true },
          include: { items: { orderBy: { sortOrder: 'asc' } } },
        },
      },
    });
    await audit(prisma, {
      clinicId: user.clinicId,
      userId: user.id,
      action: 'visit.view',
      entityType: 'Visit',
      entityId: visit.id,
      ip: clientIp(req),
    });
    const hideClinical = !clinical;
    res.json({
      access: clinical ? 'clinical' : user.role === 'LAB' ? 'laboratory' : 'operational',
      visit: {
        id: visit.id,
        createdAt: visit.createdAt,
        chiefComplaint: visit.chiefComplaint,
        doctor: visit.doctor,
        queue: visit.queue,
        vitals: visit.vitals,
        patient: {
          ...visit.patient,
          medicalHistory: clinical ? visit.patient.medicalHistory : null,
        },
        consultation: hideClinical ? null : visit.consultation,
        followUp: clinical ? visitFollowUp(visit) : null,
        prescriptions: hideClinical
          ? visit.prescriptions.map((prescription) => ({
              id: prescription.id,
              status: prescription.status,
              version: prescription.version,
              approvedAt: prescription.approvedAt,
            }))
          : visit.prescriptions,
        alerts: visit.alerts,
        labOrders: visit.labOrders.map(({ reports, ...order }) => ({
          ...order,
          reports: clinical || user.role === 'LAB' ? reports : [],
        })),
      },
      history: history.map((item) => ({
        id: item.id,
        createdAt: item.createdAt,
        chiefComplaint: item.chiefComplaint,
        doctor: item.doctor,
        vitals: item.vitals[0] ?? null,
        diagnosis: clinical ? item.consultation?.diagnosis ?? null : null,
        treatmentPlan: clinical ? item.consultation?.treatmentPlan ?? null : null,
        symptoms: clinical ? item.consultation?.symptoms ?? null : null,
        prescriptions: clinical ? item.prescriptions : [],
      })),
    });
  }),
);

router.put(
  '/visits/:id/consultation',
  requireRole('DOCTOR'),
  wrap(async (req, res) => {
    const user = authed(req);
    const body = parse(consultationBody, req.body);
    await saveConsultation(user, req.params.id, body, false, clientIp(req));
    emitQueue(req.app, user.clinicId);
    res.json(await presentSaved(user.clinicId, req.params.id));
  }),
);

router.post(
  '/visits/:id/vitals',
  requireRole('DOCTOR', 'RECEPTIONIST', 'ADMIN'),
  wrap(async (req, res) => {
    const user = authed(req);
    const body = parse(vitalBody.extend({ patientId: z.string().min(1).optional() }), req.body);
    const error = vitalError(body);
    if (error) throw new HttpError(400, error);
    const { temperatureF, source, patientId, ...measurements } = body;
    const readings = [body.systolic, body.diastolic, body.pulse, body.weightKg, body.heightCm, body.glucose, body.spo2, temperatureF];
    if (readings.every((value) => value == null)) throw new HttpError(400, 'Enter at least one measurement');
    const vital = await prisma.$transaction(async (tx) => {
      const visit = await tx.visit.findFirst({
        where: { id: req.params.id, clinicId: user.clinicId },
        include: { queue: true },
      });
      if (!visit) throw new HttpError(404, 'Visit not found');
      if (patientId && visit.patientId !== patientId) throw new HttpError(409, 'The visit does not belong to the selected patient');
      if (user.role === 'DOCTOR') {
        if (visit.doctorId !== user.id || visit.queue?.status !== 'IN_CONSULTATION') {
          throw new HttpError(409, 'Start this consultation before recording vitals');
        }
      } else if (!patientId || !visit.queue || !['REGISTERED', 'WAITING', 'CALLED'].includes(visit.queue.status)) {
        throw new HttpError(409, 'Choose this patient’s waiting or called visit before recording vitals');
      }
      const created = await tx.vital.create({
        data: {
          ...measurements,
          visitId: visit.id,
          recordedById: user.id,
          source: source ?? 'STAFF',
          temperatureC: temperatureF == null ? null : fahrenheitToCelsius(temperatureF),
          bmi: bmi(body.weightKg, body.heightCm),
        },
      });
      await persistVitalAlerts(tx, { clinicId: user.clinicId, patientId: visit.patientId, visitId: visit.id, vitalId: created.id, reading: created });
      await audit(tx, {
        clinicId: user.clinicId, userId: user.id, action: 'vitals.record', entityType: 'Vital',
        entityId: created.id, metadata: { visitId: visit.id }, ip: clientIp(req),
      });
      return created;
    }, { isolationLevel: 'Serializable' });
    emitQueue(req.app, user.clinicId);
    res.status(201).json({ vital });
  }),
);

router.post(
  '/visits/:id/finalize',
  requireRole('DOCTOR'),
  wrap(async (req, res) => {
    const user = authed(req);
    const body = parse(consultationBody, req.body);
    const approvalKey = parse(z.string().uuid().optional(), req.get('Idempotency-Key'));
    const approval = await saveConsultation(user, req.params.id, body, true, clientIp(req), approvalKey);
    if (!approval?.replayed) emitQueue(req.app, user.clinicId);
    res.json({ ...await presentSaved(user.clinicId, req.params.id), approval });
  }),
);

async function presentSaved(clinicId: string, visitId: string) {
  const visit = await ownVisit(clinicId, visitId);
  return {
    visitId: visit.id,
    chiefComplaint: visit.chiefComplaint,
    consultation: visit.consultation,
    prescriptions: visit.prescriptions,
    labOrders: visit.labOrders,
    queue: visit.queue,
    followUp: visitFollowUp(visit),
  };
}

type ConsultInput = z.infer<typeof consultationBody>;
async function saveConsultation(
  user: { id: string; clinicId: string; name: string; specialty: string | null; registrationNo: string | null },
  visitId: string,
  body: ConsultInput,
  finalize: boolean,
  ip: string | null,
  approvalKey?: string,
) {
  const followUpDate = body.followUpDate ? dateFromYmd(body.followUpDate) : body.followUpDate === null ? null : undefined;
  const approvalDigest = approvalKey ? createHash('sha256').update(JSON.stringify(body)).digest('hex') : undefined;
  // Approval persists more related records than a draft and may need more
  // database round trips on the hosted connection.
  return prisma.$transaction(async (tx) => {
    const visit = await ownVisit(user.clinicId, visitId, tx);
    const previous = visit.consultation;
    assertDoctorOwns(user.id, visit.doctorId);
    if (approvalKey) {
      const issued = await tx.prescription.findUnique({
        where: { visitId_approvalKey: { visitId, approvalKey } },
        select: { id: true, version: true, doctorId: true, approvalDigest: true },
      });
      if (issued) {
        if (issued.doctorId !== user.id || issued.approvalDigest !== approvalDigest) {
          throw new HttpError(409, 'The approval reference has already been used for a different request');
        }
        return { id: issued.id, version: issued.version, replayed: true };
      }
    }
    if (body.expectedUpdatedAt !== undefined && body.expectedUpdatedAt !== (previous?.updatedAt.toISOString() ?? null)) {
      throw new HttpError(409, 'This consultation changed since it was opened. Reload it before saving.');
    }
    if (previous?.status === 'FINALIZED') {
      if (!finalize) throw new HttpError(409, 'This record is finalized. Save a correction instead.');
      if (!body.reason || body.reason.length < 5) throw new HttpError(400, 'Add the reason for correcting this finalized record');
    } else if (visit.queue && (visit.queue.status !== 'IN_CONSULTATION' || visit.doctorId !== user.id)) {
      throw new HttpError(409, 'Start this consultation before saving');
    }
    if (body.chiefComplaint !== undefined) {
      await tx.visit.update({
        where: { id: visit.id },
        data: { chiefComplaint: body.chiefComplaint, doctorId: user.id },
      });
    } else if (!visit.doctorId) {
      await tx.visit.update({ where: { id: visit.id }, data: { doctorId: user.id } });
    }

    const activeFollowUp = visitFollowUp(visit);
    if (finalize && body.expectedFollowUpRevision !== undefined && body.expectedFollowUpRevision !== activeFollowUp.revision) {
      throw new HttpError(409, 'The follow-up changed since this consultation was opened. Check the latest schedule before approving.');
    }
    const scheduleChanged = followUpDate?.getTime() !== activeFollowUp.dueDate?.getTime();
    if (followUpDate && scheduleChanged
      && followUpDate.toISOString().slice(0, 10) < clinicToday(visit.clinic.timezone)) {
      throw new HttpError(400, 'Choose a follow-up date that is today or later');
    }
    const labTests = body.labTests ?? previous?.draftLabTests ?? [];
    const data = {
      doctorId: user.id,
      symptoms: body.symptoms === undefined ? previous?.symptoms ?? null : body.symptoms,
      symptomDuration: body.symptomDuration === undefined ? previous?.symptomDuration ?? null : body.symptomDuration,
      draftLabTests: finalize ? [] : labTests,
      examination: body.examination === undefined ? previous?.examination ?? null : body.examination,
      diagnosis: body.diagnosis === undefined ? previous?.diagnosis ?? null : body.diagnosis,
      clinicalNotes: body.clinicalNotes === undefined ? previous?.clinicalNotes ?? null : body.clinicalNotes,
      treatmentPlan: body.treatmentPlan === undefined ? previous?.treatmentPlan ?? null : body.treatmentPlan,
      followUpInstructions:
        body.followUpInstructions === undefined ? activeFollowUp.instructions : body.followUpInstructions,
      followUpDate: followUpDate === undefined ? activeFollowUp.dueDate : followUpDate,
      status: finalize ? 'FINALIZED' as const : 'DRAFT' as const,
      finalizedAt: finalize ? previous?.finalizedAt ?? new Date() : null,
      originalSnapshot:
        finalize && previous?.originalSnapshot
          ? (previous.originalSnapshot as Prisma.InputJsonValue)
          : finalize
            ? previous
              ? (snapshot(previous) as Prisma.InputJsonValue)
              : undefined
            : undefined,
    };
    if (finalize && ![data.diagnosis, data.symptoms, data.examination, data.clinicalNotes, data.treatmentPlan,
      body.chiefComplaint === undefined ? visit.chiefComplaint : body.chiefComplaint].some(Boolean)) {
      throw new HttpError(400, 'Record a clinical finding or complaint before completing the visit');
    }

    const consultation = previous
      ? await tx.consultation.update({ where: { id: previous.id }, data })
      : await tx.consultation.create({ data: { visitId: visit.id, ...data } });
    if (finalize && previous?.status !== 'FINALIZED') {
      await tx.consultation.update({
        where: { id: consultation.id },
        data: { originalSnapshot: snapshot(consultation) },
      });
    }

    if (finalize && previous?.status === 'FINALIZED') {
      await tx.amendment.create({
        data: {
          clinicId: user.clinicId,
          entityType: 'Consultation',
          entityId: consultation.id,
          reason: body.reason || 'Correction',
          before: snapshot(previous),
          after: snapshot(consultation),
          userId: user.id,
        },
      });
    }

    let approved: { id: string; version: number; replayed: false } | null = null;
    if (body.items || body.prescriptionNotes !== undefined || finalize) {
      const latest = visit.prescriptions[0];
      const items = (body.items ?? latest?.items ?? []).map((item, index) => ({
        medicineName: item.medicineName,
        brandName: item.brandName ?? null,
        formulation: item.formulation ?? null,
        strength: item.strength ?? null,
        dosage: item.dosage ?? null,
        route: item.route ?? null,
        frequency: item.frequency ?? null,
        duration: item.duration ?? null,
        quantity: item.quantity ?? null,
        instructions: item.instructions ?? null,
        mealTiming: item.mealTiming ?? null,
        sortOrder: index,
      }));
      const tests = new Map(visit.labOrders.map((order) => [order.testName.toLowerCase(), order.testName]));
      for (const name of labTests) if (!tests.has(name.toLowerCase())) tests.set(name.toLowerCase(), name);
      const version = latest?.status === 'APPROVED' && finalize ? latest.version + 1 : latest?.version ?? 1;
      const approvedAt = finalize ? new Date() : null;
      const signingDoctor = finalize ? await tx.user.findFirst({
        where: { id: user.id, clinicId: user.clinicId, role: 'DOCTOR', isActive: true },
        select: { name: true, registrationNo: true, specialty: true, prescriptionPhone: true, doctorSignature: { select: { strokes: true } } },
      }) : null;
      if (finalize && !signingDoctor) throw new HttpError(403, 'Doctor account is unavailable');
      const signature = signatureStrokes.safeParse(signingDoctor?.doctorSignature?.strokes);
      const prescriptionFields = {
        diagnosis: data.diagnosis,
        notes: body.prescriptionNotes === undefined ? latest?.notes ?? null : body.prescriptionNotes,
        followUpDate: data.followUpDate,
        followUpInstructions: data.followUpInstructions,
      };
      const shared = {
        doctorId: user.id,
        ...prescriptionFields,
        approvalKey,
        approvalDigest,
        signedMark: signature.success ? { create: { strokes: signature.data } } : undefined,
        printSnapshot: signingDoctor ? prescriptionPrintData(
          { ...prescriptionFields, version, approvedAt },
          {
            ...visit,
            chiefComplaint: body.chiefComplaint === undefined ? visit.chiefComplaint : body.chiefComplaint,
            symptoms: data.symptoms,
            examination: data.examination,
            vital: visit.vitals[0],
            labOrders: [...tests.values()].map((testName) => ({ testName })),
          },
          signingDoctor,
          items,
        ) as Prisma.InputJsonValue : undefined,
      };
      const shouldWrite = finalize || items.length > 0 || Boolean(shared.notes) || latest;
      if (shouldWrite && (!latest || (latest.status === 'APPROVED' && finalize))) {
        const row = await tx.prescription.create({
          data: {
            visitId: visit.id,
            ...shared,
            status: finalize ? 'APPROVED' : 'DRAFT',
            version,
            approvedAt,
            items: { create: items },
          },
        });
        if (finalize) approved = { id: row.id, version: row.version, replayed: false };
      } else if (shouldWrite && latest && latest.status === 'DRAFT') {
        await tx.prescriptionItem.deleteMany({ where: { prescriptionId: latest.id } });
        const row = await tx.prescription.update({
          where: { id: latest.id },
          data: {
            ...shared,
            status: finalize ? 'APPROVED' : 'DRAFT',
            approvedAt,
            items: { create: items },
          },
        });
        if (finalize) approved = { id: row.id, version: row.version, replayed: false };
      }
    }

    if (finalize && labTests.length) {
      const existing = await tx.labOrder.findMany({ where: { visitId: visit.id } });
      const have = new Set(existing.map((order) => order.testName.toLowerCase()));
      for (const testName of labTests) {
        if (have.has(testName.toLowerCase())) continue;
        await tx.labOrder.create({
          data: {
            clinicId: user.clinicId,
            patientId: visit.patientId,
            visitId: visit.id,
            doctorId: user.id,
            testName,
            status: 'ORDERED',
          },
        });
        have.add(testName.toLowerCase());
      }
    }

    if (finalize && data.followUpDate
      && (previous?.status !== 'FINALIZED' || body.followUpDate !== undefined || body.followUpInstructions !== undefined)) {
      const openTask = await tx.followUpTask.findFirst({
        where: { visitId: visit.id, status: { in: ['PENDING', 'RESCHEDULED'] } },
      });
      if (openTask) {
        const dateChanged = openTask.dueDate.getTime() !== data.followUpDate.getTime();
        const updated = await tx.followUpTask.update({
          where: { id: openTask.id },
          data: {
            dueDate: data.followUpDate,
            instructions: data.followUpInstructions,
            doctorId: user.id,
            reminderVersion: dateChanged ? { increment: 1 } : undefined,
          },
        });
        if (dateChanged) await recordReminderDispatch(tx, updated, visit.clinic.timezone);
      } else if (previous?.status !== 'FINALIZED' || followUpDate !== undefined) {
        const created = await tx.followUpTask.create({
          data: {
            clinicId: user.clinicId,
            patientId: visit.patientId,
            visitId: visit.id,
            doctorId: user.id,
            dueDate: data.followUpDate,
            instructions: data.followUpInstructions,
          },
        });
        await recordReminderDispatch(tx, created, visit.clinic.timezone);
      }
    }
    if (finalize && body.followUpDate === null) {
      await tx.followUpTask.updateMany({
        where: { visitId: visit.id, status: { in: ['PENDING', 'RESCHEDULED'] } },
        data: { status: 'CANCELLED', resolvedAt: new Date(), resolvedById: user.id },
      });
    }

    if (finalize && previous?.status !== 'FINALIZED' && visit.queue && !['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(visit.queue.status)) {
      await tx.queueEntry.update({
        where: { id: visit.queue.id },
        data: { status: 'COMPLETED', completedAt: new Date(), startedAt: visit.queue.startedAt ?? new Date() },
      });
      await tx.visit.update({ where: { id: visit.id }, data: { completedAt: new Date(), doctorId: user.id } });
    }

    await audit(tx, {
      clinicId: user.clinicId,
      userId: user.id,
      action: finalize ? (previous?.status === 'FINALIZED' ? 'consultation.amend' : 'consultation.finalize') : 'consultation.save',
      entityType: 'Consultation',
      entityId: consultation.id,
      metadata: { visitId: visit.id, reason: body.reason ?? null },
      ip,
    });
    return approved;
  }, { isolationLevel: 'Serializable', timeout: finalize ? 15_000 : 5_000 });
}

router.post(
  '/alerts/:id/acknowledge',
  requireRole('DOCTOR', 'ADMIN', 'RECEPTIONIST'),
  wrap(async (req, res) => {
    const user = authed(req);
    const alert = await prisma.clinicalAlert.findFirst({ where: { id: req.params.id, clinicId: user.clinicId } });
    if (!alert) throw new HttpError(404, 'Alert not found');
    const updated = await prisma.clinicalAlert.update({
      where: { id: alert.id },
      data: { state: alert.state === 'RESOLVED' ? 'RESOLVED' : 'ACKNOWLEDGED', acknowledgedAt: new Date(), acknowledgedBy: user.id },
    });
    res.json({ alert: updated });
  }),
);

router.post(
  '/alerts/:id/resolve',
  requireRole('DOCTOR', 'ADMIN'),
  wrap(async (req, res) => {
    const user = authed(req);
    const alert = await prisma.clinicalAlert.findFirst({ where: { id: req.params.id, clinicId: user.clinicId } });
    if (!alert) throw new HttpError(404, 'Alert not found');
    const updated = await prisma.clinicalAlert.update({
      where: { id: alert.id },
      data: { state: 'RESOLVED', resolvedAt: new Date(), resolvedBy: user.id },
    });
    res.json({ alert: updated });
  }),
);

export default router;
