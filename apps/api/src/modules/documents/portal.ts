import { Router } from 'express';
import { z } from 'zod';
import { hashToken, newSessionToken, prisma, audit, clientIp, HttpError } from '../../lib';
import { authed, parse, requireAuth, requireRole, wrap } from '../../middleware/auth';
import { readStoredFile } from '../../integrations/storage';
import { safeDownloadName } from '../../lib';
import { getPrescription, writePrescriptionPdf } from '../prescriptions/routes';
import { env } from '../../config/env';

const staff = Router();
staff.use(requireAuth);

staff.get(
  '/patients/:id/share-links',
  requireRole('DOCTOR', 'RECEPTIONIST', 'ADMIN'),
  wrap(async (req, res) => {
    const user = authed(req);
    const links = await prisma.shareLink.findMany({
      where: { clinicId: user.clinicId, patientId: req.params.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, createdAt: true, expiresAt: true },
    });
    res.json({ links });
  }),
);

staff.delete(
  '/patients/:id/share-links/:linkId',
  requireRole('DOCTOR', 'RECEPTIONIST', 'ADMIN'),
  wrap(async (req, res) => {
    const user = authed(req);
    await prisma.$transaction(async (tx) => {
      const revoked = await tx.shareLink.updateMany({
        where: { id: req.params.linkId, clinicId: user.clinicId, patientId: req.params.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (revoked.count) {
        await audit(tx, {
          clinicId: user.clinicId,
          userId: user.id,
          action: 'record.share.revoke',
          entityType: 'ShareLink',
          entityId: req.params.linkId,
          ip: clientIp(req),
        });
      }
    });
    res.status(204).end();
  }),
);

staff.post(
  '/patients/:id/share-links',
  requireRole('DOCTOR', 'RECEPTIONIST', 'ADMIN'),
  wrap(async (req, res) => {
    const user = authed(req);
    const body = parse(z.object({ days: z.number().int().min(1).max(30).optional() }), req.body ?? {});
    const patient = await prisma.patient.findFirst({ where: { id: req.params.id, clinicId: user.clinicId } });
    if (!patient) throw new HttpError(404, 'Patient not found');
    const token = newSessionToken();
    const days = body.days ?? 7;
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const link = await prisma.$transaction(async (tx) => {
      const created = await tx.shareLink.create({
        data: {
          clinicId: user.clinicId,
          patientId: patient.id,
          tokenHash: hashToken(token),
          expiresAt,
          createdById: user.id,
        },
      });
      await audit(tx, {
        clinicId: user.clinicId,
        userId: user.id,
        action: 'record.share',
        entityType: 'ShareLink',
        entityId: created.id,
        metadata: { patientId: patient.id, expiresAt: expiresAt.toISOString() },
        ip: clientIp(req),
      });
      return created;
    });
    res.status(201).json({
      id: link.id,
      expiresAt,
      path: `/portal/${token}`,
      url: `${env.PUBLIC_APP_URL}/portal/${token}`,
    });
  }),
);

const hits = new Map<string, { count: number; reset: number }>();

function limitPortal(ip: string) {
  if (env.NODE_ENV === 'test') return;
  const now = Date.now();
  const current = hits.get(ip);
  if (!current || current.reset < now) {
    hits.set(ip, { count: 1, reset: now + 60_000 });
    return;
  }
  current.count += 1;
  if (current.count > 30) throw new HttpError(429, 'Too many portal requests. Wait a minute and try again.');
}

async function openLink(token: string) {
  const link = await prisma.shareLink.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { patient: true, clinic: true },
  });
  if (!link || link.revokedAt || link.expiresAt.getTime() < Date.now()) throw new HttpError(404, 'This link is not available');
  await prisma.shareLink.update({ where: { id: link.id }, data: { lastAccessAt: new Date() } });
  return link;
}

const portal = Router();

portal.get(
  '/:token',
  wrap(async (req, res) => {
    limitPortal(req.ip || 'unknown');
    const link = await openLink(req.params.token);
    const [prescriptions, reports, followUps] = await Promise.all([
      prisma.prescription.findMany({
        where: { status: 'APPROVED', approvedAt: { lte: link.createdAt }, visit: { patientId: link.patientId, clinicId: link.clinicId } },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { id: true, createdAt: true, followUpDate: true, version: true },
      }),
      prisma.labReport.findMany({
        where: { patientId: link.patientId, clinicId: link.clinicId, reviewedAt: { lte: link.createdAt } },
        orderBy: { reportedAt: 'desc' },
        take: 20,
        select: { id: true, fileName: true, reportedAt: true, labOrder: { select: { testName: true } } },
      }),
      prisma.followUpTask.findMany({
        where: { patientId: link.patientId, clinicId: link.clinicId, createdAt: { lte: link.createdAt }, status: { in: ['PENDING', 'RESCHEDULED'] } },
        orderBy: { dueDate: 'asc' },
        select: { id: true, dueDate: true, instructions: true },
      }),
    ]);
    await audit(prisma, {
      clinicId: link.clinicId,
      action: 'portal.view',
      entityType: 'Patient',
      entityId: link.patientId,
      ip: clientIp(req),
    });
    res.json({
      clinic: { name: link.clinic.name },
      patient: { fullName: link.patient.fullName, patientCode: link.patient.patientCode },
      prescriptions,
      reports,
      followUps,
      expiresAt: link.expiresAt,
    });
  }),
);

portal.get(
  '/:token/prescriptions/:id/pdf',
  wrap(async (req, res) => {
    limitPortal(req.ip || 'unknown');
    const link = await openLink(req.params.token);
    const prescription = await getPrescription({
      id: req.params.id,
      status: 'APPROVED',
      approvedAt: { lte: link.createdAt },
      visit: { patientId: link.patientId, clinicId: link.clinicId },
    });
    if (!prescription) throw new HttpError(404, 'Prescription not found');
    await audit(prisma, { clinicId: link.clinicId, action: 'portal.prescription.view', entityType: 'Prescription', entityId: prescription.id, ip: clientIp(req) });
    writePrescriptionPdf(res, prescription);
  }),
);

portal.get(
  '/:token/reports/:id/file',
  wrap(async (req, res) => {
    limitPortal(req.ip || 'unknown');
    const link = await openLink(req.params.token);
    const report = await prisma.labReport.findFirst({
      where: { id: req.params.id, patientId: link.patientId, clinicId: link.clinicId, reviewedAt: { lte: link.createdAt } },
    });
    if (!report) throw new HttpError(404, 'Report not found');
    const file = await readStoredFile(report.storageKey);
    await audit(prisma, { clinicId: link.clinicId, action: 'portal.report.view', entityType: 'LabReport', entityId: report.id, ip: clientIp(req) });
    res.setHeader('Content-Type', report.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${safeDownloadName(report.fileName)}"`);
    res.send(file);
  }),
);

export const shareRoutes = staff;
export const portalRoutes = portal;
