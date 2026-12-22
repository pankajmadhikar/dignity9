import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';
import { prisma } from '../lib';
import { logger } from '../utils/logger';
import { deliverMessage, followUpMessage } from '../integrations/messaging';
import { zonedStart } from '../utils/domain';

let queue: Queue | null = null;

function connection() {
  return new IORedis(env.REDIS_URL, { maxRetriesPerRequest: 1, connectTimeout: 3000 });
}

export function reminderQueue() {
  if (!queue) {
    queue = new Queue('reminders', { connection: connection() });
  }
  return queue;
}

export async function scheduleFollowUpReminder(taskId: string) {
  if (env.NODE_ENV === 'test') return;
  try {
    const task = await prisma.followUpTask.findUnique({ where: { id: taskId }, include: { clinic: true } });
    if (!task || !['PENDING', 'RESCHEDULED'].includes(task.status)) return;
    const dueDate = task.dueDate.toISOString().slice(0, 10);
    const occurrence = task.reminderVersion;
    const sendAt = zonedStart(dueDate, task.clinic.timezone).getTime() + 9 * 60 * 60 * 1000;
    const delay = Math.max(0, sendAt - Date.now());
    await reminderQueue().add(
      'follow-up',
      { taskId: task.id, dueDate, occurrence },
      {
        jobId: `follow-up-${task.id}-${occurrence}`,
        delay,
        attempts: 5,
        backoff: { type: 'exponential', delay: 15000 },
        removeOnComplete: 200,
        removeOnFail: 200,
      },
    );
  } catch (error) {
    logger.error({ err: error, taskId }, 'Could not schedule the follow-up reminder');
  }
}

export async function processFollowUpReminder(taskId: string, expectedDate: string, occurrence = 0) {
  const task = await prisma.followUpTask.findUnique({
    where: { id: taskId },
    include: { patient: true, clinic: true },
  });
  if (!task || !['PENDING', 'RESCHEDULED'].includes(task.status)) return;
  const due = task.dueDate.toISOString().slice(0, 10);
  if (due !== expectedDate || task.reminderVersion !== occurrence) return;
  const body = followUpMessage(task.clinic.name, due);
  const channel = task.patient.consentWhatsapp ? 'WHATSAPP' : task.patient.consentSms ? 'SMS' : null;
  const occurrenceKey = `${task.id}-${occurrence}`;
  const notification = await prisma.notification.upsert({
    where: { occurrenceKey },
    create: {
      clinicId: task.clinicId,
      patientId: task.patientId,
      followUpTaskId: task.id,
      channel: channel ?? 'SMS',
      template: 'follow_up',
      recipient: task.patient.mobile,
      status: 'QUEUED',
      occurrenceKey,
    },
    update: {},
  });
  if (notification.status === 'SENT' || notification.status === 'SKIPPED') return;
  if (!channel) {
    await prisma.notification.update({
      where: { id: notification.id },
      data: { status: 'SKIPPED', error: 'Patient has not consented to WhatsApp or SMS' },
    });
    return;
  }
  const result = await deliverMessage({ channel, to: task.patient.mobile, body })
    .catch(() => ({ status: 'FAILED' as const, providerRef: undefined, error: 'Messaging provider request did not complete' }));
  await prisma.notification.update({
    where: { id: notification.id },
    data: {
      channel,
      recipient: task.patient.mobile,
      status: result.status,
      providerRef: result.providerRef ?? null,
      error: result.error ?? null,
    },
  });
  if (result.status === 'FAILED') {
    throw new Error(result.error || 'Notification delivery failed');
  }
}

export function closeReminderQueue() {
  return queue?.close();
}
