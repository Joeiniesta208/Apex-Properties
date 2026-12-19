# Phase 11: Transactional Email Notification System

## Overview

Phase 11 implements a secure, reliable transactional email notification system for Apex Properties. The system automatically sends relevant emails to customers and administrators when important business events occur, using a MongoDB-backed outbox pattern for reliability and an email provider abstraction for flexibility.

## Email Provider Selected

**Resend** is the preferred email provider. The system uses an abstraction layer so future providers can be added without changing business logic.

## External Setup Required

No email provider account, verified domain, or API key is assumed to exist. The following must be configured before email delivery works:

1. **Resend account**: Create an account at https://resend.com
2. **Domain verification**: Verify your sending domain in Resend
3. **API key**: Generate a Resend API key and set `RESEND_API_KEY`
4. **Sender email**: Set `RESEND_FROM_EMAIL` to a verified sender address
5. **Admin notification email**: Set `ADMIN_NOTIFICATION_EMAIL` for admin alerts
6. **Worker secret**: Set `EMAIL_WORKER_SECRET` to secure the notification worker endpoint

If email is not configured, business operations still succeed — notifications are queued as pending/skipped but do not block property submissions, inspection requests, or enquiries.

## Files Created (10)

| File | Purpose |
|------|---------|
| `src/services/email-service.mjs` | Email provider abstraction (Resend) |
| `src/services/notification-outbox.mjs` | MongoDB-backed notification outbox |
| `src/services/notification-templates.mjs` | Email templates (HTML + plain text) |
| `src/services/notification-service.mjs` | Notification coordination service |
| `netlify/functions/admin/notifications.mjs` | GET /api/admin/notifications |
| `netlify/functions/admin/notifications/process.mjs` | POST /api/admin/notifications/process (worker) |
| `tests/unit/email-service.test.mjs` | Email service unit tests (12 tests) |
| `tests/unit/notification-outbox.test.mjs` | Outbox unit tests (8 tests) |
| `tests/unit/notification-service.test.mjs` | Notification service unit tests (17 tests) |
| `docs/PHASE-11-TRANSACTIONAL-EMAIL-NOTIFICATIONS.md` | Documentation |

## Files Modified (6)

| File | Change |
|------|--------|
| `netlify.toml` | Added 2 redirects for notification endpoints |
| `src/database/indexes.mjs` | Added NOTIFICATION_OUTBOX_COLLECTION + 4 indexes |
| `.env.example` | Added email configuration variables |
| `README.md` | Added Phase 11 API docs, updated roadmap |

