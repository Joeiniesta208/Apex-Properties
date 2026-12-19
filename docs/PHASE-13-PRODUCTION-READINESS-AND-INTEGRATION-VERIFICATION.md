# Phase 13: Production Readiness, Live Integration and Deployment Verification

## Overview

Phase 13 prepares the Apex Properties platform for production deployment by auditing, configuring, and verifying the integration between all system components: HTML/CSS/Vanilla JavaScript frontend, Netlify Serverless Functions, MongoDB database, Cloudinary image storage, Resend transactional email, administrator authentication, public property submissions, property moderation and publishing, property inspection bookings, customer enquiries, and notification outbox/delivery worker.

This phase is about production readiness, integration reliability, security, and deployment verification. No new user-facing features are implemented.

## Production Architecture

```
┌─────────────────┐      HTTPS/WSS      ┌──────────────────┐
│   Web Browser   │◄────────────────────►│   Netlify CDN    │
│  (Static Site)  │      Static Assets    │   (HTML/JS/CSS)  │
└─────────────────┘                       └──────────────────┘
                                              │
                                              │ Serverless Functions
                                              ▼
                                      ┌──────────────────┐
                                      │  Netlify         │
                                      │  Functions       │
                                      │ (Node.js 20.x)   │
                                      └──────────────────┘
                                              │
                                              │ MongoDB Driver
                                              ▼
                                      ┌──────────────────┐
                                      │   MongoDB Atlas  │
                                      │  (Database)      │
                                      └──────────────────┘
                                              │
                                              │ HTTPS API
                                              ▼
                                      ┌──────────────────┐
                                      │   Cloudinary     │
                                      │   (Images)       │
                                      └──────────────────┘
                                              │
                                              │ HTTPS API
                                              ▼
                                      ┌──────────────────┐
                                      │    Resend        │
                                      │   (Email)        │
                                      └──────────────────┘
```

## Required Node.js Runtime

The application requires **Node.js >= 20.5.0** for native `crypto.argon2id` support (Argon2id password hashing). The `package.json` `engines` field specifies `>=20.5.0`.

Netlify functions use the `nodejs20.x` runtime configured in `netlify.toml`.

Current verified runtime: **Node.js v24.21.0** — `crypto.argon2Sync` is available.

## Netlify Configuration

### netlify.toml

| Setting | Value | Purpose |
|---------|-------|---------|
| `publish` | `site` | Static site directory |
| `functions` | `netlify/functions` | Serverless functions directory |
| `functions.runtime` | `nodejs20.x` | Node.js runtime for functions |
| Build command | `npm run build` | No build step (static assets) |
| Dev command | `npm run dev` | Uses Netlify CLI |

### API Redirects

All API routes are redirected from clean URLs to Netlify function paths:

