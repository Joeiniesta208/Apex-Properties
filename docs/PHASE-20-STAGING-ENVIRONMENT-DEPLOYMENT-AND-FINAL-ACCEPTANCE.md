# Phase 20: Staging Environment Deployment, End-to-End Testing and Final Acceptance

## Completion Status

**Phase 20 is NOT complete as a live staging deployment.** No staging environment was deployed
and no live integration tests were executed, because no staging infrastructure access or
credentials were available in this environment.

All safe local preparation and verification is complete. All 8 infrastructure components
required for staging deployment are **BLOCKED** due to unavailable infrastructure access
and credentials.

Per the Phase 20 requirements, no results are fabricated. No deployment URL exists. No
live integration verification is claimed.

---

## 1. Phase Objective

Prepare and, where necessary infrastructure and access are genuinely available, deploy a
separate staging environment for Apex Properties. Validate the complete application in a
real hosted environment before any production deployment.

Verify:
- Netlify runtime compatibility
- Serverless function deployment
- MongoDB connectivity and database operations
- Administrator authentication and session handling
- Public property submission
- Admin property approval, rejection and publishing
- Public property listing and filtering
- Cloudinary image upload
- Inspection booking
- Customer enquiries and contact management
- Resend email notifications and outbox processing
- Scheduled maintenance functions
- Security controls
- Responsive frontend behaviour
- End-to-end browser workflows

---

## 2. Infrastructure Audit

### Node.js Runtime Dependency Confirmed

The application depends on native Node.js `crypto.argon2Sync` for Argon2id password hashing
in `src/security/password.mjs` (used in both `hashPassword` and `verifyPassword`).

Per official Node.js documentation, `crypto.argon2Sync` was **Added in: v24.7.0**.

- Local runtime: Node.js v24.21.0 — `crypto.argon2Sync` confirmed available
- `package.json` engines: `>=24.7.0` — VERIFIED locally
- `package-lock.json` engines: `>=24.7.0` — matches package.json
- `netlify.toml` runtime: `nodejs24.x` — CONFIGURED

### Netlify Runtime Support — CANNOT BE VERIFIED

Netlify's support for the `nodejs24.x` runtime **cannot be verified from this environment**
(no Netlify access, documentation fetches blocked). Node.js 24 is a recent release
(October 2025).

**If Netlify does not yet support `nodejs24.x`, staging deployment is blocked** until that
runtime is available. Do not downgrade to `nodejs20.x` (does not provide
`crypto.argon2Sync`). Do not weaken Argon2id password hashing.

---

## 3. Infrastructure Readiness Table

| Component | Required configuration | Status | Notes |
|---|---|---|---|
| Netlify staging site | Separate staging site connected to repository | **BLOCKED** | No Netlify account/repository access available |
| Node.js runtime | `nodejs24.x` compatible with native `crypto.argon2Sync` | **BLOCKED** | Local verified (v24.21.0); Netlify support not confirmed |
| MongoDB | Separate staging database `apex_staging` | **BLOCKED** | No `MONGODB_URI` provided |
| Cloudinary | Staging account/folder `apex-staging` | **BLOCKED** | No Cloudinary credentials provided |
| Resend | Staging sender and API access | **BLOCKED** | No Resend API key provided |
| Environment variables | All required values from `.env.example` | **BLOCKED** | No staging credentials available |
| Playwright | Staging URL (`BASE_URL`) and test credentials (`ADMIN_EMAIL`, `ADMIN_PASSWORD`) | **BLOCKED** | No staging URL or admin credentials available |
| Scheduled functions | Deployment and execution verified via Netlify logs | **BLOCKED** | No Netlify deployment available |

**No component is VERIFIED at the live staging level.** All are BLOCKED due to missing
infrastructure access or credentials.

---

## 4. Staging Environment Configuration

### Required Environment Variables (from actual source code and `.env.example`)

