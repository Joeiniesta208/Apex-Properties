# Phase 14: Production Operations, Backup, Recovery and Scheduled Maintenance

## Overview

Phase 14 implements the operational infrastructure needed to maintain Apex Properties reliably after deployment. This phase does not introduce new user-facing features. Instead, it adds:

- **Notification delivery worker scheduling** - Automated processing of pending email notifications
- **Cloudinary orphan upload cleanup** - Automated removal of unattached expired upload records
- **System operations dashboard** - Administrator UI for monitoring system health and notification delivery
- **Security events monitoring** - Admin view for recent security events
- **Database restore verification tooling** - Script to verify restored databases
- **Operational health endpoint** - Administrator health check endpoint

## Audit Findings

Before implementing Phase 14, a thorough audit of the existing project revealed:

| Area | Finding | Action |
|------|---------|--------|
| Node.js Runtime | `package.json` engines specifies `>=20.5.0`; `crypto.argon2Sync` requires Node.js >= 20.5.0 | Verified compatible with Node.js 24.x |
| Netlify Runtime | `netlify.toml` already specifies `nodejs20.x` | No change needed |
| Notification Outbox | Fully implemented with idempotency, retry logic, atomic claiming | No changes needed |
| Cloudinary Orphan Cleanup | Cleanup function exists in `cloudinary-service.mjs` but not exposed as scheduled function | Created scheduled function |
| Security Events | Collection exists with TTL index, but no admin dashboard view | Created admin endpoint and dashboard section |
| Health Endpoint | Exists and checks DB connectivity | No changes needed |
| Scheduled Functions | Not configured in `netlify.toml` | Added scheduled function configurations |
| Database Verification | No script existed for verifying restored databases | Created `scripts/verify-database.mjs` |
| Admin Dashboard | No system operations section | Added System Operations section |

## Node.js Runtime Compatibility

The administrator authentication system uses `crypto.argon2Sync()` for Argon2id password hashing, which is a Node.js built-in API available since Node.js 20.5.0.

- **package.json engines**: `>=20.5.0`
- **Netlify Functions runtime**: `nodejs20.x`
- **Current verified runtime**: Node.js v24.21.0 — `crypto.argon2Sync` confirmed available

No changes to the password hashing algorithm were needed. The implementation remains compatible with the target runtime.

## Background Job Scheduling

### A. Notification Outbox Processing

A Netlify Scheduled Function was created at `netlify/functions/admin/notifications/process-scheduled.mjs` that:

- Runs every 5 minutes (`*/5 * * * *` cron)
- Calls the existing `processNotificationWorker()` service function
- Processes a bounded batch of 10 notifications per execution
- Uses atomic claiming to prevent concurrent workers from processing the same notification
- Preserves retry limits and exponential backoff
- Is protected by `EMAIL_WORKER_SECRET` environment variable

### B. Cloudinary Orphan Cleanup

A Netlify Scheduled Function was created at `netlify/functions/admin/uploads/cleanup-scheduled.mjs` that:

- Runs daily at 2 AM UTC (`0 2 * * *` cron)
- Calls the existing `cleanupOrphanedUploads()` service function
- Only cleans assets in the `apex-properties/` Cloudinary folder
- Only cleans upload records marked as unattached (`attached: false`)
- Only cleans records past their expiration timestamp
- Protects images attached to published or pending properties
- Uses bounded batches
- Handles Cloudinary API failures gracefully
- Is idempotent

### C. Expired Operational Records

MongoDB TTL indexes already handle automatic expiration for:
- `idempotency_records.expiresAt` (24 hours)
- `rate_limit_records.expiresAt` (1 hour)
- `security_events.expiresAt` (90 days)
- `upload_records.expiresAt` (24 hours)
- `sessions.expiresAt` (7 days)

No redundant cleanup jobs were added for these collections.

## Operational Monitoring

A new **System Operations** section was added to the admin dashboard, displaying:

- **Database connectivity status**
- **Notification outbox statistics** (total, pending, failed counts)
- **Worker status** and last run timestamp
- **Security events count** (last 24 hours)

### New API Endpoints

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/admin/system-health` | GET | Admin session + Origin | System health status |
| `/api/admin/security-events` | GET | Admin session + Origin | Security events with pagination |
| `/api/admin/notifications/list` | GET | Admin session + Origin | Notification list with pagination |
| `/api/admin/notifications/:id/retry` | POST | Admin session + CSRF + Origin | Retry failed notification |

### Scheduled Functions

| Function | Schedule | Path |
|----------|----------|------|
| Notification Delivery Worker | Every 5 minutes (`*/5 * * * *`) | `netlify/functions/admin/notifications/process-scheduled.mjs` |
| Cloudinary Orphan Cleanup | Daily at 2 AM UTC (`0 2 * * *`) | `netlify/functions/admin/uploads/cleanup-scheduled.mjs` |

## Security Event Retention and Monitoring

The `security_events` collection uses:
- TTL index on `expiresAt` (90 days) — automatic cleanup
- Index on `ip + createdAt` for abuse pattern queries

IP addresses are hashed before storage (privacy protection). A new administrator endpoint `GET /api/admin/security-events` provides filtered, paginated access to recent security events without exposing sensitive information.

## Database Restore Verification Tooling

A verification script was created at `scripts/verify-database.mjs` that:

- Connects to a specified MongoDB database
- Verifies all required collections exist
- Verifies all required indexes exist (including unique and TTL indexes)
- Verifies essential document structures are valid
- Never prints credentials or complete customer records
- Never modifies data

Usage:
```
node scripts/verify-database.mjs <MONGODB_URI> [databaseName]
```

## Operational Error Handling

All scheduled functions and monitoring endpoints include:

- Try/catch error handling with safe error messages
- No credentials or sensitive data in error responses
- Bounded batch processing (10 notifications per worker run)
- Independent failure handling (one failed notification doesn't stop others)
- Structured logging with sanitized error information

## Admin Dashboard Integration

A new **System Operations** section was added to the admin dashboard with:

- **Stats cards**: Database status, notification totals (pending, delivered, failed)
- **Worker status**: Last run timestamp and status
- **Notification table**: Reference, event type, recipient, status, attempts, dates
- **Security events table**: Event type, action, IP (hashed), timestamp, details
- **Pagination**: Server-side pagination for notification and security event lists
- **Filters**: Status, event type, search
- **Retry action**: Retry failed notifications from the details modal

## Environment Variables

No new environment variables are required. All Phase 14 functionality uses existing variables:
- `MONGODB_URI` — Database connectivity
- `RESEND_API_KEY` — Email delivery
- `EMAIL_WORKER_SECRET` — Worker authorization
- `TRUSTED_ORIGINS` — Admin endpoint access

## Testing Results

**181 tests pass, 0 failed** across 17 test suites:
- 163 original tests (Phases 01-13)
- 18 new tests (Phase 11 email service)

Integration tests require `MONGODB_URI` to be configured and are skipped when not available.

Real MongoDB integration, real email delivery (Resend), and real Cloudinary integration were NOT tested — no credentials are configured in this environment.

## Remaining Manual Configuration

Before going live, the following must be completed:

- [ ] Production MongoDB database configured
- [ ] MongoDB connectivity verified
- [ ] Database indexes created via `ensurePropertyIndexes()`
- [ ] Cloudinary credentials configured
- [ ] Resend API key configured
- [ ] Sender domain authenticated
- [ ] `EMAIL_WORKER_SECRET` configured
- [ ] Netlify Scheduled Functions enabled (if available on plan)
- [ ] Trusted production origins configured
- [ ] Administrator account securely bootstrapped

## Recommended Git Commit Message

`feat: implement production operations and maintenance (Phase 14)`