| Frontend URL | Function Path |
|-------------|---------------|
| `/api/health` | `/.netlify/functions/health` |
| `/api/admin/login` | `/.netlify/functions/admin/login` |
| `/api/admin/logout` | `/.netlify/functions/admin/logout` |
| `/api/admin/session` | `/.netlify/functions/admin/session` |
| `/api/submissions/create` | `/.netlify/functions/submissions/create` |
| `/api/uploads/sign` | `/.netlify/functions/uploads/sign` |
| `/api/admin/properties/pending` | `/.netlify/functions/admin/pending` |
| `/api/admin/properties/:id` | `/.netlify/functions/admin/properties/[id]` |
| `/api/admin/properties/:id/approve` | `/.netlify/functions/admin/properties/[id]/approve` |
| `/api/admin/properties/:id/reject` | `/.netlify/functions/admin/properties/[id]/reject` |
| `/api/admin/properties/:id/publish` | `/.netlify/functions/admin/properties/[id]/publish` |
| `/api/admin/properties/:id/unpublish` | `/.netlify/functions/admin/properties/[id]/unpublish` |
| `/api/public/properties` | `/.netlify/functions/public/properties` |
| `/api/public/properties/:id` | `/.netlify/functions/public/properties/[id]` |
| `/api/public/inspections` | `/.netlify/functions/public/inspections` |
| `/api/public/enquiries` | `/.netlify/functions/public/enquiries` |
| `/api/admin/enquiries` | `/.netlify/functions/admin/enquiries` |
| `/api/admin/enquiries/:id` | `/.netlify/functions/admin/enquiries/[id]` |
| `/api/admin/enquiries/:id/status` | `/.netlify/functions/admin/enquiries/[id]/status` |
| `/api/admin/enquiries/:id/priority` | `/.netlify/functions/admin/enquiries/[id]/priority` |
| `/api/admin/enquiries/:id/assign` | `/.netlify/functions/admin/enquiries/[id]/assign` |
| `/api/admin/enquiries/:id/notes` | `/.netlify/functions/admin/enquiries/[id]/notes` |
| `/api/admin/inspections` | `/.netlify/functions/admin/inspections` |
| `/api/admin/inspections/:id` | `/.netlify/functions/admin/inspections/[id]` |
| `/api/admin/inspections/:id/confirm` | `/.netlify/functions/admin/inspections/[id]/confirm` |
| `/api/admin/inspections/:id/reschedule` | `/.netlify/functions/admin/inspections/[id]/reschedule` |
| `/api/admin/inspections/:id/cancel` | `/.netlify/functions/admin/inspections/[id]/cancel` |
| `/api/admin/inspections/:id/complete` | `/.netlify/functions/admin/inspections/[id]/complete` |
| `/api/admin/notifications` | `/.netlify/functions/admin/notifications` |
| `/api/admin/notifications/list` | `/.netlify/functions/admin/notifications/list` |
| `/api/admin/notifications/process` | `/.netlify/functions/admin/notifications/process` |
| `/api/admin/notifications/:id/retry` | `/.netlify/functions/admin/notifications/[id]/retry` |

All frontend API requests resolve to the correct endpoints via these redirects.

## Environment Variables

### Required for Production

| Variable | Description | Source | Notes |
|----------|-------------|--------|-------|
| `MONGODB_URI` | MongoDB Atlas connection string | Required | Fails safely if missing |
| `ADMIN_BOOTSTRAP_EMAIL` | Initial administrator email | Required | Used once for provisioning |
| `ADMIN_BOOTSTRAP_PASSWORD` | Initial admin password (12+ chars) | Required | Change default before production |
| `SESSION_SECRET` | Session signing secret (32+ chars) | Required | Change default before production |
| `TRUSTED_ORIGINS` | Comma-separated allowed origins | Required | Required in production |
| `NODE_ENV` | Environment (`production`) | Required | Set to `production` |

### Required for Image Uploads

| Variable | Description | Source |
|----------|-------------|--------|
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name | Required |
| `CLOUDINARY_API_KEY` | Cloudinary API key | Required |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret | Required |
| `CLOUDINARY_UPLOAD_FOLDER` | Upload folder | Optional (default: `apex-properties`) |

### Required for Email Notifications

| Variable | Description | Source |
|----------|-------------|--------|
| `RESEND_API_KEY` | Resend API key | Required for email delivery |
| `RESEND_FROM_EMAIL` | Verified sender email | Required for email delivery |
| `RESEND_FROM_NAME` | Sender display name | Optional |
| `APP_BASE_URL` | Application base URL | Optional |
| `ADMIN_NOTIFICATION_EMAIL` | Admin notification recipient | Optional |
| `EMAIL_WORKER_SECRET` | Worker authorization secret | Required for worker endpoint |

### Rate Limiting

| Variable | Description | Default |
|----------|-------------|---------|
| `RATE_LIMIT_SALT` | Rate limit hash salt | Required (change default) |
| `RATE_LIMIT_MAX_SUBMISSIONS` | Max submissions per IP per window | 5 |
| `RATE_LIMIT_WINDOW_MS` | Rate limit window in ms | 3600000 (1 hour) |

### Session Configuration

| Variable | Description | Default |
|----------|-------------|---------|
| `SESSION_TTL_MS` | Session TTL in milliseconds | 604800000 (7 days) |

## MongoDB Setup Requirements

### Collections