| Variable | Staging Value Example | Required | Source |
|---|---|---|---|
| `MONGODB_URI` | `mongodb+srv://<staging-user>:<staging-pass>@<staging-cluster>.mongodb.net/apex_staging?retryWrites=true&w=majority` | Yes | `src/database/connection.mjs` |
| `MONGODB_DB_NAME` | `apex_staging` | No (default `apex_properties`) | `src/database/connection.mjs` |
| `CLOUDINARY_CLOUD_NAME` | Staging Cloudinary cloud name | Yes | `src/services/cloudinary-service.mjs` |
| `CLOUDINARY_API_KEY` | Staging Cloudinary API key | Yes | `src/services/cloudinary-service.mjs` |
| `CLOUDINARY_API_SECRET` | Staging Cloudinary API secret | Yes | `src/services/cloudinary-service.mjs` |
| `CLOUDINARY_UPLOAD_FOLDER` | `apex-staging` | No (default `apex-properties`) | `src/services/cloudinary-service.mjs` |
| `ADMIN_BOOTSTRAP_EMAIL` | `<staging-admin@example.com>` | Yes | `.env.example` |
| `ADMIN_BOOTSTRAP_PASSWORD` | `<strong-random-password-12-plus-characters>` | Yes | `.env.example` |
| `SESSION_SECRET` | `<strong-random-session-secret-32-plus-characters>` | Yes | `src/security/session.mjs` |
| `SESSION_TTL_MS` | `604800000` | No (default 7 days) | `src/security/session.mjs` |
| `TRUSTED_ORIGINS` | Staging origin(s) only | Yes | `src/security/middleware.mjs` |
| `RATE_LIMIT_SALT` | `<strong-random-salt-32-plus-characters>` | Yes | `src/services/submission-service.mjs` |
| `RATE_LIMIT_MAX_SUBMISSIONS` | `5` | No | `src/services/submission-service.mjs` |
| `RATE_LIMIT_WINDOW_MS` | `3600000` | No | `src/services/submission-service.mjs` |
| `EMAIL_PROVIDER` | `resend` | No | `src/services/email-service.mjs` |
| `RESEND_API_KEY` | Staging Resend API key | No* | `src/services/email-service.mjs` |
| `RESEND_FROM_EMAIL` | Staging verified sender email | No* | `src/services/email-service.mjs` |
| `RESEND_FROM_NAME` | `Apex Properties Staging` | No | `src/services/email-service.mjs` |
| `APP_BASE_URL` | Staging base URL | No* | `src/services/email-service.mjs` |
| `ADMIN_NOTIFICATION_EMAIL` | Staging admin notification email | No* | `src/services/notification-service.mjs` |
| `EMAIL_WORKER_SECRET` | `<strong-random-worker-secret-32-plus-characters>` | No* | `src/services/notification-service.mjs` |
| `NODE_ENV` | `staging` | Yes | `.env.example` |

\* Email features work without these (notifications are queued), but emails will not be delivered.

### Recommended Staging Resources

| Resource | Recommended Value | Purpose |
|---|---|---|
| Netlify site | `apex-properties-staging` | Separate from production |
| Netlify origin | `https://apex-properties-staging.netlify.app` | Distinct from production origin |
| MongoDB database | `apex_staging` | Isolated from production database |
| Cloudinary folder | `apex-staging` | Isolated from production assets |
| Resend sender | Verified staging sender domain | Separate from production sender |
| Administrator account | Staging bootstrap email/password | Separate from production admin |

### Security Requirements

- **Never** use production MongoDB, Cloudinary, or Resend for staging
- **Never** share production environment variables with the staging site
- **Never** commit `.env` or any real credentials to the repository
- **Never** print secret values in terminal output, documentation, reports, screenshots or test logs
- **Never** send test emails to real customers — use staging-only recipient addresses
- **Never** place real credentials in `.env.example` — it contains placeholders only

---

## 5. Staging Deployment Steps (When Infrastructure Becomes Available)

1. Confirm Netlify supports the `nodejs24.x` runtime
2. Create a separate Netlify staging site (`apex-properties-staging`)
3. Connect the repository and branch to the staging site
4. Configure all staging environment variables in Netlify (staging values only)
5. Deploy the repository to the staging site
6. Record the staging URL
7. Verify `GET /api/health` returns database operational
8. Bootstrap the staging administrator account
9. Run `npm run test:e2e` with `BASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`
10. Run `node scripts/verify-database.mjs <STAGING_URI> apex_staging`

