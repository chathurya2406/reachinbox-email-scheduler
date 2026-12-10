import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmailRecord } from '../src/types/email';

const mockRepo = vi.hoisted(() => ({
  createEmailWithOutbox: vi.fn(),
  markOutboxProcessedAndEmailScheduled: vi.fn(),
  recordOutboxFailure: vi.fn(),
  findEmailById: vi.fn(),
  findEmailDetailById: vi.fn(),
  listEmails: vi.fn(),
  getStatusCounts: vi.fn(),
  cancelEmailInDb: vi.fn(),
  prepareRetryInDb: vi.fn(),
  getPendingOutboxEvents: vi.fn(),
  getActiveScheduledEmails: vi.fn(),
  recoverStuckProcessingEmails: vi.fn(),
  insertDeliveryLog: vi.fn(),
}));

const mockQueue = vi.hoisted(() => ({
  enqueueEmailJob: vi.fn(),
  removeEmailJob: vi.fn(),
  getQueueJobCounts: vi.fn(),
  getEmailQueue: vi.fn(),
}));

const mockHealth = vi.hoisted(() => ({
  testDatabaseConnection: vi.fn(),
  testRedisConnection: vi.fn(),
}));

vi.mock('../src/services/emailRepository', () => mockRepo);
vi.mock('../src/queues/emailQueue', () => mockQueue);
vi.mock('../src/config/database', () => ({
  testDatabaseConnection: mockHealth.testDatabaseConnection,
  getDbPool: vi.fn(),
  withTransaction: vi.fn(),
  closeDatabasePool: vi.fn(),
}));
vi.mock('../src/config/redis', () => ({
  testRedisConnection: mockHealth.testRedisConnection,
  getRedisClient: vi.fn(),
  getRedisConnectionOptions: vi.fn(),
  closeRedisClient: vi.fn(),
}));

import { createApp } from '../src/app';

