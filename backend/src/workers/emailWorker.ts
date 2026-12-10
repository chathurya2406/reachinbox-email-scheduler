import { Job, Worker } from 'bullmq';
import { closeDatabasePool, testDatabaseConnection } from '../config/database';
import { env } from '../config/env';
import { closeRedisClient, getRedisConnectionOptions, testRedisConnection } from '../config/redis';
import { runMigrations } from '../db/migrate';
import { closeEmailQueue, EmailJobData } from '../queues/emailQueue';
import {
  claimEmailForProcessing,
  findEmailById,
  markEmailAttemptFailed,
  markEmailSent,
} from '../services/emailRepository';
import { sendTestEmail } from '../services/mailerService';
import { reconcilePendingJobs } from '../services/reconciliationService';
import { logger } from '../utils/logger';

export async function processEmailJob(job: Job<EmailJobData>): Promise<void> {
  const { emailId } = job.data;
  const attemptNumber = job.attemptsMade + 1;
  const maxAttempts = job.opts.attempts ?? env.EMAIL_MAX_RETRIES;

  logger.info(
    { jobId: job.id, emailId, attemptNumber, maxAttempts },
    'Worker picked up email delivery job'
  );

  const email = await findEmailById(emailId);
  if (!email) {
    logger.warn({ emailId, jobId: job.id }, 'Email record not found in MySQL; skipping job');
    return;
  }

  // Idempotency guards: never resend already-sent or cancelled emails
  if (email.status === 'sent') {
    logger.info({ emailId, jobId: job.id }, 'Email already marked sent; skipping duplicate send');
    return;
  }

  if (email.status === 'cancelled') {
    logger.info({ emailId, jobId: job.id }, 'Email was cancelled; skipping job');
    return;
  }

  // Atomic state transition prevents concurrent double-processing
  const claimed = await claimEmailForProcessing(emailId);
  if (!claimed) {
    logger.warn(
      { emailId, currentStatus: email.status, jobId: job.id },
      'Could not claim email for processing (concurrent or non-eligible state); skipping'
    );
    return;
  }

  try {
    const result = await sendTestEmail({
      emailId: email.id,
      to: email.recipientEmail,
      subject: email.subject,
      text: email.body,
    });

    await markEmailSent({
      emailId: email.id,
      attemptNumber,
      previewUrl: result.previewUrl,
      messageId: result.messageId,
    });

    logger.info(
      {
        emailId: email.id,
        jobId: job.id,
        messageId: result.messageId,
        previewUrl: result.previewUrl,
      },
      'Email processed via Ethereal fake SMTP'
    );
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'Unknown SMTP error';
    const willRetry = attemptNumber < maxAttempts;

    await markEmailAttemptFailed({
      emailId: email.id,
      attemptNumber,
      errorMessage,
      willRetry,
    });

    logger.error(
      { err, emailId: email.id, jobId: job.id, attemptNumber, maxAttempts, willRetry },
      'Email delivery attempt failed'
    );

    // Re-throw so BullMQ applies exponential backoff retry or marks job failed
    throw err;
  }
}

export function createEmailWorker(): Worker<EmailJobData> {
  const worker = new Worker<EmailJobData>(env.EMAIL_QUEUE_NAME, processEmailJob, {
    connection: getRedisConnectionOptions(),
    concurrency: env.WORKER_CONCURRENCY,
  });

  worker.on('completed', (job) => {
    logger.debug({ jobId: job.id, emailId: job.data.emailId }, 'BullMQ job completed');
  });

  worker.on('failed', (job, err) => {
    logger.warn(
      { jobId: job?.id, emailId: job?.data?.emailId, err: err.message },
      'BullMQ job attempt failed'
    );
  });

  worker.on('error', (err) => {
    logger.error({ err }, 'BullMQ worker runtime error');
  });

  return worker;
}

async function startWorker(): Promise<void> {
  logger.info(
    { queue: env.EMAIL_QUEUE_NAME, concurrency: env.WORKER_CONCURRENCY },
    'Starting ReachInbox BullMQ Email Worker'
  );

  await runMigrations();

  const [dbOk, redisOk] = await Promise.all([testDatabaseConnection(), testRedisConnection()]);
  if (!dbOk || !redisOk) {
    logger.fatal({ dbOk, redisOk }, 'Worker startup aborted: MySQL or Redis unreachable');
    process.exit(1);
  }

  // Reconcile pending outbox records and recover overdue jobs after restarts
  await reconcilePendingJobs();

  const worker = createEmailWorker();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Graceful worker shutdown initiated');

    try {
      await worker.close();
      await closeEmailQueue();
      await closeRedisClient();
      await closeDatabasePool();
      logger.info('Worker shut down cleanly');
      process.exit(0);
    } catch (err) {
      logger.error({ err }, 'Error during worker shutdown');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

if (require.main === module) {
  startWorker().catch((err) => {
    logger.fatal({ err }, 'Fatal worker startup error');
    process.exit(1);
  });
}
