# Architecture & Reliability Design

## 1. System Overview

ReachInbox Email Job Scheduler separates **durable state** from **timed execution**:

- **MySQL 8** is the source of truth for every email record (`emails`), outbox event (`email_outbox`), and delivery attempt audit log (`email_delivery_logs`).
- **Redis + BullMQ** schedules and executes delayed jobs without polling (`setInterval` or cron are never used for scheduling).
- **Independent BullMQ Worker** (`src/workers/emailWorker.ts`) processes jobs at their target UTC timestamps with configurable concurrency and exponential backoff retries.
- **Nodemailer + Ethereal Email** captures test deliveries and stores preview URLs in MySQL.

```
Client (React + Vite)
   │  POST /api/emails/schedule (with Idempotency-Key)
   ▼
Express API
   ├──► MySQL Transaction:
   │       1. INSERT INTO emails (status = 'pending')
   │       2. INSERT INTO email_outbox (event_type = 'SCHEDULE_JOB', status = 'pending')
   └──► BullMQ Queue (Redis AOF + RDB):
           enqueueEmailJob(delay = max(0, scheduledAt - now))
           └─► On success: UPDATE emails SET status = 'scheduled', outbox = 'processed'
           └─► On failure: Outbox stays 'pending' for startup/manual reconciliation

BullMQ Worker (Independent Process)
   ├── Startup: run reconcilePendingJobs() -> recover stale/missing/overdue jobs
   └── On job due:
           1. Idempotency check (skip if 'sent' or 'cancelled')
           2. Atomic claim: UPDATE emails SET status='processing' WHERE id=? AND status IN ('pending','scheduled','failed')
           3. Send via Nodemailer (Ethereal Fake SMTP)
           4. Success -> UPDATE status='sent', ethereal_preview_url, sent_at
           5. Failure -> Increment retry_count, log error; rethrow for BullMQ exponential backoff
```

## 2. Consistency & Outbox Reconciliation

Because MySQL and Redis do not share a distributed two-phase commit:

1. **Write-ahead Outbox**: Every `schedule` or `retry` request writes both the `emails` row and an `email_outbox` row inside one ACID MySQL transaction before touching Redis.
2. **Startup & Manual Reconciliation** (`src/services/reconciliationService.ts`):
   - Recovers any `processing` rows stuck longer than 5 minutes (e.g., hard worker crash mid-send).
   - Replays any `email_outbox` rows still `pending` into BullMQ.
   - Scans `pending` and `scheduled` MySQL rows to verify each has a corresponding BullMQ job, restoring missing jobs (with `delay = 0` for overdue jobs).

## 3. Idempotency & Delivery Semantics

- **Scheduling Idempotency**: Clients can pass `Idempotency-Key` (header or body). Duplicate requests return `200 OK` with the existing record and never enqueue a second BullMQ job.
- **Worker Idempotency**: Deterministic `jobId` (`email-<uuid>`), status guards (`sent` / `cancelled` skip), and an atomic SQL conditional `UPDATE` protect against duplicate processing within our system.
- **External SMTP Limitation**: Exactly-once SMTP delivery across external network boundaries is physically impossible (if an SMTP server accepts a message and the TCP ACK is lost before the worker updates MySQL, a retry could send twice). This architecture guarantees **at-least-once processing with strong internal idempotency guards**.
- **Ethereal Fake SMTP**: All emails are sent to Ethereal's fake SMTP inbox for safe testing. No emails are ever delivered to real external recipients.
