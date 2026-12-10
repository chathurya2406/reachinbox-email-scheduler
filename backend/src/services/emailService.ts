import { randomUUID } from 'node:crypto';
import { env } from '../config/env';
import {
  enqueueEmailJob,
  getQueueJobCounts,
  removeEmailJob,
} from '../queues/emailQueue';
import {
  EmailDetail,
  EmailListQuery,
  EmailRecord,
  EmailStats,
  PaginatedEmailsResult,
  ScheduleEmailInput,
} from '../types/email';
import { ConflictError, NotFoundError } from '../utils/errors';
import { logger } from '../utils/logger';
import {
  cancelEmailInDb,
  createEmailWithOutbox,
  findEmailById,
  findEmailDetailById,
  getStatusCounts,
  listEmails,
  markOutboxProcessedAndEmailScheduled,
  prepareRetryInDb,
  recordOutboxFailure,
} from './emailRepository';

export interface ScheduleEmailResponse {
  email: EmailRecord;
  duplicate: boolean;
  queued: boolean;
}

export async function scheduleEmail(input: ScheduleEmailInput): Promise<ScheduleEmailResponse> {
  const id = randomUUID();
  const bullmqJobId = `email-${id}`;
  const effectiveScheduledAt = input.immediate ? new Date() : input.scheduledAt;

  const { email, outboxId, duplicate } = await createEmailWithOutbox({
    id,
    idempotencyKey: input.idempotencyKey,
    recipientEmail: input.recipientEmail,
    subject: input.subject,
    body: input.body,
    scheduledAt: effectiveScheduledAt,
    bullmqJobId,
    maxRetries: env.EMAIL_MAX_RETRIES,
  });

  if (duplicate) {
    logger.info(
      { emailId: email.id, idempotencyKey: input.idempotencyKey },
      'Duplicate schedule request returned idempotently'
    );
    return { email, duplicate: true, queued: email.status !== 'pending' };
  }

  try {
    await enqueueEmailJob(email.id, effectiveScheduledAt, bullmqJobId);
    await markOutboxProcessedAndEmailScheduled(outboxId, email.id);
    const updated = await findEmailById(email.id);
    return {
      email: updated ?? { ...email, status: 'scheduled' },
      duplicate: false,
      queued: true,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown queue error';
    await recordOutboxFailure(outboxId, message);
    logger.error(
      { err, emailId: email.id, outboxId },
      'Failed to enqueue BullMQ job immediately; retained in MySQL outbox for reconciliation'
    );
    return {
      email,
      duplicate: false,
      queued: false,
    };
  }
}

export async function getEmails(query: EmailListQuery): Promise<PaginatedEmailsResult> {
  return listEmails(query);
}

export async function getEmailById(id: string): Promise<EmailDetail> {
  const detail = await findEmailDetailById(id);
  if (!detail) {
    throw new NotFoundError(`Email with ID ${id} was not found`);
  }
  return detail;
}

export async function getDashboardStats(): Promise<EmailStats> {
  const [dbCounts, queueCounts] = await Promise.all([getStatusCounts(), getQueueJobCounts()]);
  return {
    ...dbCounts,
    pendingJobs: queueCounts.pendingJobs,
  };
}

export async function cancelScheduledEmail(id: string): Promise<EmailRecord> {
  const existing = await findEmailById(id);
  if (!existing) {
    throw new NotFoundError(`Email with ID ${id} was not found`);
  }

  if (existing.status !== 'pending' && existing.status !== 'scheduled') {
    throw new ConflictError(
      `Cannot cancel email with status '${existing.status}'. Only pending or scheduled emails can be cancelled.`
    );
  }

  const cancelled = await cancelEmailInDb(id);
  if (!cancelled) {
    throw new ConflictError('Email status changed concurrently and could not be cancelled');
  }

  if (existing.bullmqJobId) {
    try {
      await removeEmailJob(existing.bullmqJobId);
    } catch (err) {
      logger.warn(
        { err, emailId: id, bullmqJobId: existing.bullmqJobId },
        'Failed to remove BullMQ job during cancellation; worker idempotency guard will skip it'
      );
    }
  }

  return cancelled;
}

export async function retryFailedEmail(id: string): Promise<EmailRecord> {
  const existing = await findEmailById(id);
  if (!existing) {
    throw new NotFoundError(`Email with ID ${id} was not found`);
  }

  if (existing.status !== 'failed') {
    throw new ConflictError(
      `Only failed emails can be retried (current status: '${existing.status}')`
    );
  }

  const newJobId = `email-${id}-retry-${Date.now()}`;
  const prepared = await prepareRetryInDb(id, newJobId);
  if (!prepared) {
    throw new ConflictError('Email is no longer in failed state');
  }

  try {
    await enqueueEmailJob(id, new Date(), newJobId);
    await markOutboxProcessedAndEmailScheduled(prepared.outboxId, id);
    const updated = await findEmailById(id);
    return updated ?? { ...prepared.email, status: 'scheduled' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown queue error';
    await recordOutboxFailure(prepared.outboxId, message);
    logger.error({ err, emailId: id }, 'Failed to enqueue retry job; retained in outbox');
    return prepared.email;
  }
}