| Collection | Purpose | Indexes |
|------------|---------|---------|
| `properties` | Property submissions | `submissionReference` (unique), `approvalStatus + submittedAt`, `isPublished + approvalStatus`, `sellerEmail + submittedAt`, `state + approvalStatus`, `isPublished + approvalStatus + submittedAt`, `approvalStatus + updatedAt` |
| `idempotency_records` | Idempotency key dedup | `keyHash` (unique), `expiresAt` (TTL) |
| `rate_limit_records` | Rate limiting | `identifier + windowStart` (unique), `expiresAt` (TTL) |
| `security_events` | Security audit log | `ip + createdAt`, `expiresAt` (TTL) |
| `upload_records` | Cloudinary upload tracking | `publicId` (unique), `expiresAt` (TTL), `attached + expiresAt` |
| `inspections` | Property inspection requests | `inspectionReference` (unique), `propertyId + createdAt`, `status + createdAt`, `preferredDateUtc`, `confirmedDateUtc` |
| `contact_messages` | Customer enquiries | `enquiryReference` (unique), `status + createdAt`, `priority + createdAt`, `customerEmail + createdAt`, `assignedAdminId + status`, `propertyId + createdAt` |
| `notification_outbox` | Email notification queue | `keyHash` (unique), `status + nextRetryAt`, `createdAt`, `eventType + createdAt` |
| `sessions` | Admin sessions | `expiresAt` (TTL), `tokenHash` (unique), `adminId` |
| `admins` | Administrator accounts | `email` (unique) |
| `login_attempts` | Failed login tracking | `emailHash` |

### Index Management

All indexes are created idempotently via `ensurePropertyIndexes()` in `src/database/indexes.mjs`. No collections or indexes are dropped automatically. TTL indexes automatically remove expired documents.

### Health Check

The `/api/health` endpoint performs a safe database connectivity check without exposing credentials, connection strings, or customer records. Database status is reported as `operational` or `unavailable` only.

## Cloudinary Setup Requirements

1. Create a Cloudinary account at https://cloudinary.com
2. Configure the following environment variables:
   - `CLOUDINARY_CLOUD_NAME`
   - `CLOUDINARY_API_KEY`
   - `CLOUDINARY_API_SECRET`
   - `CLOUDINARY_UPLOAD_FOLDER` (default: `apex-properties`)
3. Verify image upload works end-to-end

### Cloudinary Security Properties

- API secret never reaches the browser
- Signed upload URLs generated server-side
- Only `apex-properties/` folder prefix allowed for public IDs
- Only JPG, PNG, WEBP formats allowed
- Maximum 8 images per property, 8 MB per image
- Server-side asset verification before property creation

## Resend Setup Requirements

1. Create a Resend account at https://resend.com
2. Verify your sender domain in Resend (DNS records)
3. Configure the following environment variables:
   - `RESEND_API_KEY`
   - `RESEND_FROM_EMAIL` (must be a verified sender)
   - `RESEND_FROM_NAME` (default: "Apex Properties")
   - `APP_BASE_URL` (for email links)
   - `ADMIN_NOTIFICATION_EMAIL`
   - `EMAIL_WORKER_SECRET` (for worker endpoint authorization)
4. Email delivery is optional — business operations succeed even without email configuration

## Trusted Origin Configuration

Set `TRUSTED_ORIGINS` to a comma-separated list of allowed origins, e.g.:
```
TRUSTED_ORIGINS=https://apex-properties.example.com,https://www.apex-properties.example.com
```

In production, this MUST be configured. If not set, all origins are allowed (local development only).

## Administrator Bootstrap Procedure

1. Configure `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` environment variables
2. On first startup, the system creates the initial administrator account
3. After provisioning, these environment variables can be removed
4. Bootstrap password must be at least 12 characters

## Deployment Steps

1. Connect your repository to Netlify
2. Configure all required environment variables in Netlify (Site settings > Environment variables)
3. Deploy the repository
4. Verify the health endpoint: `https://your-site.netlify.app/api/health`
5. Bootstrap the administrator account
6. Verify all API redirects resolve correctly
7. Test public property submission workflow
8. Test admin moderation and publishing workflow
9. Test inspection booking workflow
10. Test customer enquiry workflow
11. Test notification delivery and monitoring

## Database Index Requirements

All indexes are created via `ensurePropertyIndexes()` which is idempotent (safe to run multiple times). No collections or indexes are dropped automatically.