function buildSampleEmail(overrides: Partial<EmailRecord> = {}): EmailRecord {
  const now = new Date().toISOString();
  return {
    id: '11111111-1111-4111-8111-111111111111',
    idempotencyKey: null,
    recipientEmail: 'alice@example.com',
    subject: 'Welcome Email',
    body: 'Hello from ReachInbox!',
    scheduledAt: new Date(Date.now() + 60_000).toISOString(),
    status: 'scheduled',
    bullmqJobId: 'email-11111111-1111-4111-8111-111111111111',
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

describe('Email Scheduler REST API', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('POST /api/emails/schedule', () => {
    it('schedules a valid future email and creates a BullMQ delayed job', async () => {
      const futureIso = new Date(Date.now() + 120_000).toISOString();
      const pendingEmail = buildSampleEmail({ status: 'pending', scheduledAt: futureIso });
      const scheduledEmail = buildSampleEmail({ status: 'scheduled', scheduledAt: futureIso });

      mockRepo.createEmailWithOutbox.mockResolvedValue({
        email: pendingEmail,
        outboxId: 10,
        duplicate: false,
      });
      mockQueue.enqueueEmailJob.mockResolvedValue({ id: pendingEmail.bullmqJobId });
      mockRepo.markOutboxProcessedAndEmailScheduled.mockResolvedValue(undefined);
      mockRepo.findEmailById.mockResolvedValue(scheduledEmail);

      const res = await request(app).post('/api/emails/schedule').send({
        recipient: 'alice@example.com',
        subject: 'Welcome Email',
        body: 'Hello from ReachInbox!',
        scheduledAt: futureIso,
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('scheduled');
      expect(mockRepo.createEmailWithOutbox).toHaveBeenCalledTimes(1);
      expect(mockQueue.enqueueEmailJob).toHaveBeenCalledTimes(1);
      expect(mockRepo.markOutboxProcessedAndEmailScheduled).toHaveBeenCalledWith(10, pendingEmail.id);
    });

    it('supports immediate scheduling when immediate=true', async () => {
      const email = buildSampleEmail({ status: 'scheduled' });
      mockRepo.createEmailWithOutbox.mockResolvedValue({
        email: { ...email, status: 'pending' },
        outboxId: 11,
        duplicate: false,
      });
      mockQueue.enqueueEmailJob.mockResolvedValue({ id: email.bullmqJobId });
      mockRepo.markOutboxProcessedAndEmailScheduled.mockResolvedValue(undefined);
      mockRepo.findEmailById.mockResolvedValue(email);

      const res = await request(app).post('/api/emails/schedule').send({
        recipient: 'alice@example.com',
        subject: 'Immediate Notification',
        body: 'Sending right away.',
        immediate: true,
      });

      expect(res.status).toBe(201);
      expect(mockQueue.enqueueEmailJob).toHaveBeenCalledTimes(1);
    });

    it('returns 200 idempotently for duplicate requests sharing an Idempotency-Key', async () => {
      const existing = buildSampleEmail({ idempotencyKey: 'dup-key-123' });
      mockRepo.createEmailWithOutbox.mockResolvedValue({
        email: existing,
        outboxId: 0,
        duplicate: true,
      });

      const res = await request(app)
        .post('/api/emails/schedule')
        .set('Idempotency-Key', 'dup-key-123')
        .send({
          recipient: 'alice@example.com',
          subject: 'Welcome Email',
          body: 'Hello from ReachInbox!',
          scheduledAt: new Date(Date.now() + 60_000).toISOString(),
        });

      expect(res.status).toBe(200);
      expect(res.body.meta.duplicate).toBe(true);
      expect(mockQueue.enqueueEmailJob).not.toHaveBeenCalled();
    });

    it('rejects invalid recipient email address with 400', async () => {
      const res = await request(app).post('/api/emails/schedule').send({
        recipient: 'not-an-email',
        subject: 'Test',
        body: 'Body',
        scheduledAt: new Date(Date.now() + 60_000).toISOString(),
      });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects missing required fields with 400', async () => {
      const res = await request(app).post('/api/emails/schedule').send({
        recipient: 'alice@example.com',
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects invalid scheduledAt date format with 400', async () => {
      const res = await request(app).post('/api/emails/schedule').send({
        recipient: 'alice@example.com',
        subject: 'Test',
        body: 'Body',
        scheduledAt: 'next-tuesday',
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects past scheduledAt date with 400', async () => {
      const pastIso = new Date(Date.now() - 60_000).toISOString();
      const res = await request(app).post('/api/emails/schedule').send({
        recipient: 'alice@example.com',
        subject: 'Past Email',
        body: 'Should fail',
        scheduledAt: pastIso,
      });

      expect(res.status).toBe(400);
      expect(res.body.error.details.scheduledAt[0]).toMatch(/future/i);
    });
  });

  describe('GET /api/emails endpoints', () => {
    it('lists paginated emails with filtering', async () => {
      const email = buildSampleEmail();
      mockRepo.listEmails.mockResolvedValue({
        items: [email],
        pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
      });

      const res = await request(app).get('/api/emails?page=1&limit=10&status=scheduled');
      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(1);
      expect(mockRepo.listEmails).toHaveBeenCalledWith(
        expect.objectContaining({ page: 1, limit: 10, status: 'scheduled' })
      );
    });

    it('returns email details by ID and 404 when missing', async () => {
      const detail = { ...buildSampleEmail(), deliveryLogs: [] };
      mockRepo.findEmailDetailById.mockResolvedValueOnce(detail).mockResolvedValueOnce(null);

      const okRes = await request(app).get(`/api/emails/${detail.id}`);
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.id).toBe(detail.id);

      const notFoundRes = await request(app).get(`/api/emails/${detail.id}`);
      expect(notFoundRes.status).toBe(404);
    });
  });

  describe('DELETE /api/emails/:id and POST /api/emails/:id/retry', () => {
    it('cancels a scheduled email and removes its BullMQ job', async () => {
      const scheduled = buildSampleEmail({ status: 'scheduled' });
      const cancelled = buildSampleEmail({ status: 'cancelled' });
      mockRepo.findEmailById.mockResolvedValue(scheduled);
      mockRepo.cancelEmailInDb.mockResolvedValue(cancelled);
      mockQueue.removeEmailJob.mockResolvedValue(true);

      const res = await request(app).delete(`/api/emails/${scheduled.id}`);
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('cancelled');
      expect(mockQueue.removeEmailJob).toHaveBeenCalledWith(scheduled.bullmqJobId);
    });

    it('returns 409 when cancelling an already sent email', async () => {
      const sent = buildSampleEmail({ status: 'sent' });
      mockRepo.findEmailById.mockResolvedValue(sent);

      const res = await request(app).delete(`/api/emails/${sent.id}`);
      expect(res.status).toBe(409);
    });

    it('retries a failed email and returns 409 if not failed', async () => {
      const failed = buildSampleEmail({ status: 'failed' });
      const reQueued = buildSampleEmail({ status: 'scheduled' });

      mockRepo.findEmailById.mockResolvedValueOnce(failed).mockResolvedValueOnce(reQueued);
      mockRepo.prepareRetryInDb.mockResolvedValue({
        email: { ...failed, status: 'pending' },
        outboxId: 22,
      });
      mockQueue.enqueueEmailJob.mockResolvedValue({ id: 'new-job' });
      mockRepo.markOutboxProcessedAndEmailScheduled.mockResolvedValue(undefined);

      const okRes = await request(app).post(`/api/emails/${failed.id}/retry`);
      expect(okRes.status).toBe(200);
      expect(mockQueue.enqueueEmailJob).toHaveBeenCalledTimes(1);

      mockRepo.findEmailById.mockResolvedValueOnce(buildSampleEmail({ status: 'sent' }));
      const conflictRes = await request(app).post(`/api/emails/${failed.id}/retry`);
      expect(conflictRes.status).toBe(409);
    });
  });

  describe('GET /api/health', () => {
    it('returns 200 when MySQL and Redis are healthy, 503 when degraded', async () => {
      mockHealth.testDatabaseConnection.mockResolvedValueOnce(true);
      mockHealth.testRedisConnection.mockResolvedValueOnce(true);
      mockQueue.getQueueJobCounts.mockResolvedValueOnce({
        waiting: 1,
        delayed: 2,
        active: 0,
        completed: 5,
        failed: 0,
        pendingJobs: 3,
      });

      const okRes = await request(app).get('/api/health');
      expect(okRes.status).toBe(200);
      expect(okRes.body.status).toBe('healthy');

      mockHealth.testDatabaseConnection.mockResolvedValueOnce(true);
      mockHealth.testRedisConnection.mockResolvedValueOnce(false);
      const downRes = await request(app).get('/api/health');
      expect(downRes.status).toBe(503);
      expect(downRes.body.status).toBe('degraded');
    });
  });
});
