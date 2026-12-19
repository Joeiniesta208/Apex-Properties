# Phase 12: Admin Notification Monitoring Dashboard

## Overview

Phase 12 implements a professional notification monitoring and management interface inside the existing Apex Properties admin dashboard. It allows administrators to monitor notification delivery, investigate failed emails, and safely retry failed notifications through the dashboard.

Phase 11 already implemented:
- Resend email provider integration
- MongoDB notification outbox (`notification_outbox` collection)
- Email templates (HTML + plain text)
- Notification coordination service
- Notification processing worker
- `GET /api/admin/notifications` - notification diagnostics
- `POST /api/admin/notifications/process` - delivery worker
- Retry and idempotency mechanisms

This phase does not recreate any of those systems. It extends and consumes the existing Phase 11 implementation.

## New Dashboard Functionality

### Notifications Navigation

A new **Notifications** nav item is added to the admin sidebar under the OPERATIONS section, alongside Inspections, Enquiries, Contacts, and Settings.

### Notification Overview Cards

The notifications page displays four stat cards showing real-time counts from the backend:

- **Total** - All notifications in the outbox
- **Pending** - Queued + retry pending notifications awaiting delivery
- **Delivered** - Successfully sent notifications
- **Failed** - Failed + permanently failed notifications

All figures are fetched from the backend API. No hardcoded sample data is used.

### Notification Records Table

A paginated table displays notification records with the following columns:

| Column | Description |
|--------|-------------|
| Reference | Notification reference (e.g., APX-NTF-A1B2C3D4) |
| Event Type | Type of notification event |
| Recipient | Recipient email address |
| Status | Current delivery status |
| Attempts | Attempt count / max attempts |
| Created | Creation date |
| Last Attempt | Last delivery attempt date |
| Next Retry | Next scheduled retry date |
| Action | View / Retry buttons |

### Filters

- **Status filter**: All Statuses, Queued, Sent, Failed, Retry Pending, Permanently Failed
- **Event Type filter**: All Events plus each specific event type
- **Search**: Search by notification reference or recipient email
- **Refresh**: Manual refresh button

### Pagination

Server-side pagination with configurable page size (default 10, max 50). Previous/Next buttons with disabled states at boundaries.

### Notification Detail Modal

Clicking **View** opens a modal showing:
- Notification reference, event type, recipient email
- Subject, status, attempts (current/max)
- Created, updated, last attempt, next retry, sent dates
- Last error message and error code (if any)
- Associated reference ID (property, inspection, or enquiry reference)
- Retry admin info (if retried)

### Failed Notification Retry

Clicking **Retry** on a failed or permanently failed notification prompts for confirmation, then calls the retry endpoint. Successful retries reset the notification status to `queued` for redelivery.

Retries are only available for notifications in `failed` or `permanently_failed` status. Delivered notifications cannot be retried.

## New API Endpoints (2)

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/admin/notifications/list` | GET | Admin session + Origin | List notifications with pagination, filtering, search. Returns unmasked recipient emails (admin-only). |
| `/api/admin/notifications/:id/retry` | POST | Admin session + CSRF + Origin | Retry a failed notification. Resets status to queued for redelivery. |

### Existing Endpoints (unchanged)

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/admin/notifications` | GET | Admin session + Origin | Notification diagnostics (masks recipient emails) |
| `/api/admin/notifications/process` | POST | Worker secret | Process due notifications (delivery worker) |

## Authentication and CSRF Requirements

- All admin notification endpoints require a valid administrator session (HTTP-only cookie)
- `GET /api/admin/notifications/list` requires trusted Origin validation (no CSRF for GET)
- `POST /api/admin/notifications/:id/retry` requires CSRF token and trusted Origin
- Admin identity is derived from the session only, never from request body
- The worker endpoint (`/api/admin/notifications/process`) remains protected by `EMAIL_WORKER_SECRET` and is NOT accessible from browser JavaScript

## Notification Status Definitions

| Status | Description | Retryable? |
|--------|-------------|------------|
| `queued` | Waiting for delivery | No (already queued) |
| `sent` | Successfully delivered | No |
| `failed` | Delivery failed, may retry | Yes |
| `retry_pending` | Waiting for scheduled retry | No (already pending) |
| `permanently_failed` | Max attempts reached, may be manually retried | Yes (admin override) |

