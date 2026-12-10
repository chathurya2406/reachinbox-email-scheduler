import { Job, Queue } from 'bullmq';
import { env } from '../config/env';
import { getRedisConnectionOptions } from '../config/redis';
import { logger } from '../utils/logger';

export interface EmailJobData {
  emailId: string;
}

let emailQueue: Queue<EmailJobData> | null = null;

export function getEmailQueue(): Queue<EmailJobData> {
  if (!emailQueue) {
    emailQueue = new Queue<EmailJobData>(env.EMAIL_QUEUE_NAME, {
      connection: getRedisConnectionOptions(),
      defaultJobOptions: {
        attempts: env.EMAIL_MAX_RETRIES,
        backoff: {
          type: 'exponential',
          delay: env.EMAIL_BACKOFF_MS,
        },
        removeOnComplete: {
          count: 1000,
        },
        removeOnFail: false,
      },
    });

    emailQueue.on('error', (err) => {
      logger.error({ err }, 'BullMQ EmailQueue error');
    });
  }

  return emailQueue;
}

export async function enqueueEmailJob(
  emailId: string,
  scheduledAt: Date,
  jobId: string
): Promise<Job<EmailJobData>> {
  const queue = getEmailQueue();
  const delay = Math.max(0, scheduledAt.getTime() - Date.now());

  const job = await queue.add(
    'send-email',
    { emailId },
    {
      jobId,
      delay,
    }
  );

  logger.info({ emailId, jobId: job.id, delayMs: delay }, 'Enqueued BullMQ delayed email job');
  return job;
}

export async function removeEmailJob(jobId: string): Promise<boolean> {
  const queue = getEmailQueue();
  const job = await queue.getJob(jobId);
  if (!job) {
    return false;
  }

  const state = await job.getState();
  if (state === 'delayed' || state === 'waiting' || state === 'prioritized') {
    await job.remove();
    logger.info({ jobId, previousState: state }, 'Removed BullMQ job');
    return true;
  }

  logger.warn({ jobId, state }, 'BullMQ job could not be removed in current state');
  return false;
}

export async function getQueueJobCounts(): Promise<{
  waiting: number;
  delayed: number;
  active: number;
  completed: number;
  failed: number;
  pendingJobs: number;
}> {
  try {
    const queue = getEmailQueue();
    const counts = await queue.getJobCounts('waiting', 'delayed', 'active', 'completed', 'failed');
    const waiting = counts.waiting ?? 0;
    const delayed = counts.delayed ?? 0;
    const active = counts.active ?? 0;
    return {
      waiting,
      delayed,
      active,
      completed: counts.completed ?? 0,
      failed: counts.failed ?? 0,
      pendingJobs: waiting + delayed + active,
    };
  } catch (err) {
    logger.warn({ err }, 'Unable to fetch BullMQ job counts');
    return {
      waiting: 0,
      delayed: 0,
      active: 0,
      completed: 0,
      failed: 0,
      pendingJobs: 0,
    };
  }
}

export async function closeEmailQueue(): Promise<void> {
  if (emailQueue) {
    await emailQueue.close();
    emailQueue = null;
    logger.info('BullMQ email queue closed');
  }
}
