import { Router } from 'express';
import { z } from 'zod';
import type { Prisma, Role, Sex } from '@prisma/client';
import { ageFromDob, dateFromYmd, normalizeMobile } from '../../utils/domain';
import { audit, clientIp, HttpError, nextPatientCode, prisma, safeDownloadName } from '../../lib';
import { readStoredFile } from '../../integrations/storage';
import { authed, canViewClinical, parse, requireAuth, requireRole, wrap } from '../../middleware/auth';
import { patientBody } from '../../utils/schemas';
import { storeUpload, upload } from '../documents/upload';

const router = Router();
router.use(requireAuth);

router.get(
  '/documents/:documentId/file',
  wrap(async (req, res) => {
    const user = authed(req);
    const document = await prisma.document.findFirst({
      where: { id: req.params.documentId, clinicId: user.clinicId },
    });
    if (!document) throw new HttpError(404, 'Document not found');
    await audit(prisma, {
      clinicId: user.clinicId,
      userId: user.id,
      action: 'document.view',
      entityType: 'Document',
      entityId: document.id,
      ip: clientIp(req),
    });
    await sendStoredFile(res, document.storageKey, document.mimeType, document.fileName);
  }),
);

const patientSelect = {
  id: true,
  patientCode: true,
  fullName: true,
  dateOfBirth: true,
  ageYears: true,
  sex: true,
  mobile: true,
  address: true,
  emergencyContactName: true,
  emergencyContactPhone: true,
  allergies: true,
  medicalHistory: true,
  consentWhatsapp: true,
  consentSms: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PatientSelect;

type PatientRow = Prisma.PatientGetPayload<{ select: typeof patientSelect }>;

export function presentPatient(patient: PatientRow, role: Role) {
  return {
    ...patient,
    ageYears: patient.dateOfBirth ? ageFromDob(patient.dateOfBirth) : patient.ageYears,
    medicalHistory: canViewClinical(role) ? patient.medicalHistory : null,
  };
}

function duplicateCard(patient: PatientRow) {
  return {
    id: patient.id,
    patientCode: patient.patientCode,
    fullName: patient.fullName,
    mobile: patient.mobile,
    sex: patient.sex,
    dateOfBirth: patient.dateOfBirth,
    ageYears: patient.dateOfBirth ? ageFromDob(patient.dateOfBirth) : patient.ageYears,
  };
}

router.get(
  '/',
  wrap(async (req, res) => {
    const user = authed(req);
    const q = parse(z.string().trim().max(120).optional(), req.query.q) ?? '';
    const mobile = normalizeMobile(q);
    const digits = q.replace(/\D/g, '');
    const phoneLookup = mobile && /^\+?[\d ()-]+$/.test(q);
    const literal = q.replace(/[\\%_]/g, '\\$&');
    const patients = await prisma.patient.findMany({
      where: {
        clinicId: user.clinicId,
        ...(phoneLookup ? { mobile } : q
          ? {
              OR: [
                { fullName: { contains: literal, mode: 'insensitive' } },
                { patientCode: { contains: literal.toUpperCase(), mode: 'insensitive' } },
                ...(mobile ? [{ mobile }] : []),
                ...(digits.length >= 3 && !mobile ? [{ mobile: { contains: digits } }] : []),
              ],
            }
          : {}),
      },
      select: patientSelect,
      orderBy: { updatedAt: 'desc' },
      take: 20,
    });
    res.json({ patients: patients.map((patient) => presentPatient(patient, user.role)) });
  }),
);

router.post(
  '/',
  requireRole('RECEPTIONIST', 'ADMIN', 'DOCTOR'),
  wrap(async (req, res) => {
    const user = authed(req);
    const body = parse(patientBody, req.body);
    const mobile = normalizeMobile(body.mobile);
    if (!mobile) throw new HttpError(400, 'Enter a valid 10-digit Indian mobile number');
    const dateOfBirth = body.dateOfBirth ? dateFromYmd(body.dateOfBirth) : null;
    if (dateOfBirth && dateOfBirth.getTime() > Date.now()) throw new HttpError(400, 'Date of birth cannot be in the future');
    const ageYears = dateOfBirth ? null : (body.ageYears ?? null);
    if (!dateOfBirth && ageYears == null) throw new HttpError(400, 'Enter a date of birth or an age');

    const fullName = body.fullName.replace(/\s+/g, ' ').trim();
    const patient = await prisma.$transaction(async (tx) => {
      // Serialize registration in this clinic so the duplicate check and code
      // allocation see a previously committed registration from another desk.
      await tx.$queryRaw`SELECT id FROM "Clinic" WHERE id = ${user.clinicId} FOR NO KEY UPDATE`;
      const duplicates = await tx.patient.findMany({
        where: {
          clinicId: user.clinicId,
          OR: [
            { mobile },
            ...(dateOfBirth ? [{ fullName: { equals: fullName, mode: 'insensitive' as const }, dateOfBirth }] : []),
          ],
        },
        select: patientSelect,
        take: 5,
      });
      if (duplicates.length && !body.confirmDuplicate) {
        throw new HttpError(409, 'A matching patient already exists. Open that profile or confirm a new record.', {
          duplicates: duplicates.map(duplicateCard),
        });
      }
      const created = await tx.patient.create({
        data: {
          clinicId: user.clinicId,
          patientCode: await nextPatientCode(tx, user.clinicId),
          fullName,
          dateOfBirth,
          ageYears,
          sex: body.sex as Sex,
          mobile,
          address: body.address ?? null,
          emergencyContactName: body.emergencyContactName ?? null,
          emergencyContactPhone: body.emergencyContactPhone ?? null,
          allergies: body.allergies ?? null,
          medicalHistory: canViewClinical(user.role) ? body.medicalHistory ?? null : null,
          consentWhatsapp: body.consentWhatsapp ?? false,
          consentSms: body.consentSms ?? false,
        },
        select: patientSelect,
      });
      await audit(tx, {
        clinicId: user.clinicId,
        userId: user.id,
        action: 'patient.create',
        entityType: 'Patient',
        entityId: created.id,
        metadata: { patientCode: created.patientCode },
        ip: clientIp(req),
      });
      return created;
    }, { isolationLevel: 'ReadCommitted' });

    res.status(201).json({ patient: presentPatient(patient, user.role) });
  }),
);

router.get(
  '/:id',
  wrap(async (req, res) => {
    const user = authed(req);
    const { visitAfter: after, view } = parse(z.object({
      visitAfter: z.string().min(1).max(80).optional(),
      view: z.enum(['visits']).optional(),
    }), req.query);
    const visitsOnly = view === 'visits';
    const patient = await prisma.patient.findFirst({
      where: { id: req.params.id, clinicId: user.clinicId },
      select: patientSelect,
    });
    if (!patient) throw new HttpError(404, 'Patient not found');
    if (after && !await prisma.visit.findFirst({
      where: { id: after, patientId: patient.id, clinicId: user.clinicId },
      select: { id: true },
    })) throw new HttpError(400, 'This history cursor is not valid for this patient');

    const clinical = canViewClinical(user.role);
    const [visits, documents, labOrders, followUps, alerts, latestVital] = await Promise.all([
      prisma.visit.findMany({
        where: { patientId: patient.id, clinicId: user.clinicId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 51,
        ...(after ? { cursor: { id: after }, skip: 1 } : {}),
        include: {
          doctor: { select: { id: true, name: true } },
          queue: { select: { status: true, tokenNumber: true, priority: true } },
          consultation: clinical ? { select: { diagnosis: true, status: true } } : false,
          vitals: clinical ? {
            take: 1,
            orderBy: [{ recordedAt: 'desc' }, { id: 'desc' }],
            select: { id: true, recordedAt: true, systolic: true, diastolic: true, pulse: true, temperatureC: true,
              weightKg: true, heightCm: true, bmi: true, spo2: true, glucose: true },
          } : false,
          prescriptions: {
            where: { status: 'APPROVED' },
            orderBy: { version: 'desc' },
            select: { id: true, version: true, approvedAt: true },
          },
        },
      }),
      visitsOnly ? [] : prisma.document.findMany({
        where: { patientId: patient.id, clinicId: user.clinicId },
        orderBy: { createdAt: 'desc' },
        include: { uploadedBy: { select: { id: true, name: true } } },
      }),
      visitsOnly ? [] : prisma.labOrder.findMany({
        where: { patientId: patient.id, clinicId: user.clinicId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          reports: {
            orderBy: [{ reportedAt: 'desc' }, { id: 'desc' }],
            select: {
              id: true,
              fileName: true,
              mimeType: true,
              laboratory: true,
              reportedAt: true,
              reviewedAt: true,
              reviewNote: clinical || user.role === 'LAB' ? true : false,
            },
          },
        },
      }),
      visitsOnly || (!clinical && user.role !== 'RECEPTIONIST') ? [] : prisma.followUpTask.findMany({
        where: { patientId: patient.id, clinicId: user.clinicId },
        orderBy: [{ dueDate: 'desc' }, { id: 'desc' }],
        take: 20,
      }),
      visitsOnly ? [] : prisma.clinicalAlert.findMany({
        where: { patientId: patient.id, clinicId: user.clinicId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      clinical && !after && !visitsOnly ? prisma.vital.findFirst({
        where: { visit: { patientId: patient.id, clinicId: user.clinicId } },
        orderBy: [{ recordedAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true, recordedAt: true, systolic: true, diastolic: true, pulse: true, temperatureC: true,
          weightKg: true, heightCm: true, bmi: true, spo2: true, glucose: true,
        },
      }) : null,
    ]);

    await audit(prisma, {
      clinicId: user.clinicId,
      userId: user.id,
      action: 'patient.view',
      entityType: 'Patient',
      entityId: patient.id,
      ip: clientIp(req),
    });

    res.json({
      access: clinical ? 'clinical' : user.role === 'LAB' ? 'laboratory' : 'operational',
      patient: presentPatient(patient, user.role),
      latestVital,
      nextVisitAfter: visits.length > 50 ? visits[49].id : null,
      visits: visits.slice(0, 50).map((visit) => ({
        id: visit.id,
        createdAt: visit.createdAt,
        completedAt: visit.completedAt,
        visitType: visit.visitType,
        chiefComplaint: visit.chiefComplaint,
        doctor: visit.doctor,
        queue: visit.queue,
        diagnosis: clinical ? visit.consultation?.diagnosis ?? null : null,
        consultationStatus: clinical ? visit.consultation?.status ?? null : null,
        latestVital: clinical ? visit.vitals?.[0] ?? null : null,
        prescriptions: user.role === 'LAB' ? [] : visit.prescriptions,
      })),
      documents,
      labOrders,
      followUps: clinical || user.role === 'RECEPTIONIST' ? followUps : [],
      alerts,
    });
  }),
);

router.patch(
  '/:id',
  requireRole('RECEPTIONIST', 'ADMIN', 'DOCTOR'),
  wrap(async (req, res) => {
    const user = authed(req);
    const body = parse(patientBody.partial(), req.body);
    const existing = await prisma.patient.findFirst({
      where: { id: req.params.id, clinicId: user.clinicId },
      select: patientSelect,
    });
    if (!existing) throw new HttpError(404, 'Patient not found');

    const data: Prisma.PatientUpdateInput = {};
    if (body.fullName) data.fullName = body.fullName.replace(/\s+/g, ' ').trim();
    if (body.sex) data.sex = body.sex;
    if (body.mobile) {
      const mobile = normalizeMobile(body.mobile);
      if (!mobile) throw new HttpError(400, 'Enter a valid 10-digit Indian mobile number');
      data.mobile = mobile;
    }
    const dateOfBirth = body.dateOfBirth === undefined
      ? existing.dateOfBirth
      : body.dateOfBirth ? dateFromYmd(body.dateOfBirth) : null;
    const ageYears = dateOfBirth ? null : body.ageYears === undefined ? existing.ageYears : body.ageYears;
    if (dateOfBirth && dateOfBirth.getTime() > Date.now()) throw new HttpError(400, 'Date of birth cannot be in the future');
    if (!dateOfBirth && ageYears == null) throw new HttpError(400, 'Enter a date of birth or an age');
    if (body.dateOfBirth !== undefined) data.dateOfBirth = dateOfBirth;
    if (body.ageYears !== undefined || dateOfBirth) data.ageYears = ageYears;
    for (const key of ['address', 'emergencyContactName', 'emergencyContactPhone', 'allergies'] as const) {
      if (body[key] !== undefined) data[key] = body[key];
    }
    if (canViewClinical(user.role) && body.medicalHistory !== undefined) data.medicalHistory = body.medicalHistory;
    if (body.consentWhatsapp !== undefined) data.consentWhatsapp = body.consentWhatsapp;
    if (body.consentSms !== undefined) data.consentSms = body.consentSms;

    const updated = await prisma.patient.update({
      where: { id: existing.id },
      data,
      select: patientSelect,
    });
    await audit(prisma, {
      clinicId: user.clinicId,
      userId: user.id,
      action: 'patient.update',
      entityType: 'Patient',
      entityId: existing.id,
      metadata: { before: existing, after: updated },
      ip: clientIp(req),
    });
    res.json({ patient: presentPatient(updated, user.role) });
  }),
);

router.post(
  '/:id/documents',
  requireRole('RECEPTIONIST', 'DOCTOR', 'ADMIN', 'LAB'),
  upload.single('file'),
  wrap(async (req, res) => {
    const user = authed(req);
    if (!req.file) throw new HttpError(400, 'Choose a file to upload');
    const patient = await prisma.patient.findFirst({
      where: { id: req.params.id, clinicId: user.clinicId },
      select: { id: true },
    });
    if (!patient) throw new HttpError(404, 'Patient not found');
    const visitId = typeof req.body.visitId === 'string' && req.body.visitId ? req.body.visitId : null;
    if (visitId) {
      const visit = await prisma.visit.findFirst({ where: { id: visitId, patientId: patient.id, clinicId: user.clinicId } });
      if (!visit) throw new HttpError(400, 'That visit does not belong to this patient');
    }
    const docType = String(req.body.docType || 'OTHER').slice(0, 40);
    const file = req.file;
    const document = await storeUpload(file, (storageKey) => prisma.$transaction(async (tx) => {
      const created = await tx.document.create({
        data: {
          clinicId: user.clinicId,
          patientId: patient.id,
          visitId,
          docType,
          fileName: file.originalname.slice(0, 180),
          storageKey,
          mimeType: file.mimetype,
          uploadedById: user.id,
        },
      });
      await audit(tx, {
        clinicId: user.clinicId,
        userId: user.id,
        action: 'document.upload',
        entityType: 'Document',
        entityId: created.id,
        metadata: { patientId: patient.id, docType },
        ip: clientIp(req),
      });
      return created;
    }));
    res.status(201).json({ document });
  }),
);

export async function sendStoredFile(
  res: import('express').Response,
  storageKey: string,
  mimeType: string,
  fileName: string,
) {
  let file: Buffer;
  try {
    file = await readStoredFile(storageKey);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(404, 'File is no longer available');
  }
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${safeDownloadName(fileName)}"`);
  res.send(file);
}

export default router;
