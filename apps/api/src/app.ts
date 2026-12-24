import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { Prisma } from '@prisma/client';
import multer from 'multer';
import * as Sentry from '@sentry/node';
import { env } from './config/env';
import { HttpError, prisma } from './lib';
import { logger } from './utils/logger';
import authRoutes from './modules/auth/routes';
import patientRoutes from './modules/patients/routes';
import queueRoutes from './modules/queue/routes';
import consultationRoutes from './modules/consultations/routes';
import prescriptionRoutes from './modules/prescriptions/routes';
import laboratoryRoutes from './modules/laboratory/routes';
import followUpRoutes from './modules/follow-ups/routes';
import clinicRoutes from './modules/clinics/routes';
import catalogueRoutes from './modules/clinics/catalogue';
import userRoutes from './modules/users/routes';
import auditRoutes from './modules/audit/routes';
import appointmentRoutes from './modules/appointments/routes';
import notificationRoutes from './modules/notifications/routes';
import docsRoutes from './modules/docs/routes';
import { portalRoutes, shareRoutes } from './modules/documents/portal';

export function createApp({ vercelStaging = false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY === 'loopback' ? 'loopback' : false);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });
  app.use(cors({ origin: [env.WEB_ORIGIN], credentials: true }));
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (env.NODE_ENV === 'production') {
      const start = performance.now();
      const first = req.path.split('/')[1];
      const group = operationsGroups.has(first) ? first : 'other';
      res.on('finish', () => {
        const durationMs = Math.round(performance.now() - start);
        const level = res.statusCode >= 500 || durationMs >= 1000 ? 'warn' : 'info';
        logger[level]({ group, status: res.statusCode, durationMs }, 'HTTP request completed');
      });
      const secure = req.secure || (vercelStaging && req.get('x-forwarded-proto') === 'https');
      if (!secure && !['/health', '/ready'].includes(req.path)) {
        res.status(400).json({ error: 'HTTPS is required' });
        return;
      }
    }
    const origin = req.get('Origin');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)
      && (env.NODE_ENV === 'production' ? origin !== env.WEB_ORIGIN : origin && origin !== env.WEB_ORIGIN)) {
      res.status(403).json({ error: 'This request did not come from the clinic application' });
      return;
    }
    if (vercelStaging && req.is('multipart/*')) {
      res.status(503).json({ error: 'File uploads are not available on staging.' });
      return;
    }
    next();
  });
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });
  app.get('/api/ready', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true, database: 'ready' });
    } catch {
      res.status(503).json({ ok: false, database: 'unavailable' });
    }
  });
  if (env.NODE_ENV !== 'production') app.use('/api', docsRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/patients', patientRoutes);
  app.use('/api/queue', queueRoutes);
  app.use('/api/appointments', appointmentRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/portal', portalRoutes);
  app.use('/api', consultationRoutes);
  app.use('/api', prescriptionRoutes);
  app.use('/api', laboratoryRoutes);
  app.use('/api', followUpRoutes);
  app.use('/api', shareRoutes);
  app.use('/api', clinicRoutes);
  app.use('/api', catalogueRoutes);
  app.use('/api', userRoutes);
  app.use('/api', auditRoutes);

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message, details: error.details });
      return;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      res.status(409).json({ error: 'This record already exists' });
      return;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      res.status(409).json({ error: 'Another staff member updated this record. Refresh and try again.' });
      return;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
      res.status(409).json({ error: 'The related record is no longer valid for this change' });
      return;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      res.status(404).json({ error: 'This record is no longer available in the requested state' });
      return;
    }
    if (error instanceof multer.MulterError) {
      const message = error.code === 'LIMIT_FILE_SIZE' ? 'File must be under 10 MB' : error.message;
      res.status(400).json({ error: message });
      return;
    }
    if (error instanceof Error && error.message === 'Upload a PDF or image file') {
      res.status(400).json({ error: error.message });
      return;
    }
    if (error && typeof error === 'object' && 'type' in error) {
      if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
        const tooLarge = error.type === 'entity.too.large';
        res.status(tooLarge ? 413 : 400).json({ error: tooLarge ? 'Request body is too large' : 'Request body is not valid JSON' });
        return;
      }
    }
    const errorType = error instanceof Error ? error.name : 'UnknownError';
    const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined;
    // Raw Prisma/provider errors and request URLs can contain clinical data or share tokens.
    if (env.SENTRY_DSN) Sentry.captureMessage('Dignity API request failed', { level: 'error', tags: { errorType, code } });
    logger.error({ errorType, code }, 'Request failed');
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}

const operationsGroups = new Set(['health', 'ready', 'auth', 'patients', 'queue', 'visits', 'catalogue',
  'prescriptions', 'lab-orders', 'lab-reports', 'labs', 'tasks', 'portal', 'users', 'notifications']);
