import { Router } from 'express';
import { z } from 'zod';
import {
  assertLoginAllowed,
  audit,
  checkPassword,
  clientIp,
  hashPassword,
  hashToken,
  HttpError,
  newSessionToken,
  prisma,
  SESSION_COOKIE,
  SESSION_HOURS,
  toAuthUser,
} from '../../lib';
import { authed, parse, requireAuth, wrap } from '../../middleware/auth';

const router = Router();
const stagingDemoEmails = new Set(['reception@dignity.test', 'doctor@dignity.test', 'lab@dignity.test']);

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

router.post(
  '/login',
  wrap(async (req, res) => {
    assertLoginAllowed(clientIp(req) || 'local');
    const body = parse(
      z.object({
        email: z.string().trim().email('Enter a valid email'),
        password: z.string().min(1, 'Enter the password'),
      }),
      req.body,
    );
    const email = body.email.toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });
    const valid = user ? await checkPassword(body.password, user.passwordHash) : false;
    if (!user || !user.isActive || !valid) throw new HttpError(401, 'Email or password is incorrect');

    const token = newSessionToken();
    await prisma.$transaction(async (tx) => {
      const current = await tx.user.findFirst({
        where: { id: user.id, isActive: true, passwordHash: user.passwordHash },
        select: { id: true },
      });
      if (!current) throw new HttpError(401, 'Email or password is incorrect');
      await tx.session.create({
        data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000) },
      });
      await audit(tx, {
        clinicId: user.clinicId, userId: user.id, action: 'auth.login',
        entityType: 'User', entityId: user.id, ip: clientIp(req),
      });
    }, { isolationLevel: 'Serializable' });
    res.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: SESSION_HOURS * 60 * 60 * 1000 });
    res.json({ user: toAuthUser(user) });
  }),
);

router.post(
  '/logout',
  requireAuth,
  wrap(async (req, res) => {
    const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
    if (token) await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
    res.clearCookie(SESSION_COOKIE, cookieOptions);
    res.status(204).end();
  }),
);

router.get(
  '/me',
  requireAuth,
  wrap(async (req, res) => {
    const user = authed(req);
    const clinic = await prisma.clinic.findUnique({
      where: { id: user.clinicId },
      select: { id: true, name: true, timezone: true, phone: true, address: true, email: true, registrationNo: true },
    });
    res.json({ user, clinic });
  }),
);

router.post(
  '/password',
  requireAuth,
  wrap(async (req, res) => {
    const user = authed(req);
    if (process.env.VERCEL === '1' && process.env.DIGNITY_VERCEL_STAGING === 'true' && stagingDemoEmails.has(user.email)) {
      throw new HttpError(403, 'Shared staging accounts cannot change their password.');
    }
    const body = parse(
      z.object({
        current: z.string().min(1, 'Enter the current password'),
        next: z.string().min(8, 'Use at least 8 characters'),
      }),
      req.body,
    );
    const record = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!(await checkPassword(body.current, record.passwordHash))) {
      throw new HttpError(400, 'Current password is incorrect');
    }
    if (Buffer.byteLength(body.next) > 72) throw new HttpError(400, 'Choose a password of at most 72 UTF-8 bytes');
    const passwordHash = await hashPassword(body.next);
    await prisma.$transaction(async (tx) => {
      const changed = await tx.user.updateMany({
        where: { id: user.id, passwordHash: record.passwordHash, isActive: true },
        data: { passwordHash },
      });
      if (!changed.count) throw new HttpError(409, 'The account changed. Sign in and try again.');
      await tx.session.deleteMany({ where: { userId: user.id } });
      await audit(tx, {
        clinicId: user.clinicId, userId: user.id, action: 'auth.password',
        entityType: 'User', entityId: user.id, ip: clientIp(req),
      });
    }, { isolationLevel: 'Serializable' });
    res.clearCookie(SESSION_COOKIE, cookieOptions);
    res.status(204).end();
  }),
);

export default router;