---

## 6. Local Verification Results (Tasks 8 — Regression and Quality Checks)

All commands were executed locally against the current codebase:

| Command | Result | Classification |
|---|---|---|
| `npm run lint` | Pass | VERIFIED (locally) |
| `npm test` | **235 passed, 0 failed, 2 skipped** | VERIFIED (locally) |
| `npm run build` | Pass | VERIFIED (locally) |
| `npm audit` | **0 vulnerabilities** | VERIFIED (locally) |

### Test Breakdown

| Category | Count | Status |
|----------|-------|--------|
| Unit tests | 171 | Pass |
| Security tests | 48 | Pass |
| RATE_LIMIT_SALT validation tests | 13 | Pass |
| Database index initialization tests | 3 | Pass |
| Real MongoDB integration tests | 0 passed, 0 failed, **2 skipped** | Skipped: `MONGODB_URI` not configured |
| Real Cloudinary integration tests | 0 | Not executed (no credentials) |
| Real Resend integration tests | 0 | Not executed (no credentials) |
| Scheduled function execution tests | 0 | Not executed (not deployed) |
| Playwright E2E browser tests | 0 | Not executed (no staging URL) |
| Responsive frontend tests | 0 | Not executed (no staging URL) |

Skipped tests are **not** counted as passed. They are skipped because no `MONGODB_URI` is available.

### Dependency Versions

| Package | Version | Vulnerability Status |
|---------|---------|---------------------|
| mongodb | 7.10.1 | No vulnerabilities |
| cloudinary | 2.12.0 | No vulnerabilities |
| playwright | ^1.66.1 | devDependency only |

---

## 7. Staging-Specific Test Results (NOT RUN)

The following tests require a live staging environment and **could not be executed**:

| Test Category | Classification | Reason |
|---------------|---------------|--------|
| MongoDB connectivity | BLOCKED | No `MONGODB_URI` |
| Cloudinary upload integration | BLOCKED | No Cloudinary credentials |
| Resend email integration | BLOCKED | No Resend API key |
| Administrator authentication (live) | BLOCKED | No staging URL + admin credentials |
| Property submission (live) | BLOCKED | No staging URL |
| Admin moderation (live) | BLOCKED | No staging URL |
| Property publishing (live) | BLOCKED | No staging URL |
| Inspection booking (live) | BLOCKED | No staging URL |
| Customer enquiries (live) | BLOCKED | No staging URL |
| Notification outbox processing (live) | BLOCKED | No staging URL |
| Scheduled function execution | BLOCKED | Not deployed |
| Playwright E2E tests | BLOCKED | No `BASE_URL` / admin credentials |
| Responsive frontend tests | BLOCKED | No staging URL |
| Security acceptance testing (live) | BLOCKED | No staging URL |

---

## 8. Known Defects

No new defects were discovered during Phase 20. All defects from previous phases have been
remediated:

| Phase | Defect | Status |
|-------|--------|--------|
| Phase 16 | `.js` import extension mismatch in 4 admin functions + `src/services/admin-auth.mjs` | FIXED |
| Phase 16 | Hardcoded `"apex-properties/"` folder in `uploads/sign.mjs` | FIXED |
| Phase 16 | `db` used before definition in `uploads/sign.mjs` | FIXED |
| Phase 16 | `list.js` undefined `image.height` variable | FIXED |
| Phase 18 | MongoDB 6.22.0 CRITICAL vulnerability | FIXED → 7.10.1 |
| Phase 18 | Cloudinary 1.41.0 HIGH vulnerability | FIXED → 2.12.0 |
| Phase 19 | Insecure `RATE_LIMIT_SALT` default | FIXED — now fails securely |
| Phase 19 | Missing `login_attempts` indexes | FIXED — added to `indexes.mjs` |
| Phase 19 | `ensureSessionIndexes()` not called | FIXED — added shared `ensureAllIndexes()` in `connection.mjs` |

---

## 9. Outstanding Blockers

