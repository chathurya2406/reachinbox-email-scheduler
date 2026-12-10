# ReachInbox — Full-Stack Email Job Scheduler

A production-grade, persistent **Email Job Scheduler** built with **Node.js, Express, TypeScript, MySQL 8, Redis, BullMQ, Nodemailer (Ethereal Fake SMTP), React, Vite, and Tailwind CSS**.

> **Important Delivery Notice:** Emails are dispatched using **Ethereal Email** (fake SMTP for testing). Ethereal captures messages and provides preview URLs, and **never delivers emails to real recipient inboxes**.

---

## Architecture Highlights

- **MySQL 8 Durable Record + Transactional Outbox**: Every scheduled email and outbox event (`email_outbox`) is persisted atomically inside a MySQL transaction before enqueuing to BullMQ.
- **Persistent BullMQ Delayed Jobs**: Uses BullMQ delayed jobs (zero `setInterval` or cron) backed by Redis with **AOF + RDB persistence**.
- **Independent Worker Process**: Separate BullMQ worker (`src/workers/emailWorker.ts`) with configurable concurrency, graceful shutdown (`SIGINT`/`SIGTERM`), atomic MySQL status claiming, idempotency checks, and exponential backoff retries.
- **Recovery & Reconciliation**: On startup (and via `POST /api/emails/reconcile`), pending outbox events, stale `processing` records, and missing/overdue BullMQ jobs are reconciled from MySQL.
- **Modern React Dashboard**: Overview KPIs, Schedule Email form, Scheduled / Sent / Failed / All Emails views, search, status filter, sorting, pagination, confirmation dialogs, delivery timeline modal, and Dark/Light mode.

---

## Project Structure

```text
c:\Email\
├── docker-compose.yml          # MySQL 8 + Redis 7 (AOF + RDB persistence)
├── backend/
│   ├── src/
│   │   ├── config/             # Env validation, MySQL pool, Redis client, Swagger
│   │   ├── controllers/        # Express request handlers
│   │   ├── db/                 # Idempotent schema.sql & migration runner
│   │   ├── middleware/         # Validation, rate limiting, error handling
│   │   ├── queues/             # BullMQ queue & job helpers
│   │   ├── routes/             # REST API routes
│   │   ├── services/           # Repository, Email service, Mailer, Reconciliation
│   │   ├── types/              # TypeScript interfaces
│   │   ├── utils/              # Logger, AppError classes, UTC date helpers
│   │   ├── validation/         # Zod request schemas
│   │   ├── workers/            # Independent BullMQ worker process
│   │   ├── app.ts              # Express app factory
│   │   └── server.ts           # HTTP server bootstrap + graceful shutdown
│   ├── tests/                  # Vitest API, worker, and live integration tests
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/         # Reusable Table, Modals, StatusBadge
│   │   ├── hooks/              # Theme persistence hook
│   │   ├── layouts/            # Responsive Sidebar + Header layout
│   │   ├── pages/              # Overview, Schedule, Email Lists
│   │   ├── services/           # Axios API client
│   │   ├── test/               # Vitest + React Testing Library specs
│   │   ├── types/              # Frontend TypeScript types
│   │   └── utils/              # Date formatting helpers
│   ├── .env.example
│   └── package.json
└── docs/
    ├── architecture.md
    ├── api-documentation.md
    ├── testing.md
    └── postman_collection.json
```

---

## Getting Started (Step-by-Step)

### 1. Start MySQL 8 and Redis (Docker Compose)

Make sure Docker Desktop is running, then from `c:\Email`:

```powershell
docker compose up -d
```

*(If your environment uses standalone Compose v1/v2 alias, `docker-compose up -d` also works.)*

- MySQL 8 runs on `localhost:3306` (`database: reachinbox_scheduler`, `user: reachinbox`, `password: reachinbox_password`).
- Redis 7 runs on `localhost:6379` with `--appendonly yes --appendfsync everysec --save 60 1`.

### 2. Configure & Start the Backend API (Terminal 1)

```powershell
cd c:\Email\backend
copy .env.example .env
npm install
npm run migrate
npm run dev
```

Expected output:
- `Database schema migration completed safely`
- `ReachInbox Email Scheduler API server listening` on `http://localhost:4000`
- Swagger UI available at `http://localhost:4000/api/docs`

### 3. Start the Independent BullMQ Worker (Terminal 2)

```powershell
cd c:\Email\backend
npm run worker
```

Expected output:
- `Starting ReachInbox BullMQ Email Worker`
- `MySQL <-> BullMQ reconciliation pass completed`
- If `ETHEREAL_USER` / `ETHEREAL_PASS` are blank in `.env`, the worker automatically generates an Ethereal test account and logs the Ethereal username.

### 4. Start the Frontend Dashboard (Terminal 3)

```powershell
cd c:\Email\frontend
copy .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Testing

```powershell
# Backend unit & API tests
cd c:\Email\backend
npm test

# Frontend UI tests
cd c:\Email\frontend
npm test
```

See [docs/architecture.md](docs/architecture.md), [docs/api-documentation.md](docs/api-documentation.md), and [docs/testing.md](docs/testing.md) for detailed design, API reference, and restart/failure testing procedures.

---

## Known Limitations

- **Fake SMTP Only**: Ethereal Email does not send emails to real recipients.
- **At-Least-Once External SMTP**: Exactly-once delivery over external SMTP networks is impossible if a network failure occurs after SMTP acceptance but before database acknowledgment; internal idempotency guards prevent duplicate queue executions.
- **No User Authentication**: Single-tenant dashboard per assignment specification; add JWT/OAuth before multi-user deployment.
