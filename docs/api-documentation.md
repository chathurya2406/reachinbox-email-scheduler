# API Documentation

Interactive Swagger UI is served at **`GET /api/docs`** (and OpenAPI JSON at **`GET /api/docs.json`**) when the backend is running.

Base URL: `http://localhost:4000/api`

## Endpoints Summary

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/emails/schedule` | Schedule a new email job (future ISO 8601 timestamp or `immediate: true`) |
| `GET` | `/emails` | List emails with `page`, `limit`, `status`, `search`, `sortBy`, `sortOrder` |
| `GET` | `/emails/stats` | Aggregated MySQL counts + BullMQ `pendingJobs` count |
| `GET` | `/emails/scheduled` | List scheduled emails |
| `GET` | `/emails/sent` | List sent emails with Ethereal preview URLs |
| `GET` | `/emails/failed` | List failed emails with error messages |
| `GET` | `/emails/:id` | Retrieve single email + `deliveryLogs` attempt timeline |
| `DELETE` | `/emails/:id` | Cancel a `pending` or `scheduled` email and remove its BullMQ job |
| `POST` | `/emails/:id/retry` | Retry a `failed` email immediately |
| `POST` | `/emails/reconcile` | Trigger MySQL outbox <-> BullMQ reconciliation |
| `GET` | `/health` | Check API, MySQL, Redis, and BullMQ queue health |

## Example Requests

### Schedule an Email (`POST /api/emails/schedule`)

Headers:
- `Content-Type: application/json`
- `Idempotency-Key: <optional-unique-uuid>`

```json
{
  "recipient": "alice@example.com",
  "subject": "Welcome to ReachInbox",
  "body": "Hello Alice, this message was scheduled via BullMQ.",
  "scheduledAt": "2026-12-10T18:30:00.000Z"
}
```

Response (`201 Created`):

```json
{
  "success": true,
  "message": "Email scheduled successfully",
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "recipientEmail": "alice@example.com",
    "subject": "Welcome to ReachInbox",
    "status": "scheduled",
    "bullmqJobId": "email-550e8400-e29b-41d4-a716-446655440000",
    "scheduledAt": "2026-12-10T18:30:00.000Z"
  },
  "meta": {
    "duplicate": false,
    "queued": true,
    "deliveryNotice": "Emails are sent using Ethereal fake SMTP for testing and are not delivered to real inboxes."
  }
}
```

### Error Format

All validation and runtime errors return a consistent JSON envelope:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": {
      "scheduledAt": ["Scheduled date and time must be in the future"]
    }
  }
}
```
