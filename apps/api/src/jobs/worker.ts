import 'dotenv/config';
import { Worker } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { processFollowUpReminder } from './reminders';
import { startReminderDispatch } from './reminder-dispatch';
import { prisma } from '../lib';

const connection = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });
const stopDispatch = startReminderDispatch();

const worker = new Worker(
  'reminders',
  async (job) => {
    if (job.name === 'follow-up' && typeof job.data?.taskId === 'string') {
      const expectedDate = typeof job.data.dueDate === 'string' ? job.data.dueDate : job.id?.slice(-10);
      const occurrence = typeof job.data.occurrence === 'number' ? job.data.occurrence : 0;
      if (expectedDate) await processFollowUpReminder(job.data.taskId, expectedDate, occurrence);
    }
  },
  { connection },
);

worker.on('failed', (job) => {
  logger.error({ attemptsMade: job?.attemptsMade, terminal: job ? job.attemptsMade >= (job.opts.attempts ?? 1) : null }, 'Reminder job failed');
});

worker.on('ready', () => {
  logger.info('Reminder worker is listening');
});

worker.on('error', () => logger.warn('Reminder worker connection failed'));
connection.on('error', () => {
  // BullMQ reports connection failures through the worker error event.
});

async function close() {
  // A worker that cannot reach Redis cannot acknowledge a job or wait for
  // its blocking connection to become ready. BullMQ recovers stalled jobs.
  await Promise.all([stopDispatch(), worker.close(connection.status !== 'ready')]);
  connection.disconnect();
  await prisma.$disconnect();
}

process.once('SIGTERM', () => void close());
process.once('SIGINT', () => void close());
