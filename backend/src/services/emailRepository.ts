import { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { getDbPool, withTransaction } from '../config/database';
import {
  DeliveryLogStatus,
  EmailDeliveryLog,
  EmailDetail,
  EmailListQuery,
  EmailRecord,
  EmailStats,
  EmailStatus,
  OutboxEventType,
  OutboxRecord,
  PaginatedEmailsResult,
} from '../types/email';
import { toIsoUtcString, toMySqlUtcDatetime } from '../utils/dateUtils';

interface EmailRow extends RowDataPacket {
  id: string;
  idempotency_key: string | null;
  recipient_email: string;
  subject: string;
  body: string;
  scheduled_at: Date | string;
  status: EmailStatus;
  bullmq_job_id: string | null;
  sent_at: Date | string | null;
  retry_count: number;
  max_retries: number;
  error_message: string | null;
  ethereal_preview_url: string | null;
  ethereal_message_id: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface DeliveryLogRow extends RowDataPacket {
  id: number;
  email_id: string;
  attempt_number: number;
  status: DeliveryLogStatus;
  message: string | null;
  ethereal_preview_url: string | null;
  created_at: Date | string;
}

interface OutboxRow extends RowDataPacket {
  id: number;
  email_id: string;
  event_type: OutboxEventType;
  payload: string | Record<string, unknown>;
  status: 'pending' | 'processed' | 'failed';
  attempts: number;
  last_error: string | null;
  created_at: Date | string;
  processed_at: Date | string | null;
}

interface StatusCountRow extends RowDataPacket {
  status: EmailStatus;
  count: number;
}

const SORT_COLUMN_MAP: Record<EmailListQuery['sortBy'], string> = {
  scheduledAt: 'scheduled_at',
  createdAt: 'created_at',
};

function mapEmailRow(row: EmailRow): EmailRecord {
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    recipientEmail: row.recipient_email,
    subject: row.subject,
    body: row.body,
    scheduledAt: toIsoUtcString(row.scheduled_at) ?? new Date().toISOString(),
    status: row.status,
    bullmqJobId: row.bullmq_job_id,
    sentAt: toIsoUtcString(row.sent_at),
    retryCount: Number(row.retry_count),
    maxRetries: Number(row.max_retries),
    errorMessage: row.error_message,
    etherealPreviewUrl: row.ethereal_preview_url,
    etherealMessageId: row.ethereal_message_id,
    createdAt: toIsoUtcString(row.created_at) ?? new Date().toISOString(),
    updatedAt: toIsoUtcString(row.updated_at) ?? new Date().toISOString(),
  };
}

function mapDeliveryLogRow(row: DeliveryLogRow): EmailDeliveryLog {
  return {
    id: Number(row.id),
    emailId: row.email_id,
    attemptNumber: Number(row.attempt_number),
    status: row.status,
    message: row.message,
    etherealPreviewUrl: row.ethereal_preview_url,
    createdAt: toIsoUtcString(row.created_at) ?? new Date().toISOString(),
  };
}

function mapOutboxRow(row: OutboxRow): OutboxRecord {
  let payload: Record<string, unknown> = {};
  if (typeof row.payload === 'string') {
    try {
      payload = JSON.parse(row.payload) as Record<string, unknown>;
    } catch {
      payload = {};
    }
  } else if (row.payload && typeof row.payload === 'object') {
    payload = row.payload;
  }

  return {
    id: Number(row.id),
    emailId: row.email_id,
    eventType: row.event_type,
    payload,
    status: row.status,
    attempts: Number(row.attempts),
    lastError: row.last_error,
    createdAt: toIsoUtcString(row.created_at) ?? new Date().toISOString(),
    processedAt: toIsoUtcString(row.processed_at),
  };
}

export async function findEmailByIdempotencyKey(
  key: string,
  conn?: PoolConnection
): Promise<EmailRecord | null> {
  const executor = conn ?? getDbPool();
  const [rows] = await executor.query<EmailRow[]>(
    'SELECT * FROM emails WHERE idempotency_key = ? LIMIT 1',
    [key]
  );
  return rows.length > 0 ? mapEmailRow(rows[0]) : null;
}

export async function createEmailWithOutbox(params: {
  id: string;
  idempotencyKey?: string;
  recipientEmail: string;
  subject: string;
  body: string;
  scheduledAt: Date;
  bullmqJobId: string;
  maxRetries: number;
}): Promise<{ email: EmailRecord; outboxId: number; duplicate: boolean }> {
  return withTransaction(async (conn) => {
    if (params.idempotencyKey) {
      const existing = await findEmailByIdempotencyKey(params.idempotencyKey, conn);
      if (existing) {
        return { email: existing, outboxId: 0, duplicate: true };
      }
    }

    const scheduledUtc = toMySqlUtcDatetime(params.scheduledAt);
    await conn.execute<ResultSetHeader>(
      `INSERT INTO emails (
        id, idempotency_key, recipient_email, subject, body, scheduled_at,
        status, bullmq_job_id, max_retries
      ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [
        params.id,
        params.idempotencyKey ?? null,
        params.recipientEmail,
        params.subject,
        params.body,
        scheduledUtc,
        params.bullmqJobId,
        params.maxRetries,
      ]
    );

    const outboxPayload = JSON.stringify({
      emailId: params.id,
      bullmqJobId: params.bullmqJobId,
      scheduledAt: params.scheduledAt.toISOString(),
    });

    const [outboxResult] = await conn.execute<ResultSetHeader>(
      `INSERT INTO email_outbox (email_id, event_type, payload, status)
       VALUES (?, 'SCHEDULE_JOB', ?, 'pending')`,
      [params.id, outboxPayload]
    );

    const [rows] = await conn.query<EmailRow[]>('SELECT * FROM emails WHERE id = ? LIMIT 1', [
      params.id,
    ]);

    return {
      email: mapEmailRow(rows[0]),
      outboxId: outboxResult.insertId,
      duplicate: false,
    };
  });
}

export async function markOutboxProcessedAndEmailScheduled(
  outboxId: number,
  emailId: string
): Promise<void> {
  await withTransaction(async (conn) => {
    if (outboxId > 0) {
      await conn.execute(
        `UPDATE email_outbox
         SET status = 'processed', processed_at = NOW(3), last_error = NULL
         WHERE id = ?`,
        [outboxId]
      );
    }

    const [result] = await conn.execute<ResultSetHeader>(
      `UPDATE emails
       SET status = 'scheduled'
       WHERE id = ? AND status = 'pending'`,
      [emailId]
    );

    if (result.affectedRows > 0) {
      await conn.execute(
        `INSERT INTO email_delivery_logs (email_id, attempt_number, status, message)
         VALUES (?, 0, 'scheduled', 'Job enqueued in BullMQ')`,
        [emailId]
      );
    }
  });
}

export async function recordOutboxFailure(outboxId: number, errorMessage: string): Promise<void> {
  if (outboxId <= 0) return;
  await getDbPool().execute(
    `UPDATE email_outbox
     SET attempts = attempts + 1, last_error = ?
     WHERE id = ?`,
    [errorMessage.slice(0, 2000), outboxId]
  );
}

export async function findEmailById(id: string): Promise<EmailRecord | null> {
  const [rows] = await getDbPool().query<EmailRow[]>(
    'SELECT * FROM emails WHERE id = ? LIMIT 1',
    [id]
  );
  return rows.length > 0 ? mapEmailRow(rows[0]) : null;
}

export async function findEmailDetailById(id: string): Promise<EmailDetail | null> {
  const email = await findEmailById(id);
  if (!email) return null;

  const [logRows] = await getDbPool().query<DeliveryLogRow[]>(
    `SELECT * FROM email_delivery_logs
     WHERE email_id = ?
     ORDER BY created_at ASC, id ASC`,
    [id]
  );

  return {
    ...email,
    deliveryLogs: logRows.map(mapDeliveryLogRow),
  };
}

export async function listEmails(query: EmailListQuery): Promise<PaginatedEmailsResult> {
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (query.status) {
    conditions.push('status = ?');
    params.push(query.status);
  }

  if (query.search && query.search.trim().length > 0) {
    const escaped = query.search.trim().replace(/[%_\\]/g, '\\$&');
    const likePattern = `%${escaped}%`;
    conditions.push('(recipient_email LIKE ? OR subject LIKE ? OR id LIKE ?)');
    params.push(likePattern, likePattern, likePattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sortCol = SORT_COLUMN_MAP[query.sortBy] ?? 'scheduled_at';
  const sortDir = query.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const offset = (query.page - 1) * query.limit;

  const pool = getDbPool();

  const [countRows] = await pool.query<Array<RowDataPacket & { total: number }>>(
    `SELECT COUNT(*) AS total FROM emails ${whereClause}`,
    params
  );
  const total = Number(countRows[0]?.total ?? 0);

  const [rows] = await pool.query<EmailRow[]>(
    `SELECT * FROM emails ${whereClause}
     ORDER BY ${sortCol} ${sortDir}, created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, query.limit, offset]
  );

  return {
    items: rows.map(mapEmailRow),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getStatusCounts(): Promise<Omit<EmailStats, 'pendingJobs'>> {
  const [rows] = await getDbPool().query<StatusCountRow[]>(
    'SELECT status, COUNT(*) AS count FROM emails GROUP BY status'
  );

  const stats: Omit<EmailStats, 'pendingJobs'> = {
    total: 0,
    pending: 0,
    scheduled: 0,
    processing: 0,
    sent: 0,
    failed: 0,
    cancelled: 0,
  };

  for (const row of rows) {
    const count = Number(row.count);
    stats[row.status] = count;
    stats.total += count;
  }

  return stats;
}

export async function claimEmailForProcessing(emailId: string): Promise<boolean> {
  const [result] = await getDbPool().execute<ResultSetHeader>(
    `UPDATE emails
     SET status = 'processing'
     WHERE id = ? AND status IN ('pending', 'scheduled', 'failed')`,
    [emailId]
  );
  return result.affectedRows > 0;
}

export async function markEmailSent(params: {
  emailId: string;
  attemptNumber: number;
  previewUrl: string | null;
  messageId: string | null;
}): Promise<void> {
  await withTransaction(async (conn) => {
    await conn.execute(
      `UPDATE emails
       SET status = 'sent',
           sent_at = NOW(3),
           ethereal_preview_url = ?,
           ethereal_message_id = ?,
           error_message = NULL
       WHERE id = ?`,
      [params.previewUrl, params.messageId, params.emailId]
    );

    await conn.execute(
      `INSERT INTO email_delivery_logs (email_id, attempt_number, status, message, ethereal_preview_url)
       VALUES (?, ?, 'sent', 'Email delivered via Ethereal fake SMTP', ?)`,
      [params.emailId, params.attemptNumber, params.previewUrl]
    );
  });
}

export async function markEmailAttemptFailed(params: {
  emailId: string;
  attemptNumber: number;
  errorMessage: string;
  willRetry: boolean;
}): Promise<void> {
  const nextStatus: EmailStatus = params.willRetry ? 'scheduled' : 'failed';
  const truncatedError = params.errorMessage.slice(0, 4000);

  await withTransaction(async (conn) => {
    await conn.execute(
      `UPDATE emails
       SET status = ?,
           retry_count = retry_count + 1,
           error_message = ?
       WHERE id = ? AND status = 'processing'`,
      [nextStatus, truncatedError, params.emailId]
    );

    await conn.execute(
      `INSERT INTO email_delivery_logs (email_id, attempt_number, status, message)
       VALUES (?, ?, 'failed', ?)`,
      [
        params.emailId,
        params.attemptNumber,
        params.willRetry
          ? `Attempt failed (will retry): ${truncatedError}`
          : `Final delivery failure: ${truncatedError}`,
      ]
    );
  });
}

export async function cancelEmailInDb(emailId: string): Promise<EmailRecord | null> {
  return withTransaction(async (conn) => {
    const [result] = await conn.execute<ResultSetHeader>(
      `UPDATE emails
       SET status = 'cancelled'
       WHERE id = ? AND status IN ('pending', 'scheduled')`,
      [emailId]
    );

    if (result.affectedRows === 0) {
      return null;
    }

    await conn.execute(
      `UPDATE email_outbox
       SET status = 'processed', processed_at = NOW(3)
       WHERE email_id = ? AND status = 'pending'`,
      [emailId]
    );

    await conn.execute(
      `INSERT INTO email_delivery_logs (email_id, attempt_number, status, message)
       VALUES (?, 0, 'cancelled', 'Scheduled email cancelled by user')`,
      [emailId]
    );

    const [rows] = await conn.query<EmailRow[]>('SELECT * FROM emails WHERE id = ? LIMIT 1', [
      emailId,
    ]);
    return rows.length > 0 ? mapEmailRow(rows[0]) : null;
  });
}

export async function prepareRetryInDb(
  emailId: string,
  newJobId: string
): Promise<{ email: EmailRecord; outboxId: number } | null> {
  return withTransaction(async (conn) => {
    const [result] = await conn.execute<ResultSetHeader>(
      `UPDATE emails
       SET status = 'pending',
           bullmq_job_id = ?,
           error_message = NULL,
           scheduled_at = NOW(3)
       WHERE id = ? AND status = 'failed'`,
      [newJobId, emailId]
    );

    if (result.affectedRows === 0) {
      return null;
    }

    const payload = JSON.stringify({
      emailId,
      bullmqJobId: newJobId,
      scheduledAt: new Date().toISOString(),
    });

    const [outboxRes] = await conn.execute<ResultSetHeader>(
      `INSERT INTO email_outbox (email_id, event_type, payload, status)
       VALUES (?, 'RETRY_JOB', ?, 'pending')`,
      [emailId, payload]
    );

    const [rows] = await conn.query<EmailRow[]>('SELECT * FROM emails WHERE id = ? LIMIT 1', [
      emailId,
    ]);

    return {
      email: mapEmailRow(rows[0]),
      outboxId: outboxRes.insertId,
    };
  });
}

export async function getPendingOutboxEvents(limit = 100): Promise<OutboxRecord[]> {
  const [rows] = await getDbPool().query<OutboxRow[]>(
    `SELECT * FROM email_outbox
     WHERE status = 'pending'
     ORDER BY created_at ASC, id ASC
     LIMIT ?`,
    [limit]
  );
  return rows.map(mapOutboxRow);
}

export async function getActiveScheduledEmails(limit = 500): Promise<EmailRecord[]> {
  const [rows] = await getDbPool().query<EmailRow[]>(
    `SELECT * FROM emails
     WHERE status IN ('pending', 'scheduled')
     ORDER BY scheduled_at ASC
     LIMIT ?`,
    [limit]
  );
  return rows.map(mapEmailRow);
}

export async function recoverStuckProcessingEmails(olderThanMinutes = 5): Promise<number> {
  const [result] = await getDbPool().execute<ResultSetHeader>(
    `UPDATE emails
     SET status = 'scheduled',
         error_message = 'Recovered from stale processing state after worker restart'
     WHERE status = 'processing'
       AND updated_at < DATE_SUB(NOW(3), INTERVAL ? MINUTE)`,
    [olderThanMinutes]
  );
  return result.affectedRows;
}

export async function insertDeliveryLog(params: {
  emailId: string;
  attemptNumber: number;
  status: DeliveryLogStatus;
  message: string;
}): Promise<void> {
  await getDbPool().execute(
    `INSERT INTO email_delivery_logs (email_id, attempt_number, status, message)
     VALUES (?, ?, ?, ?)`,
    [params.emailId, params.attemptNumber, params.status, params.message]
  );
}
