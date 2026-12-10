import type { Job } from 'bullmq';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmailJobData } from '../src/queues/emailQueue';
import type { EmailRecord } from '../src/types/email';

const mockRepo = vi.hoisted(() => ({
  findEmailById: vi.fn(),
  claimEmailForProcessing: vi.fn(),
  markEmailSent: vi.fn(),
  markEmailAttemptFailed: vi.fn(),
  getPendingOutboxEvents: vi.fn(),
  getActiveScheduledEmails: vi.fn(),
  recoverStuckProcessingEmails: vi.fn(),
  markOutboxProcessedAndEmailScheduled: vi.fn(),
  recordOutboxFailure: vi.fn(),
  insertDeliveryLog: vi.fn(),
}));

const mockMailer = vi.hoisted(() => ({
  sendTestEmail: vi.fn(),
}));

const mockQueue = vi.hoisted(() => ({
  enqueueEmailJob: vi.fn(),
  getEmailQueue: vi.fn(),
  closeEmailQueue: vi.fn(),
}));

vi.mock('../src/services/emailRepository', () => mockRepo);
vi.mock('../src/services/mailerService', () => mockMailer);
vi.mock('../src/queues/emailQueue', () => mockQueue);

import { reconcilePendingJobs } from '../src/services/reconciliationService';
import { processEmailJob } from '../src/workers/emailWorker';

function makeJob(emailId: string, attemptsMade = 0, attempts = 3): Job<EmailJobData> {
  return {
    id: `email-${emailId}`,
    data: { emailId },
    attemptsMade,
    opts: { attempts },
  } as unknown as Job<EmailJobData>;
}

function makeEmail(overrides: Partial<EmailRecord> = {}): EmailRecord {
  const now = new Date().toISOString();
  return {
    id: '22222222-2222-4222-8222-222222222222',
    idempotencyKey: null,
    recipientEmail: 'bob@example.com',
    subject: 'Worker Test',
    body: 'Testing worker processing',
    scheduledAt: now,
    status: 'scheduled',
    bullmqJobId: 'email-22222222-2222-4222-8222-222222222222',
    sentAt: null,
    retryCount: 0,
    maxRetries: 3,
    errorMessage: null,
    etherealPreviewUrl: null,
    etherealMessageId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('BullMQ Email Worker & Reconciliation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('processes a scheduled job, sends via Ethereal, and updates MySQL to sent', async () => {
    const email = makeEmail();
    mockRepo.findEmailById.mockResolvedValue(email);
    mockRepo.claimEmailForProcessing.mockResolvedValue(true);
    mockMailer.sendTestEmail.mockResolvedValue({
      messageId: '<msg-1@ethereal.email>',
      previewUrl: 'https://ethereal.email/message/abc123',
    });

    await processEmailJob(makeJob(email.id, 0, 3));

    expect(mockMailer.sendTestEmail).toHaveBeenCalledWith({
      emailId: email.id,
      to: email.recipientEmail,
      subject: email.subject,
      text: email.body,
    });
    expect(mockRepo.markEmailSent).toHaveBeenCalledWith({
      emailId: email.id,
      attemptNumber: 1,
      previewUrl: 'https://ethereal.email/message/abc123',
      messageId: '<msg-1@ethereal.email>',
    });
  });

  it('prevents duplicate sending when email is already sent or cancelled', async () => {
    mockRepo.findEmailById.mockResolvedValueOnce(makeEmail({ status: 'sent' }));
    await processEmailJob(makeJob('22222222-2222-4222-8222-222222222222'));
    expect(mockRepo.claimEmailForProcessing).not.toHaveBeenCalled();
    expect(mockMailer.sendTestEmail).not.toHaveBeenCalled();

    mockRepo.findEmailById.mockResolvedValueOnce(makeEmail({ status: 'cancelled' }));
    await processEmailJob(makeJob('22222222-2222-4222-8222-222222222222'));
    expect(mockMailer.sendTestEmail).not.toHaveBeenCalled();
  });

  it('marks attempt for retry when SMTP fails before max attempts', async () => {
    const email = makeEmail();
    mockRepo.findEmailById.mockResolvedValue(email);
    mockRepo.claimEmailForProcessing.mockResolvedValue(true);
    mockMailer.sendTestEmail.mockRejectedValue(new Error('SMTP connection timeout'));

    await expect(processEmailJob(makeJob(email.id, 0, 3))).rejects.toThrow('SMTP connection timeout');

    expect(mockRepo.markEmailAttemptFailed).toHaveBeenCalledWith({
      emailId: email.id,
      attemptNumber: 1,
      errorMessage: 'SMTP connection timeout',
      willRetry: true,
    });
  });

  it('marks email as failed when final retry attempt fails', async () => {
    const email = makeEmail({ retryCount: 2 });
    mockRepo.findEmailById.mockResolvedValue(email);
    mockRepo.claimEmailForProcessing.mockResolvedValue(true);
    mockMailer.sendTestEmail.mockRejectedValue(new Error('Permanent SMTP failure'));

    await expect(processEmailJob(makeJob(email.id, 2, 3))).rejects.toThrow('Permanent SMTP failure');

    expect(mockRepo.markEmailAttemptFailed).toHaveBeenCalledWith({
      emailId: email.id,
      attemptNumber: 3,
      errorMessage: 'Permanent SMTP failure',
      willRetry: false,
    });
  });

  it('reconciles pending outbox events and missing BullMQ jobs on recovery', async () => {
    const email = makeEmail({ status: 'pending' });
    mockRepo.recoverStuckProcessingEmails.mockResolvedValue(1);
    mockRepo.getPendingOutboxEvents.mockResolvedValue([
      {
        id: 1,
        emailId: email.id,
        eventType: 'SCHEDULE_JOB',
        payload: {},
        status: 'pending',
        attempts: 0,
        lastError: null,
        createdAt: new Date().toISOString(),
        processedAt: null,
      },
    ]);
    mockRepo.findEmailById.mockResolvedValue(email);
    mockRepo.getActiveScheduledEmails.mockResolvedValue([email]);
    mockQueue.getEmailQueue.mockReturnValue({
      getJob: vi.fn().mockResolvedValue(null),
    });

    const summary = await reconcilePendingJobs();

    expect(summary.recoveredStuck).toBe(1);
    expect(summary.outboxProcessed).toBe(1);
    expect(summary.reenqueuedMissing).toBe(1);
    expect(mockQueue.enqueueEmailJob).toHaveBeenCalledTimes(2);
  });
});
