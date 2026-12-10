# Testing, Restart & Failure Verification Guide

## 1. Automated Tests

### Backend Unit & API Tests

```powershell
cd c:\Email\backend
npm test
```

Covers:
- Input validation (invalid recipient, missing fields, invalid date, past date)
- Valid future and immediate scheduling
- `Idempotency-Key` duplicate prevention
- Pagination, filtering, status endpoints, detail retrieval, cancellation, and retry
- Worker idempotency guards, atomic claim, exponential retry accounting, final failure marking, and outbox reconciliation

### Live Integration Test (Requires Running MySQL 8 + Redis)

```powershell
cd c:\Email\backend
$env:RUN_LIVE_INTEGRATION="true"
npm test
```

### Frontend Component & Dashboard Tests

```powershell
cd c:\Email\frontend
npm test
```

Covers:
- Form validation (invalid email, missing fields, past dates)
- Scheduling submission + success/error banners
- Email list rendering, search, status filtering, Ethereal preview links, and error states

---

## 2. Manual Restart & Failure Testing Checklist (Section 9)

Run these steps once MySQL 8 and Redis (with AOF/RDB persistence via `docker-compose.yml`) are running:

1. **Schedule a future email** (+2 minutes) via the React UI (`/schedule`) or `POST /api/emails/schedule`.
2. **Stop the backend API** (`Ctrl+C` in the API terminal) and **restart it** (`npm run dev`).
   - Verify via `GET /api/emails/scheduled` and `GET /api/health` (`queue.delayed >= 1`) that the job still exists.
3. **Stop the worker** (`Ctrl+C` in the worker terminal) before the scheduled time passes, wait until after the scheduled timestamp (so the job becomes overdue), then **restart the worker** (`npm run worker`).
   - Verify the overdue job executes immediately upon worker startup and updates MySQL status to `sent` with an Ethereal preview URL.
4. **Restart Redis with persistence enabled**:
   - Schedule an email for +2 minutes, run `docker compose restart redis`, verify `GET /api/health` shows the delayed job preserved by Redis AOF/RDB (or restored from MySQL outbox via `POST /api/emails/reconcile` / worker startup).
5. **Simulate SMTP failure**:
   - Set `SIMULATE_SMTP_FAILURE=true` in `backend/.env` and restart the worker (`npm run worker`).
   - Schedule an email with `immediate: true`.
   - Observe 3 attempts with exponential backoff (`5s`, `10s`) in worker logs and `email_delivery_logs`, followed by final MySQL status `failed`.
   - Set `SIMULATE_SMTP_FAILURE=false`, restart the worker, and click **Retry** on the Failed Emails page to verify recovery to `sent`.

> **Note:** Live restart/Docker verification depends on running MySQL 8 and Redis containers/services on the host machine. Record your observed timestamps and Ethereal preview URLs when executing this checklist in your environment.