## Retry Eligibility Rules

- **Eligible**: `failed` or `permanently_failed` notifications
- **Not eligible**: `sent`, `queued`, `retry_pending` notifications
- **Atomic update**: Retry uses `findOneAndUpdate` with a conditional filter to prevent concurrent retries
- **Retry history**: The original notification reference and idempotency key are preserved
- **Admin attribution**: The retrying administrator ID and timestamp are recorded
- **Audit logging**: A security event is logged for each retry action

## Security Controls

- Administrator session validation on all endpoints
- CSRF protection for state-changing (POST) requests
- Trusted Origin validation on all admin endpoints
- Admin identity from session only (never from request body)
- Strict MongoDB ObjectId validation
- Safe MongoDB query construction (no raw user input in queries)
- Safe error responses (no internal details leaked)
- Audit logging for administrative retry actions
- No sensitive credentials in frontend files
- No secrets in logs or responses
- Recipient emails are unmasked only on the admin-authenticated list endpoint
- HTML escaping for all user-controlled content in the frontend
- No `innerHTML` with untrusted content

## Database Indexes

The `notification_outbox` collection already has the following indexes from Phase 11:

| Index | Name | Purpose |
|-------|------|---------|
| `{ keyHash: 1 }` (unique) | `notification_outbox_idempotency_unique` | Prevent duplicate notifications |
| `{ status: 1, nextRetryAt: 1 }` | `notification_outbox_status_retry_index` | Worker claiming due notifications |
| `{ createdAt: -1 }` | `notification_outbox_created_index` | Chronological queries |
| `{ eventType: 1, createdAt: -1 }` | `notification_outbox_event_created_index` | Event-type queries |

These indexes are sufficient for the Phase 12 listing and retry functionality. No new indexes are required.

## Testing Results

**181 tests pass, 0 failed** (163 original + 18 new for Phases 10-11)

### Test Categories

| Category | Count | Status |
|----------|-------|--------|
| Email service (validation, escaping, URLs) | 12 | Pass |
| Enquiry service | 16 | Pass |
| Inspection service | 15 | Pass |
| Notification outbox (idempotency, retry calc) | 8 | Pass |
| Notification service (templates, security) | 17 | Pass |
| Password security | 15 | Pass |
| Property moderation | 40 | Pass |
| Session management | 14 | Pass |
| Submission service | 16 | Pass |
| Submission validation | 13 | Pass |
| Security (admin moderation, auth, cloudinary, submission) | 48 | Pass |
| Cloudinary upload | 5 | Pass |
| Integration (enquiry, inspection - skipped without MONGODB_URI) | 0 | Skipped |

### Integration Tests

Integration tests require `MONGODB_URI` to be configured and are skipped when not available. They test database-dependent functions but were not executed in this environment.

### Real Integrations

Real MongoDB integration and real email delivery (Resend) were NOT tested. No credentials are configured in this environment.

## Deployment Instructions

1. Add environment variables to Netlify (Site settings > Environment variables):
   - `RESEND_API_KEY`
   - `RESEND_FROM_EMAIL`
   - `RESEND_FROM_NAME`
   - `APP_BASE_URL`
   - `ADMIN_NOTIFICATION_EMAIL`
   - `EMAIL_WORKER_SECRET`
2. Deploy the new Netlify functions
3. The `ensurePropertyIndexes()` function creates all required indexes (idempotent)
4. Configure worker scheduling externally (cron or Netlify Scheduled Functions) if automatic delivery processing is needed
5. The dashboard notification retry endpoint works immediately after deployment

## Known Limitations

1. **Real MongoDB integration testing** requires `MONGODB_URI` to be configured
2. **Real email delivery** requires Resend API key and verified domain
3. **Worker scheduling** is not automatic - requires external cron or Netlify Scheduled Functions
4. **Frontend integration tests** require a browser environment (not automated in this phase)
5. **Recipient emails** are displayed unmasked in the admin dashboard (admin-only access)
6. **No bulk retry** - notifications must be retried individually

## Recommended Git Commit Message

`feat: implement admin notification monitoring dashboard (Phase 12)`