| Blocker | Classification | Required Action |
|---------|---------------|-----------------|
| Netlify `nodejs24.x` runtime support | BLOCKED | Confirm Netlify supports `nodejs24.x`; if not, deployment is blocked |
| Netlify staging site access | BLOCKED | Create separate Netlify staging site connected to repository |
| MongoDB staging cluster | BLOCKED | Provision `apex_staging` database; provide `MONGODB_URI` |
| Cloudinary staging account | BLOCKED | Provision staging Cloudinary account/folder `apex-staging` |
| Resend staging account | BLOCKED | Provision staging Resend account with verified sender domain |
| Staging environment variables | BLOCKED | Set all variables from `.env.example` in Netlify (staging values) |
| Staging administrator account | BLOCKED | Bootstrap via `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` |
| Scheduled functions support | BLOCKED | Confirm Netlify plan supports scheduled functions |
| Playwright E2E credentials | BLOCKED | Provide `BASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` |

---

## 10. Required Actions Before Production Deployment

1. Confirm Netlify `nodejs24.x` runtime support
2. Provision all staging infrastructure (MongoDB, Cloudinary, Resend)
3. Create Netlify staging site and configure all environment variables
4. Deploy to staging and verify `GET /api/health`
5. Bootstrap staging administrator account
6. Run Playwright E2E tests against staging at all 5 viewports
7. Run database verification: `node scripts/verify-database.mjs <STAGING_URI> apex_staging`
8. Verify scheduled function execution via Netlify logs
9. Complete live security acceptance testing
10. Only then consider production deployment (separate from staging)

---

## 11. Final Release-Readiness Decision

### Status: NOT READY — INFRASTRUCTURE BLOCKED

Reason: Required staging infrastructure, credentials, and deployment access are unavailable.

None of the conditions for "READY FOR PRODUCTION REVIEW" can be met:
- [ ] Staging deployment successful — **NOT MET** (no staging access)
- [ ] Runtime compatibility verified — **PARTIAL** (local only; Netlify unconfirmed)
- [ ] Critical integrations tested — **NOT MET** (no credentials)
- [ ] E2E workflows pass — **NOT MET** (no staging URL)
- [ ] Security acceptance passes — **NOT MET** (no staging URL)
- [ ] No unresolved critical/high vulnerabilities — **MET** (npm audit: 0 vulnerabilities)

All safe local preparation is complete. The codebase is syntactically valid, all local
tests pass (235 passed, 0 failed), npm audit reports 0 vulnerabilities, and all
previously identified defects have been remediated. However, **no live staging
verification is possible** without infrastructure access.

---

## 12. Files Created

| File | Purpose |
|------|---------|
| `docs/PHASE-20-STAGING-ENVIRONMENT-DEPLOYMENT-AND-FINAL-ACCEPTANCE.md` | Phase 20 documentation (this file) |

---

## 13. Files Modified

No files were modified during Phase 20. All remediation was completed in Phase 19.

---

## 14. Recommended Git Commit Message

`test: complete Phase 20 staging acceptance and release readiness`

> Note: no commit was created. Live staging verification requires infrastructure
> access that is unavailable in this environment.

---

## Classification Summary

| Item | Classification |
|------|---------------|
| Code syntax (all files) | VERIFIED (locally) |
| Unit tests (235 total) | VERIFIED (locally) |
| Lint | VERIFIED (locally) |
| Build | VERIFIED (locally) |
| npm audit (0 vulnerabilities) | VERIFIED (locally) |
| Node.js `crypto.argon2Sync` availability | VERIFIED (locally, v24.21.0) |
| Netlify `nodejs24.x` runtime support | BLOCKED |
| Staging deployment | BLOCKED |
| MongoDB staging integration | BLOCKED |
| Cloudinary staging integration | BLOCKED |
| Resend staging integration | BLOCKED |
| Scheduled function execution | BLOCKED |
| Playwright E2E tests | BLOCKED |
| Responsive frontend testing | BLOCKED |
| Live security acceptance testing | BLOCKED |

**No live infrastructure was accessed. No production data was used. No results were fabricated.**

Phase 20 is complete as far as local verification allows. Waiting for infrastructure
access to proceed with live staging deployment and testing.
