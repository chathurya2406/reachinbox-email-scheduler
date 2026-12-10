import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { closeDatabasePool, getDbPool } from '../src/config/database';
import { closeRedisClient } from '../src/config/redis';
import { runMigrations } from '../src/db/migrate';
import { closeEmailQueue } from '../src/queues/emailQueue';
import { createEmailWorker } from '../src/workers/emailWorker';

const runLive = process.env.RUN_LIVE_INTEGRATION === 'true';

describe.skipIf(!runLive)('Live MySQL + Redis + BullMQ + Ethereal Integration', () => {
  const app = createApp();
  let worker: ReturnType<typeof createEmailWorker>;

  beforeAll(async () => {
    await runMigrations();
    worker = createEmailWorker();
  });

  afterAll(async () => {
    await worker.close();
    await closeEmailQueue();
    await closeRedisClient();
    await closeDatabasePool();
  });

  it('schedules an email, processes it through BullMQ + Ethereal, and persists sent status', async () => {
    const idempotencyKey = `live-test-${Date.now()}`;
    const res = await request(app)
      .post('/api/emails/schedule')
      .set('Idempotency-Key', idempotencyKey)
      .send({
        recipient: 'integration-test@example.com',
        subject: 'Live Integration Test',
        body: 'Testing API -> MySQL -> BullMQ -> Worker -> Ethereal',
        immediate: true,
      });

    expect(res.status).toBe(201);
    const emailId = res.body.data.id as string;

    // Wait up to 15 seconds for worker + Ethereal SMTP to complete
    let finalStatus = 'scheduled';
    let previewUrl: string | null = null;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const detailRes = await request(app).get(`/api/emails/${emailId}`);
      finalStatus = detailRes.body.data.status;
      previewUrl = detailRes.body.data.etherealPreviewUrl;
      if (finalStatus === 'sent' || finalStatus === 'failed') {
        break;
      }
    }

    expect(finalStatus).toBe('sent');
    expect(previewUrl).toContain('ethereal.email');

    // Clean up test row
    await getDbPool().execute('DELETE FROM emails WHERE id = ?', [emailId]);
  }, 20000);
});
