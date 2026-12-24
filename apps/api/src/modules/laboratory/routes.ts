import { Router } from 'express';
import { z } from 'zod';
import { audit, clientIp, emitQueue, HttpError, prisma } from '../../lib';
import { authed, parse, requireAuth, requireRole, wrap } from '../../middleware/auth';
import { consultationBody } from '../../utils/schemas';
import { sendStoredFile } from '../patients/routes';
import { storeUpload, upload } from '../documents/upload';
import { assertDoctorOwns } from '../consultations/shared';
import { hashBytes } from '../../integrations/storage';
import type { Prisma } from '@prisma/client';
import { normalizeMobile } from '../../utils/domain';

const router = Router();
router.use(requireAuth);

router.get(
  '/labs',
  requireRole('DOCTOR', 'LAB', 'ADMIN', 'RECEPTIONIST'),
  wrap(async (req, res) => {
    const user = authed(req);
    const { q, view, after, patientId } = parse(z.object({
      q: z.string().trim().max(120).optional(),
      view: z.enum(['open', 'reviewed']).default('open'),
      after: z.string().min(1).max(80).optional(),
      patientId: z.string().min(1).max(80).optional(),
    }), req.query);
    const text = q?.replace(/[\\%_]/g, '\\$&');
    const contains = text ? { contains: text, mode: 'insensitive' as const } : undefined;
    const mobile = q && /^\+?[\d ()-]+$/.test(q) ? normalizeMobile(q) : null;
    const patientCode = /^DG-\d{5,}$/i.test(q ?? '') ? q?.toUpperCase() : undefined;
    const where: Prisma.LabOrderWhereInput = {
      clinicId: user.clinicId,
      patientId,
      status: view === 'reviewed' ? 'REVIEWED' : { notIn: ['CANCELLED', 'REVIEWED'] },
      ...(mobile || patientCode ? { patient: mobile ? { mobile } : { patientCode } } : contains ? {
        OR: [{ testName: contains }, { visitId: q }, { patient: { fullName: contains } }, { patient: { patientCode: contains } }],
      } : {}),
    };
    if (after && !await prisma.labOrder.findFirst({ where: { id: after, clinicId: user.clinicId, patientId }, select: { id: true } })) {
      throw new HttpError(400, 'Invalid laboratory page');
    }
    const orders = await prisma.labOrder.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 51,
      ...(after ? { cursor: { id: after }, skip: 1 } : {}),
      include: {
        patient: { select: { id: true, fullName: true, patientCode: true, sex: true, ageYears: true, dateOfBirth: true } },
        reports: {
          orderBy: [{ reportedAt: 'desc' }, { id: 'desc' }],
          omit: { storageKey: true, contentHash: true, reviewNote: user.role === 'RECEPTIONIST', notes: user.role === 'RECEPTIONIST' },
          include: { uploadedBy: { select: { name: true } } },
        },
        doctor: { select: { id: true, name: true } },
        visit: { select: { createdAt: true } },
      },
    });
    res.json({ orders: orders.slice(0, 50), nextAfter: orders.length > 50 ? orders[49].id : null });
  }),
);

router.post(
  '/visits/:id/lab-orders',
  requireRole('DOCTOR'),
  wrap(async (req, res) => {
    const user = authed(req);
    const body = parse(consultationBody.pick({ labTests: true }), req.body);
    const tests = body.labTests;
    if (!tests?.length) throw new HttpError(400, 'Enter at least one test');
    const created = await prisma.$transaction(async (tx) => {
      const visit = await tx.visit.findFirst({
        where: { id: req.params.id, clinicId: user.clinicId },
        select: { id: true, patientId: true, doctorId: true, labOrders: { select: { testName: true } } },
      });
      if (!visit) throw new HttpError(404, 'Visit not found');
      if (!visit.doctorId) throw new HttpError(409, 'Start the consultation before ordering tests');
      assertDoctorOwns(user.id, visit.doctorId);
      const existing = new Set(visit.labOrders.map((order) => order.testName.toLowerCase()));
      const additions = [];
      for (const testName of tests) {
        if (existing.has(testName.toLowerCase())) continue;
        additions.push({ clinicId: user.clinicId, patientId: visit.patientId, visitId: visit.id, doctorId: user.id, testName });
        existing.add(testName.toLowerCase());
      }
      if (!additions.length) return [];
      const orders = await tx.labOrder.createManyAndReturn({ data: additions });
      await audit(tx, {
        clinicId: user.clinicId,
        userId: user.id,
        action: 'lab.order',
        entityType: 'Visit',
        entityId: visit.id,
        metadata: { count: orders.length },
        ip: clientIp(req),
      });
      return orders;
    }, { isolationLevel: 'Serializable' });
    if (created.length) emitQueue(req.app, user.clinicId);
    res.status(201).json({ orders: created });
  }),
);