Key indexes by collection:

**properties:**
- `submissionReference` (unique)
- `approvalStatus + submittedAt`
- `isPublished + approvalStatus`
- `sellerEmail + submittedAt`
- `state + approvalStatus`
- `isPublished + approvalStatus + submittedAt`
- `approvalStatus + updatedAt`

**idempotency_records:**
- `keyHash` (unique)
- `expiresAt` (TTL)

**rate_limit_records:**
- `identifier + windowStart` (unique)
- `expiresAt` (TTL)

**security_events:**
- `ip + createdAt`
- `expiresAt` (TTL)

**upload_records:**
- `publicId` (unique)
- `expiresAt` (TTL)
- `attached + expiresAt`

**inspections:**
- `inspectionReference` (unique)
- `propertyId + createdAt`
- `status + createdAt`
- `preferredDateUtc`
- `confirmedDateUtc`

**contact_messages:**
- `enquiryReference` (unique)
- `status + createdAt`
- `priority + createdAt`
- `customerEmail + createdAt`
- `assignedAdminId + status`
- `propertyId + createdAt`

**notification_outbox:**
- `keyHash` (unique)
- `status + nextRetryAt`
- `createdAt`
- `eventType + createdAt`

**sessions:**
- `expiresAt` (TTL)
- `tokenHash` (unique)
- `adminId`

**admins:**
- `email` (unique)

## Security Checks

- ✅ Argon2id password hashing (Node.js built-in `crypto`)
- ✅ HTTP-only, Secure, SameSite session cookies
- ✅ CSRF token validation on state-changing requests
- ✅ Trusted Origin validation on admin endpoints
- ✅ Admin identity from session only (never from request body)
- ✅ Atomic MongoDB conditional updates for status transitions
- ✅ IP address hashing for rate limiting (privacy)
- ✅ No secrets in logs or diagnostic responses
- ✅ Content Security Policy restricts external resources
- ✅ X-Content-Type-Options, X-Frame-Options, Referrer-Policy headers
- ✅ Permissions-Policy disables camera, microphone, geolocation
- ✅ Strict-Transport-Security on admin routes

## Integration Test Results

All 181 unit tests pass across 17 test suites:
- 163 original tests (Phases 01-12)
- 18 new tests (Phase 11 email service)

Integration tests require `MONGODB_URI` to be configured and are skipped when not available.

Real MongoDB integration and real email delivery (Resend) were NOT tested — no credentials are configured in this environment.

## Known Limitations

1. **Real MongoDB integration testing** requires `MONGODB_URI` to be configured
2. **Real email delivery** requires Resend API key and verified domain
3. **Netlify Scheduled Functions** may not be available on all plans — external cron may be needed for notification worker
4. **Frontend integration tests** require a browser environment (not automated in this phase)
5. **Worker endpoint** must be manually triggered or scheduled externally
6. **Recipient emails** are displayed unmasked in the admin dashboard (admin-only access)
7. **No bulk retry** — notifications must be retried individually
8. **No real Cloudinary integration testing** performed without configured credentials

## Outstanding Live Verification Tasks

Before going live, the following must be completed with actual credentials:

- [ ] Production MongoDB database configured and connectivity verified
- [ ] Database indexes created via `ensurePropertyIndexes()`
- [ ] Cloudinary credentials configured and image upload verified
- [ ] Resend API key configured and sender domain authenticated
- [ ] Test email successfully delivered
- [ ] `EMAIL_WORKER_SECRET` configured
- [ ] Notification worker scheduling configured (external cron or Netlify Scheduled Functions)
- [ ] Trusted production origins configured
- [ ] Administrator account securely bootstrapped
- [ ] All API redirects verified
- [ ] HTTPS and security headers verified
- [ ] Public submission workflow tested end-to-end
- [ ] Property moderation workflow tested end-to-end
- [ ] Publishing workflow tested end-to-end
- [ ] Inspection workflow tested end-to-end
- [ ] Customer enquiry workflow tested end-to-end
- [ ] Notification workflow tested end-to-end
- [ ] Backup and recovery strategy documented

## Recommended Git Commit Message

`chore: prepare Apex Properties for production deployment (Phase 13)`
