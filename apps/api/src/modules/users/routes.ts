import { Router } from 'express';
import { z } from 'zod';
import { audit, clientIp, hashPassword, HttpError, prisma } from '../../lib';
import { authed, parse, requireAuth, requireRole, wrap } from '../../middleware/auth';

const router = Router();
router.use(requireAuth);
const password = z.string().min(8, 'Use at least 8 characters')
  .refine((value) => Buffer.byteLength(value) <= 72, 'Use at most 72 UTF-8 bytes');
const staffFields = {
  name: true, email: true, id: true, role: true, specialty: true, registrationNo: true, isActive: true,
} as const;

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
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        specialty: true,
        registrationNo: true,
        isActive: true,
        createdAt: true,
      },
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
      }),
      req.body,
    );
    const passwordHash = await hashPassword(body.password);
    const created = await prisma.$transaction(async (tx) => {
      const account = await tx.user.create({
        data: {
          clinicId: user.clinicId, name: body.name, email: body.email.toLowerCase(), passwordHash,
          role: body.role, specialty: body.specialty || null, registrationNo: body.registrationNo || null,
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
        data: { name: body.name, role: body.role, specialty: body.specialty, registrationNo: body.registrationNo, isActive: body.isActive, passwordHash },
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
