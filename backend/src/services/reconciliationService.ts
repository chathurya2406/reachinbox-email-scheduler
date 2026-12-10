import { enqueueEmailJob, getEmailQueue } from '../queues/emailQueue';
import { logger } from '../utils/logger';
import {
  findEmailById,
  getActiveScheduledEmails,
  getPendingOutboxEvents,
  insertDeliveryLog,
  markOutboxProcessedAndEmailScheduled,
  recordOutboxFailure,
  recoverStuckProcessingEmails,
} from './emailRepository';

export interface ReconciliationSummary {
  recoveredStuck: number;
  outboxProcessed: number;
  reenqueuedMissing: number;
  errors: number;
}

let activeReconciliation: Promise<ReconciliationSummary> | null = null;

async function runReconciliation(): Promise<ReconciliationSummary> {
  const summary: ReconciliationSummary = {
    recoveredStuck: 0,
    outboxProcessed: 0,
    reenqueuedMissing: 0,
    errors: 0,
  };

  summary.recoveredStuck = await recoverStuckProcessingEmails(5);
  if (summary.recoveredStuck > 0) {
    logger.warn(
      { recoveredStuck: summary.recoveredStuck },
      'Recovered stale processing emails back to scheduled'
    );
  }

  // 1. Replay pending outbox events where DB write succeeded but Redis enqueue did not
  const outboxEvents = await getPendingOutboxEvents(200);
  for (const event of outboxEvents) {
    try {
      const email = await findEmailById(event.emailId);
      if (!email || email.status === 'sent' || email.status === 'cancelled') {
        await markOutboxProcessedAndEmailScheduled(event.id, event.emailId);
        summary.outboxProcessed += 1;
        continue;
      }

      if (event.eventType === 'SCHEDULE_JOB' || event.eventType === 'RETRY_JOB') {
        const jobId = email.bullmqJobId ?? `email-${email.id}`;
        await enqueueEmailJob(email.id, new Date(email.scheduledAt), jobId);
        await markOutboxProcessedAndEmailScheduled(event.id, email.id);
        await insertDeliveryLog({
          emailId: email.id,
          attemptNumber: email.retryCount,
          status: 'reconciled',
          message: `Outbox event ${event.eventType} reconciled to BullMQ`,
        });
        summary.outboxProcessed += 1;
      }
    } catch (err) {
      summary.errors += 1;
      const msg = err instanceof Error ? err.message : 'Outbox reconciliation error';
      await recordOutboxFailure(event.id, msg);
      logger.error({ err, outboxId: event.id, emailId: event.emailId }, 'Outbox replay failed');
    }
  }

  // 2. Verify every pending/scheduled email in MySQL has a live job in BullMQ
  const queue = getEmailQueue();
  const activeEmails = await getActiveScheduledEmails(500);

  for (const email of activeEmails) {
    try {
      const jobId = email.bullmqJobId ?? `email-${email.id}`;
      const existingJob = await queue.getJob(jobId);

      if (!existingJob) {
        await enqueueEmailJob(email.id, new Date(email.scheduledAt), jobId);
        if (email.status === 'pending') {
          await markOutboxProcessedAndEmailScheduled(0, email.id);
        }
        await insertDeliveryLog({
          emailId: email.id,
          attemptNumber: email.retryCount,
          status: 'reconciled',
          message: 'Missing BullMQ job restored from MySQL durable record',
        });
        summary.reenqueuedMissing += 1;
      }
    } catch (err) {
      summary.errors += 1;
      logger.error({ err, emailId: email.id }, 'Failed to reconcile missing BullMQ job');
    }
  }

  logger.info(summary, 'MySQL <-> BullMQ reconciliation pass completed');
  return summary;
}

export async function reconcilePendingJobs(): Promise<ReconciliationSummary> {
  if (!activeReconciliation) {
    activeReconciliation = runReconciliation().finally(() => {
      activeReconciliation = null;
    });
  }
  return activeReconciliation;
}
