import { Router } from 'express';
import { z } from 'zod';
import { audit, clientIp, HttpError, prisma } from '../../lib';
import { authed, parse, requireAuth, requireRole, wrap } from '../../middleware/auth';
import { nullableText, prescriptionItemBody } from '../../utils/schemas';

const router = Router();
const kind = z.enum(['SYMPTOM', 'DIAGNOSIS', 'MEDICINE', 'LAB_TEST']);

router.get('/catalogue', requireAuth, requireRole('DOCTOR', 'ADMIN'), wrap(async (req, res) => {
  const user = authed(req);
  const search = parse(z.object({ kind: kind.optional(), q: z.string().trim().min(2).max(160).optional() }), req.query);
  if (search.q && !search.kind) throw new HttpError(400, 'Choose a catalogue category to search');
  const entries = await prisma.catalogueEntry.findMany({
    where: {
      clinicId: user.clinicId,
      kind: search.kind,
      label: search.q ? { contains: search.q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } : undefined,
    },
    take: search.kind ? 12 : undefined,
    orderBy: [{ kind: 'asc' }, { label: 'asc' }],
    select: { kind: true, label: true },
  });
  res.json({ entries });
}));

router.put('/catalogue/:kind', requireAuth, requireRole('DOCTOR', 'ADMIN'), wrap(async (req, res) => {
  const user = authed(req);
  const category = parse(kind, req.params.kind);
  const { labels } = parse(z.object({ labels: z.array(z.string().trim().min(1).max(160)).max(1000) }), req.body);
  const unique = [...new Map(labels.map((label) => [label.toLowerCase(), label])).values()];
  await prisma.$transaction(async (tx) => {
    await tx.catalogueEntry.deleteMany({ where: { clinicId: user.clinicId, kind: category } });
    if (unique.length) {
      await tx.catalogueEntry.createMany({
        data: unique.map((label) => ({ clinicId: user.clinicId, kind: category, label })),
      });
    }
    await audit(tx, {
      clinicId: user.clinicId,
      userId: user.id,
      action: 'catalogue.update',
      entityType: 'CatalogueEntry',
      metadata: { kind: category, count: unique.length },
      ip: clientIp(req),
    });
  }, { isolationLevel: 'Serializable' });
  res.status(204).end();
}));

router.get('/prescription-templates', requireAuth, requireRole('DOCTOR', 'ADMIN'), wrap(async (req, res) => {
  const user = authed(req);
  const templates = await prisma.prescriptionTemplate.findMany({
    where: { clinicId: user.clinicId },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, items: true, advice: true },
  });
  res.json({ templates });
}));

router.post('/prescription-templates', requireAuth, requireRole('DOCTOR'), wrap(async (req, res) => {
  const user = authed(req);
  const body = parse(z.object({
    name: z.string().trim().min(2).max(80),
    items: z.array(prescriptionItemBody).min(1).max(30),
    advice: nullableText(2000),
  }), req.body);
  const template = await prisma.$transaction(async (tx) => {
    const created = await tx.prescriptionTemplate.create({
      data: {
        clinicId: user.clinicId,
        name: body.name,
        advice: body.advice,
        items: body.items.map((item) => ({ ...item, mealTiming: item.mealTiming ?? null })),
      },
    });
    await audit(tx, {
      clinicId: user.clinicId,
      userId: user.id,
      action: 'prescription.template.create',
      entityType: 'PrescriptionTemplate',
      entityId: created.id,
      ip: clientIp(req),
    });
    return created;
  });
  res.status(201).json({ template });
}));

router.delete('/prescription-templates/:id', requireAuth, requireRole('DOCTOR', 'ADMIN'), wrap(async (req, res) => {
  const user = authed(req);
  await prisma.$transaction(async (tx) => {
    const removed = await tx.prescriptionTemplate.deleteMany({ where: { id: req.params.id, clinicId: user.clinicId } });
    if (removed.count) {
      await audit(tx, {
        clinicId: user.clinicId,
        userId: user.id,
        action: 'prescription.template.delete',
        entityType: 'PrescriptionTemplate',
        entityId: req.params.id,
        ip: clientIp(req),
      });
    }
  });
  res.status(204).end();
}));
export default router;
