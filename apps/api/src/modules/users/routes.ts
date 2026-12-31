import { Router } from 'express';
import { z } from 'zod';
import { audit, clientIp, hashPassword, HttpError, prisma } from '../../lib';
import { authed, parse, requireAuth, requireRole, wrap } from '../../middleware/auth';
import { signatureStrokes } from '../../utils/signature';

const router = Router();
router.use(requireAuth);
const password = z.string().min(8, 'Use at least 8 characters')
  .refine((value) => Buffer.byteLength(value) <= 72, 'Use at most 72 UTF-8 bytes');
const staffFields = {
  name: true, email: true, id: true, role: true, specialty: true, registrationNo: true, prescriptionPhone: true, isActive: true,
} as const;
const workPhone = z.string().trim().regex(/^(?=.*\d)[+\d ().-]{6,30}$/, 'Enter a work phone number').nullable().optional();

router.get('/doctor-profile', requireRole('DOCTOR'), wrap(async (req, res) => {
  const user = authed(req);
  const profile = await prisma.user.findFirst({
    where: { id: user.id, clinicId: user.clinicId, isActive: true, role: 'DOCTOR' },
    select: { name: true, specialty: true, registrationNo: true, prescriptionPhone: true, doctorSignature: { select: { strokes: true } } },
  });
  if (!profile) throw new HttpError(403, 'Doctor account is unavailable');
  const { doctorSignature, ...details } = profile;
  res.json({ ...details, signature: doctorSignature?.strokes ?? null });
}));

router.put('/doctor-profile/signature', requireRole('DOCTOR'), wrap(async (req, res) => {
  const user = authed(req);
  const { signature } = parse(z.object({ signature: signatureStrokes.nullable() }).strict(), req.body);
  await prisma.$transaction(async (tx) => {
    const doctor = await tx.user.findFirst({
      where: { id: user.id, clinicId: user.clinicId, isActive: true, role: 'DOCTOR' },
      select: { id: true },
    });
    if (!doctor) throw new HttpError(403, 'Doctor account is unavailable');
    if (signature) {
      await tx.doctorSignature.upsert({
        where: { doctorId: doctor.id },
        create: { doctorId: doctor.id, strokes: signature },
        update: { strokes: signature },
      });
    } else {
      await tx.doctorSignature.deleteMany({ where: { doctorId: doctor.id } });
    }
    await audit(tx, {
      clinicId: user.clinicId, userId: user.id, action: signature ? 'doctor.signature.save' : 'doctor.signature.remove',
      entityType: 'User', entityId: doctor.id, ip: clientIp(req),
    });
  }, { isolationLevel: 'Serializable' });
  res.sendStatus(204);
}));

router.get(
  '/doctors',
  wrap(async (req, res) => {
    const user = authed(req);
    const doctors = await prisma.user.findMany({
      where: { clinicId: user.clinicId, role: 'DOCTOR', isActive: true },
      select: { id: true, name: true, specialty: true },
      orderBy: { name: 'asc' },
    });
    res.json({ doctors });
  }),
);

router.get(
  '/users',
  requireRole('ADMIN'),
  wrap(async (req, res) => {
    const user = authed(req);
    const users = await prisma.user.findMany({
      where: { clinicId: user.clinicId },
      orderBy: { name: 'asc' },
      select: { ...staffFields, createdAt: true },
    });
    res.json({ users });
  }),
);

router.post(
  '/users',
  requireRole('ADMIN'),
  wrap(async (req, res) => {
    const user = authed(req);
    const body = parse(
      z.object({
        name: z.string().trim().min(2).max(120),
        email: z.string().trim().email(),
        password,
        role: z.enum(['ADMIN', 'DOCTOR', 'RECEPTIONIST', 'LAB']),
        specialty: z.string().trim().max(120).optional().nullable(),
        registrationNo: z.string().trim().max(80).optional().nullable(),
        prescriptionPhone: workPhone,
      }),
      req.body,
    );
    const passwordHash = await hashPassword(body.password);
    const created = await prisma.$transaction(async (tx) => {
      const account = await tx.user.create({
        data: {
          clinicId: user.clinicId, name: body.name, email: body.email.toLowerCase(), passwordHash,
          role: body.role, specialty: body.specialty || null, registrationNo: body.registrationNo || null,
          prescriptionPhone: body.role === 'DOCTOR' ? body.prescriptionPhone ?? null : null,
        },
        select: staffFields,
      });
      await audit(tx, {
        clinicId: user.clinicId, userId: user.id, action: 'user.create', entityType: 'User',
        entityId: account.id, metadata: { role: account.role }, ip: clientIp(req),
      });
      return account;
    });
    res.status(201).json({ user: created });
  }),
);

router.patch(
  '/users/:id',
  requireRole('ADMIN'),
  wrap(async (req, res) => {
    const user = authed(req);
    const body = parse(
      z.object({
        name: z.string().trim().min(2).max(120).optional(),
        role: z.enum(['ADMIN', 'DOCTOR', 'RECEPTIONIST', 'LAB']).optional(),
        specialty: z.string().trim().max(120).optional().nullable(),
        registrationNo: z.string().trim().max(80).optional().nullable(),
        prescriptionPhone: workPhone,
        isActive: z.boolean().optional(),
        password: password.optional(),
      }),
      req.body,
    );
    const passwordHash = body.password ? await hashPassword(body.password) : undefined;
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findFirst({ where: { id: req.params.id, clinicId: user.clinicId }, select: staffFields });
      if (!existing) throw new HttpError(404, 'Staff member not found');
      const roleChanged = body.role !== undefined && body.role !== existing.role;
      if (existing.id === user.id && (body.isActive === false || roleChanged)) {
        throw new HttpError(400, 'You cannot deactivate or change the role of your own account');
      }
      if (existing.role === 'DOCTOR' && (roleChanged || body.isActive === false)
        && await tx.queueEntry.findFirst({ where: { clinicId: user.clinicId, visit: { doctorId: existing.id },
          status: { in: ['CALLED', 'IN_CONSULTATION'] } }, select: { id: true } })) {
        throw new HttpError(409, 'Finish or return the doctor’s active visit before changing access');
      }
      const account = await tx.user.update({
        where: { id: existing.id, clinicId: user.clinicId },
        data: {
          name: body.name, role: body.role, specialty: body.specialty, registrationNo: body.registrationNo,
          prescriptionPhone: (body.role ?? existing.role) === 'DOCTOR' ? body.prescriptionPhone : null,
          isActive: body.isActive, passwordHash,
        },
        select: staffFields,
      });
      if (body.isActive === false || passwordHash || roleChanged) {
        await tx.session.deleteMany({ where: { userId: existing.id } });
      }
      await audit(tx, {
        clinicId: user.clinicId, userId: user.id, action: 'user.update', entityType: 'User', entityId: existing.id,
        metadata: { isActive: account.isActive, role: account.role, passwordReset: Boolean(passwordHash) }, ip: clientIp(req),
      });
      return account;
    }, { isolationLevel: 'Serializable' });
    res.json({ user: updated });
  }),
);


export default router;