## New API Endpoints (2)

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/admin/notifications` | GET | Admin session + Origin | Notification delivery status diagnostics |
| `/api/admin/notifications/process` | POST | Worker secret | Process due notifications (delivery worker) |

## Notification Events Implemented (9)

| Event Type | Trigger | Recipient |
|------------|---------|-----------|
| `property_submission_ack` | Property submitted | Customer |
| `inspection_request_ack` | Inspection requested | Customer |
| `inspection_confirmed` | Inspection confirmed by admin | Customer |
| `inspection_rescheduled` | Inspection rescheduled by admin | Customer |
| `inspection_cancelled` | Inspection cancelled by admin | Customer |
| `enquiry_ack` | Enquiry submitted | Customer |
| `admin_new_property` | New property submission | Administrator |
| `admin_new_inspection` | New inspection request | Administrator |
| `admin_new_enquiry` | New customer enquiry | Administrator |

## Email Templates Created (9)

| Template | Purpose |
|----------|---------|
| `propertySubmissionAck` | Property submission acknowledgement |
| `inspectionRequestAck` | Inspection request acknowledgement |
| `inspectionConfirmed` | Inspection confirmation |
| `inspectionRescheduled` | Inspection rescheduling |
| `inspectionCancelled` | Inspection cancellation |
| `enquiryAck` | Customer enquiry acknowledgement |
| `adminNewProperty` | Admin: new property submission |
| `adminNewInspection` | Admin: new inspection request |
| `adminNewEnquiry` | Admin: new customer enquiry |

All templates include:
- Apex Properties branding
- HTML + plain-text alternatives
- Responsive mobile design
- HTML-escaped user-supplied text
- No user-submitted HTML rendering
- No arbitrary URLs from visitor input

## Outbox and Idempotency Implementation

### Data Model (`notification_outbox` collection)

Each notification record contains:

| Field | Type | Description |
|-------|------|-------------|
| `_id` | ObjectId | MongoDB document ID |
| `notificationReference` | string | Unique reference (APX-NTF-XXXXXXXX) |
| `eventType` | string | Notification event type |
| `recipientEmail` | string | Recipient email address |
| `recipientName` | string\|null | Recipient display name |
| `subject` | string | Email subject |
| `templateId` | string | Template identifier |
| `templateData` | object\|null | Sanitized template data |
| `status` | string | queued, sent, failed, retry_pending, permanently_failed |
| `attemptCount` | number | Number of delivery attempts |
| `maxAttempts` | number | Maximum delivery attempts (default: 5) |
| `nextRetryAt` | Date\|null | Next retry timestamp |
| `lastAttemptAt` | Date\|null | Last attempt timestamp |
| `lastError` | string\|null | Sanitized error message |
| `lastErrorCode` | string\|null | Error code |
| `providerMessageId` | string\|null | Provider message ID |
| `createdAt` | Date | Creation timestamp |
| `updatedAt` | Date | Last update timestamp |
| `sentAt` | Date\|null | Sent timestamp |
| `keyHash` | string | Idempotency key hash |
| `referenceId` | string\|null | Related record reference |

### Idempotency Approach

- Deterministic idempotency keys based on `eventType|recipientEmail|referenceId`
- SHA-256 hash stored as `keyHash` with unique index
- Duplicate notifications for the same business event are prevented
- Same event + same recipient + same reference = same key

### Retry Strategy

- Exponential backoff: `baseDelay * 2^(attemptCount - 1)`
- Base delay: 1 minute
- Maximum delay: 24 hours
- Maximum attempts: 5 (configurable)
- Permanent failures stop retrying
- Transient failures are retried with backoff

## Worker Scheduling Implementation

### Endpoint: `POST /api/admin/notifications/process`

- Protected by `EMAIL_WORKER_SECRET` header validation
- Claims due notifications atomically using `findOneAndUpdate`
- Processes bounded batches (default: 10, max: 50)
- Attempts delivery through the configured email provider
- Updates delivery status after each attempt

### Deployment Requirements

Netlify does not have built-in cron/scheduled functions in all plans. To run the worker automatically:

1. **Netlify Scheduled Functions** (if available on your plan): Create a scheduled function that calls the worker endpoint
2. **External cron**: Use an external service (cron-job.org, AWS EventBridge, etc.) to call the worker endpoint
3. **Manual invocation**: Call the worker endpoint manually when needed

The worker endpoint is NOT automatically scheduled. You must configure the scheduling mechanism separately.

### Security

- Worker endpoint requires `x-worker-secret` header matching `EMAIL_WORKER_SECRET`
- No unauthenticated public access to notification dispatch
- API keys remain server-side only

## Environment Variables Required

| Variable | Description | Required |
|----------|-------------|----------|
| `EMAIL_PROVIDER` | Email provider (default: "resend") | No |
| `RESEND_API_KEY` | Resend API key (server-side only) | Yes (for email delivery) |
| `RESEND_FROM_EMAIL` | Verified sender email address | Yes (for email delivery) |
| `RESEND_FROM_NAME` | Sender display name (default: "Apex Properties") | No |
| `APP_BASE_URL` | Application base URL for email links | No |
| `ADMIN_NOTIFICATION_EMAIL` | Admin notification recipient email | No |
| `EMAIL_WORKER_SECRET` | Worker authorization secret | Yes (for worker endpoint) |

## Database Changes and Indexes

### New Collection: `notification_outbox`

| Index | Name | Purpose |
|-------|------|---------|
| `{ keyHash: 1 }` (unique) | `notification_outbox_idempotency_unique` | Prevent duplicate notifications |
| `{ status: 1, nextRetryAt: 1 }` | `notification_outbox_status_retry_index` | Worker claiming due notifications |
| `{ createdAt: -1 }` | `notification_outbox_created_index` | Chronological queries |
| `{ eventType: 1, createdAt: -1 }` | `notification_outbox_event_created_index` | Event-type queries |

Index creation is idempotent (safe to run multiple times).

## Security Controls

- Email provider API key remains server-side only
- Sender address from environment configuration
- Recipient addresses validated before storage
- All email content from trusted server-side templates
- Visitors cannot supply arbitrary email headers or recipients
- HTML content escaped to prevent XSS
- User-submitted HTML never rendered
- Arbitrary URLs from visitor input not allowed
- Application URLs validated
- Header injection prevented
- No internal database identifiers or security metadata exposed
- Plain-text alternative for every HTML email
- Worker endpoint protected by secret authorization
- Notification failures never reverse successful business operations
- IP addresses hashed for rate limiting (privacy protection)

## Domain Verification Requirements

Before email delivery works with Resend:

1. Verify your domain in Resend (DNS records)
2. Add the verified sender email to `RESEND_FROM_EMAIL`
3. Ensure `RESEND_API_KEY` has appropriate permissions
4. Test email delivery in a staging environment first

## Testing Results

**181 tests pass, 0 failed** (163 original + 18 new for Phase 11)

### New Test Files

| File | Tests | Status |
|------|-------|--------|
| `tests/unit/email-service.test.mjs` | 12 | Pass |
| `tests/unit/notification-outbox.test.mjs` | 8 | Pass |
| `tests/unit/notification-service.test.mjs` | 17 | Pass |

### Test Coverage

- Email validation (valid/invalid emails)
- HTML escaping (XSS prevention)
- Safe URL validation
- Email hash for privacy
- Delivery status constants
- Idempotency key generation (consistency, uniqueness, email normalization)
- Retry calculation (exponential backoff, maximum cap)
- Notification event types
- Template rendering (all 9 templates)
- Template security (HTML escaping, no raw scripts)

### Integration Tests

Integration tests require `MONGODB_URI` to be configured and are skipped when not available. They test database-dependent functions including notification queuing, claiming, delivery status updates, and retry logic.

### Real Email Delivery

Real email delivery was NOT tested — no Resend API key or verified domain is configured in this environment. All tests use mocked provider responses.

## Deployment Instructions

1. Add environment variables to Netlify (Site settings > Environment variables):
   - `RESEND_API_KEY`
   - `RESEND_FROM_EMAIL`
   - `RESEND_FROM_NAME`
   - `APP_BASE_URL`
   - `ADMIN_NOTIFICATION_EMAIL`
   - `EMAIL_WORKER_SECRET`
2. Deploy the new Netlify functions
3. Run `ensurePropertyIndexes()` to create notification outbox indexes (idempotent)
4. Configure worker scheduling (external cron or Netlify Scheduled Functions)
5. Test email delivery with a verified sender address

## Known Limitations

1. **Real MongoDB integration testing** requires `MONGODB_URI` to be configured
2. **Real email delivery** requires Resend API key and verified domain
3. **Netlify Scheduled Functions** may not be available on all plans — external cron may be needed
4. **Worker endpoint** must be manually triggered or scheduled externally
5. **No frontend dashboard** for notification monitoring — backend API available only
6. **Duplicate delivery risk** remains if the email provider does not guarantee idempotency (Resend supports idempotency keys)

## Recommended Git Commit Message

`feat: implement transactional email notifications (Phase 11)`