router.post(
  '/lab-orders/:id/report',
  requireRole('LAB', 'DOCTOR', 'ADMIN', 'RECEPTIONIST'),
  upload.single('file'),
  wrap(async (req, res) => {
    const user = authed(req);
    const file = req.file;
    if (!file) throw new HttpError(400, 'Choose the report file');
    const order = await prisma.labOrder.findFirst({
      where: { id: req.params.id, clinicId: user.clinicId },
    });
    if (!order) throw new HttpError(404, 'Lab order not found');
    const target = parse(z.object({ patientId: z.string().optional(), visitId: z.string().optional() }), req.body);
    if ((target.patientId !== undefined && target.patientId !== order.patientId)
      || (target.visitId !== undefined && target.visitId !== order.visitId)) {
      throw new HttpError(409, 'The report does not match the selected patient and visit');
    }
    if (order.status === 'CANCELLED') throw new HttpError(400, 'This order is cancelled');
    const contentHash = hashBytes(file.buffer);
    const report = await storeUpload(file, (storageKey) => prisma.$transaction(async (tx) => {
      const current = await tx.labOrder.findUniqueOrThrow({ where: { id: order.id } });
      if (current.status === 'CANCELLED') throw new HttpError(400, 'This order is cancelled');
      const duplicate = await tx.labReport.findFirst({ where: { labOrderId: order.id, contentHash } });
      if (duplicate) throw new HttpError(409, 'This report was already uploaded for the order');
      const created = await tx.labReport.create({
        data: {
          clinicId: user.clinicId,
          patientId: order.patientId,
          visitId: order.visitId,
          labOrderId: order.id,
          laboratory: typeof req.body.laboratory === 'string' ? req.body.laboratory.slice(0, 160) : null,
          fileName: file.originalname.slice(0, 180),
          storageKey,
          mimeType: file.mimetype,
          notes: typeof req.body.notes === 'string' ? req.body.notes.slice(0, 1000) : null,
          uploadedById: user.id,
          contentHash,
        },
      });
      await tx.labOrder.update({ where: { id: order.id }, data: { status: 'REPORT_AVAILABLE' } });
      await audit(tx, {
        clinicId: user.clinicId,
        userId: user.id,
        action: 'lab.upload',
        entityType: 'LabReport',
        entityId: created.id,
        metadata: { patientId: order.patientId, labOrderId: order.id },
        ip: clientIp(req),
      });
      return created;
    }, { isolationLevel: 'Serializable' }));
    emitQueue(req.app, user.clinicId);
    res.status(201).json({ report });
  }),
);

router.get(
  '/lab-reports/:id/file',
  wrap(async (req, res) => {
    const user = authed(req);
    const report = await prisma.labReport.findFirst({
      where: {
        id: req.params.id,
        clinicId: user.clinicId,
        ...(user.role === 'RECEPTIONIST' ? { reviewedAt: { not: null } } : {}),
      },
    });
    if (!report) throw new HttpError(404, 'Report not found');
    await audit(prisma, {
      clinicId: user.clinicId,
      userId: user.id,
      action: 'lab.view',
      entityType: 'LabReport',
      entityId: report.id,
      ip: clientIp(req),
    });
    await sendStoredFile(res, report.storageKey, report.mimeType, report.fileName);
  }),
);

router.post(
  '/lab-reports/:id/review',
  requireRole('DOCTOR'),
  wrap(async (req, res) => {
    const user = authed(req);
    const body = parse(z.object({ note: z.string().trim().max(2000).optional().nullable() }), req.body);
    const updated = await prisma.$transaction(async (tx) => {
      const report = await tx.labReport.findFirst({ where: { id: req.params.id, clinicId: user.clinicId } });
      if (!report) throw new HttpError(404, 'Report not found');
      if (report.reviewedAt) return report;
      const reviewed = await tx.labReport.update({
        where: { id: report.id },
        data: { reviewedAt: new Date(), reviewedById: user.id, reviewNote: body.note ?? null },
      });
      if (report.labOrderId) {
        const remaining = await tx.labReport.count({ where: { labOrderId: report.labOrderId, reviewedAt: null } });
        if (remaining === 0) {
          await tx.labOrder.updateMany({
            where: { id: report.labOrderId, status: { not: 'CANCELLED' } },
            data: { status: 'REVIEWED' },
          });
        }
      }
      await audit(tx, {
        clinicId: user.clinicId,
        userId: user.id,
        action: 'lab.review',
        entityType: 'LabReport',
        entityId: report.id,
        metadata: { patientId: report.patientId },
        ip: clientIp(req),
      });
      return reviewed;
    }, { isolationLevel: 'Serializable' });
    emitQueue(req.app, user.clinicId);
    res.json({ report: updated });
  }),
);


export default router;
