import type { FollowUpTask, Prisma } from '@prisma/client';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';
import { prisma } from '../lib';
import { zonedStart } from '../utils/domain';
import { logger } from '../utils/logger';

type ReminderTask = Pick<FollowUpTask, 'id' | 'dueDate' | 'reminderVersion'>;

export async function recordReminderDispatch(tx: Prisma.TransactionClient, task: ReminderTask, timezone: string) {
  const { id: taskId, dueDate, reminderVersion: version } = task;
  const scheduledAt = zonedStart(dueDate.toISOString().slice(0, 10), timezone).getTime() + 9 * 60 * 60 * 1000;
  await tx.reminderDispatch.upsert({
    where: { taskId_version: { taskId, version } },
    create: { taskId, version, dueDate, nextAttemptAt: new Date(scheduledAt) },
    update: {},
  });
}

export async function dispatchDueReminders(
  enqueue: (taskId: string, dueDate: string, version: number) => Promise<unknown>,
  now = new Date(),
) {
  const due = await prisma.reminderDispatch.findMany({
    where: { queuedAt: null, nextAttemptAt: { lte: now } },
    orderBy: { nextAttemptAt: 'asc' },
    take: 25,
    include: { task: { select: { status: true, reminderVersion: true } } },
  });

  for (const dispatch of due) {
    const { taskId, version, attempts, nextAttemptAt, task } = dispatch;
    const key = { taskId_version: { taskId, version } };
    const guard = { taskId, version, queuedAt: null, nextAttemptAt };
    if (task.reminderVersion !== version || !['PENDING', 'RESCHEDULED'].includes(task.status)) {
      await prisma.reminderDispatch.deleteMany({ where: guard });
      continue;
    }
    const retryAt = new Date(now.getTime() + Math.min(15 * 60_000, 60_000 * 2 ** Math.min(attempts, 4)));
    const claimed = await prisma.reminderDispatch.updateMany({
      where: guard,
      data: { attempts: { increment: 1 }, nextAttemptAt: retryAt },
    });
    if (!claimed.count) continue;
    try {
      await enqueue(taskId, dispatch.dueDate.toISOString().slice(0, 10), version);
      await prisma.reminderDispatch.update({ where: key, data: { queuedAt: new Date() } });
    } catch (error) {
      logger.warn({ err: error, taskId, version, retryAt }, 'Reminder dispatch will retry');
      // Redis is shared by the batch. Leave unclaimed rows available for the next sweep.
      break;
    }
  }
}

export function startReminderDispatch() {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | undefined;

  function run() {
    running = sweep().finally(() => {
      if (!stopped) timer = setTimeout(run, 5000);
    });
  }

  async function sweep() {
    let connection: IORedis | undefined;
    let queue: Queue | undefined;
    try {
      await dispatchDueReminders(async (taskId, dueDate, occurrence) => {
        if (!queue) {
          connection = new IORedis(env.REDIS_URL, {
            lazyConnect: true,
            enableOfflineQueue: false,
            connectTimeout: 1500,
            commandTimeout: 2500,
            maxRetriesPerRequest: 1,
            retryStrategy: () => null,
          });
          connection.on('error', () => {
            // Connection failures are reported with the claimed dispatch in dispatchDueReminders.
          });
          await connection.connect();
          queue = new Queue('reminders', { connection, skipWaitingForReady: true });
          queue.on('error', (err) => logger.warn({ err }, 'Reminder producer connection failed'));
        }
        await queue.add('follow-up', { taskId, dueDate, occurrence }, {
          jobId: `follow-up-${taskId}-${occurrence}`,
          attempts: 5,
          backoff: { type: 'exponential', delay: 15000 },
          removeOnComplete: 200,
          removeOnFail: 200,
        });
      });
    } catch (error) {
      logger.warn({ err: error }, 'Could not scan for due reminder dispatches');
    } finally {
      connection?.disconnect();
      await queue?.close();
    }
  }

  run();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await running;
  };
}
