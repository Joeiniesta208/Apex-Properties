# Phase 17: Live Staging Deployment and End-to-End Acceptance Testing

## 1. Completion Status

**Phase 17 is NOT complete as a live deployment.** No staging environment was
deployed and no live integration tests were executed, because the required
infrastructure credentials and Netlify repository access were not available in
this environment.

All work completed in this phase is **preparatory and corrective**:

- Completed a full project audit (Task 1).
- Verified and corrected the Node.js runtime compatibility (Task 2).
- Documented the isolated staging environment requirements (Task 3).
- Identified and fixed a critical import extension defect that would break
  administrator authentication in a deployed environment (Task 11).
- Ran the full local validation suite: lint, test, build all pass (Task 12).

No live deployment URL exists. No MongoDB, Cloudinary, Resend, or scheduled
function integration was verified. No Playwright E2E tests were executed
against a live staging URL.

Per the Phase 17 STOP CONDITION: staging credentials, Netlify access, runtime
support, and external services are unavailable. All safe preparation is
complete. Exact blockers and manual instructions are documented below.

---

## 2. Task 1: Project Audit

The complete project was inspected:

| Area | File(s) | Finding |
|------|---------|---------|
| Project structure | root, site/, netlify/, src/, tests/, docs/, scripts/, archive/ | Standard Apex Properties layout preserved |
| package.json / package-lock.json | package.json, package-lock.json | engines corrected to >=24.7.0; playwright devDependency present |
| netlify.toml | netlify.toml | Build config, redirects, headers, scheduled functions present; runtime corrected to nodejs24.x |
| .env.example / .gitignore | .env.example, .gitignore | All env vars documented; .env ignored; .env.example whitelisted |
| Netlify functions | netlify/functions/ (41 function files) | All API redirect targets exist; 4 files had `.js` import mismatches (fixed) |
| MongoDB connection | src/database/connection.mjs | Reusable client, warm instance reuse, no credential logging |
| Index initialization | src/database/indexes.mjs | Idempotent index creation for all collections (unique + TTL) |
| Admin auth / password | src/services/admin-auth.mjs, src/security/password.mjs | Argon2id hashing; import extensions fixed (.js → .mjs) |
| Cloudinary service | src/services/cloudinary-service.mjs | Signed upload params, server-side verification, upload tracking, orphan cleanup; 8 images / 8 MB / jpg-jpeg-png-webp limits |
| Resend / outbox | src/services/email-service.mjs, src/services/notification-outbox.mjs, src/services/notification-service.mjs | Resend provider, outbox pattern, idempotency, retry, 9 notification event types |
| Scheduled functions | netlify/functions/admin/notifications/process-scheduled.mjs, netlify/functions/admin/uploads/cleanup-scheduled.mjs | Configured in netlify.toml (every 5 min, daily 2 AM UTC) |
| Playwright | playwright.config.mjs, tests/e2e/acceptance.test.mjs | Config created; test file fixed (syntax, assert, credentials) |

No functionality was rebuilt. All existing modules preserved.

---

## 3. Task 2: Netlify Runtime Compatibility (VERIFIED locally, BLOCKED on Netlify side)

### Finding

`src/security/password.mjs` uses `crypto.argon2Sync("argon2id", ...)` for both
`hashPassword` and `verifyPassword`.

Per the official Node.js v26.15.1 documentation
(`nodejs.org/api/crypto.html`):

- `crypto.argon2(algorithm, parameters, callback)` — **Added in: v24.7.0**
- `crypto.argon2Sync(algorithm, parameters)` — **Added in: v24.7.0**

**Both Argon2 APIs require Node.js >= 24.7.0.** Node.js v20.x does **not**
provide `crypto.argon2Sync`.

### Corrections made

| File | Change |
|------|--------|
| `package.json` | `engines.node`: `>=20.5.0` → `>=24.7.0` |
| `package-lock.json` | `engines.node`: `>=20.5.0` → `>=24.7.0` |
| `netlify.toml` | `[functions]` + `[functions.aws_lambda]` runtime: `nodejs20.x` → `nodejs24.x` |
| `README.md` | Technology Stack, Node.js Runtime section, password note updated |
| `docs/PHASE-16-*.md` | Runtime compatibility section corrected |

### Local verification

- Local runtime: **Node.js v24.21.0**
- `crypto.argon2Sync` available: **true**
- Password hash/verify unit tests: **15 passed, 0 failed**

### Netlify side — BLOCKED

Netlify's support for the `nodejs24.x` runtime could **not** be verified from
this environment (no Netlify access, documentation fetches blocked). Node.js 24
is a recent release (October 2025).

**If Netlify does not yet support `nodejs24.x`, staging deployment is blocked**
until that runtime is available, because password hashing/verification will
throw `TypeError: crypto.argon2Sync is not a function` on any older runtime.

**Do not** downgrade `netlify.toml` back to `nodejs20.x` to force a deployment
— the application will not work for authentication.

**Do not** replace Argon2id with a weaker password-hashing mechanism.

---

## 4. Task 3: Isolated Staging Environment Preparation

Staging resources required (none created — no credentials available):

| Resource | Staging value | Production value | Separate? |
|----------|---------------|------------------|-----------|
| Netlify site | Separate staging site | Production site | Yes |
| Netlify origin | Staging URL (e.g. `*.netlify.app`) | Production URL | Yes |
| MongoDB database | `apex_staging` | `apex_properties` | Yes |
| Cloudinary folder | `apex-staging` | `apex-properties` | Yes |
| Cloudinary account | Staging | Production | Yes |
| Resend account | Staging | Production | Yes |
| Resend sender domain | Staging verified domain | Production verified domain | Yes |
| Admin account | Staging bootstrap | Production bootstrap | Yes |
| Environment variables | Staging values only | Production values | Yes |

**Do not** use production MongoDB, Cloudinary, or Resend for staging.
**Do not** share production environment variables with the staging site.

### Every required environment variable (from `.env.example`)

| Variable | Staging value | Required |
|----------|---------------|----------|
| `MONGODB_URI` | `mongodb+srv://<staging-user>:<staging-pass>@<staging-cluster>.mongodb.net/apex_staging?retryWrites=true&w=majority` | Yes |
| `MONGODB_DB_NAME` | `apex_staging` | No |
| `CLOUDINARY_CLOUD_NAME` | Staging cloud name | Yes |
| `CLOUDINARY_API_KEY` | Staging API key | Yes |
| `CLOUDINARY_API_SECRET` | Staging API secret | Yes |
| `CLOUDINARY_UPLOAD_FOLDER` | `apex-staging` | No |
| `ADMIN_BOOTSTRAP_EMAIL` | Staging admin email | Yes |
| `ADMIN_BOOTSTRAP_PASSWORD` | Staging admin password (12+ chars) | Yes |
| `SESSION_SECRET` | Strong random string (32+ chars) | Yes |
| `RATE_LIMIT_SALT` | Strong random string | Yes |
| `RATE_LIMIT_MAX_SUBMISSIONS` | `5` | No |
| `RATE_LIMIT_WINDOW_MS` | `3600000` | No |
| `TRUSTED_ORIGINS` | Staging origin(s) only | Yes |
| `SESSION_TTL_MS` | `604800000` | No |
| `RESEND_API_KEY` | Staging Resend API key | No* |
| `RESEND_FROM_EMAIL` | Staging verified sender email | No* |
| `RESEND_FROM_NAME` | `Apex Properties Staging` | No |
| `APP_BASE_URL` | Staging base URL | No* |
| `ADMIN_NOTIFICATION_EMAIL` | Staging admin email | No* |
| `EMAIL_WORKER_SECRET` | Strong random string | No* |
| `NODE_ENV` | `staging` | Yes |

\* Email features work without these (notifications are queued), but emails will not be delivered.

No credentials were invented, stored, or requested.

---

## 5. Task 4: MongoDB Staging Configuration

**NOT verified — no `MONGODB_URI` provided.**

Cannot confirm until a staging MongoDB cluster (`apex_staging`) is available:
- Database connectivity
- Correct database selection
- Connection reuse
- Collection initialization
- Required indexes (unique + TTL via `src/database/indexes.mjs`)
- Property submission / moderation / publishing
- Inspection bookings
- Customer enquiries
- Notification outbox operations
- Administrator sessions
- Security event recording

### How to verify (manual, when credentials available)

```bash
node scripts/verify-database.mjs <STAGING_MONGODB_URI> apex_staging
```

The script checks required collections, indexes (unique + TTL), document
structures, and connectivity. **Never** run against production. Use an isolated
`apex_staging` database only.

---

## 6. Task 5: Cloudinary Staging Configuration

**NOT verified — no Cloudinary credentials provided.**

Cannot confirm until a staging Cloudinary account/folder (`apex-staging`) is
configured:
- Browser requests signed upload parameters
- Backend generates signature (server-side only)
- Browser uploads directly to Cloudinary
- Backend verifies uploaded asset (`verifyCloudinaryAsset`)
- Verified image metadata stored in MongoDB
- Property submission includes verified image references
- Invalid files rejected
- Upload limits enforced: max 8 images per property, max 8 MB per image,
  formats jpg/jpeg/png/webp
- Failed uploads produce appropriate errors
- Orphaned upload cleanup works safely (`cleanupOrphanedUploads`)
- Cloudinary API secret never reaches frontend JavaScript (verified by code
  review: all credentials server-side in `cloudinary-service.mjs`)

Use staging assets only. Do not delete production Cloudinary assets.

---

## 7. Task 6: Resend Staging Configuration

**NOT verified — no Resend API key provided.**

Cannot confirm until a staging Resend account and verified sender domain exist:
- Resend API connectivity
- Sender identity
- HTML email rendering
- Plain-text alternatives
- Notification outbox persistence
- Idempotency
- Atomic notification claiming
- Retry handling
- Failure recording
- Maximum retry attempts
- Admin notification delivery

Nine existing notification event types (`NOTIFICATION_EVENTS` in
`notification-outbox.mjs`): property submission ack, inspection request ack,
inspection confirmed/rescheduled/cancelled, enquiry acknowledgement, and admin
alerts for new submission/inspection/enquiry.

Do not send test emails to real customers. Do not expose API keys in logs or
reports. Report provider acceptance separately from confirmed inbox delivery.

---

## 7b. Task 7: Scheduled Functions

**NOT verified — not deployed.**

Scheduled functions configured in `netlify.toml`:
- `process-scheduled.mjs` — every 5 minutes (`*/5 * * * *`)
- `cleanup-scheduled.mjs` — daily at 2 AM UTC (`0 2 * * *`)

Cannot confirm until deployed to a Netlify site that supports scheduled
functions:
- Both functions deployed
- Schedules recognized by Netlify
- Notification worker executes (execution evidence via Netlify function logs)
- Cleanup function executes safely (staging Cloudinary folder only)
- Execution results observable
- Failed executions recorded

**A schedule declaration in `netlify.toml` is not proof of execution.**
**Do not claim scheduled execution is active without actual execution evidence
(function logs).**

If the Netlify plan does not support scheduled functions, use an external cron
service hitting `POST /api/admin/notifications/process` with
`x-worker-secret: <EMAIL_WORKER_SECRET>`. Do not expose worker secrets.

---

## 8. Task 8: Deploy to Netlify Staging

**NOT deployed — no Netlify access/credentials.**

Deployment cannot proceed until:
1. Netlify `nodejs24.x` runtime support is confirmed (Task 2 blocker)
2. A separate Netlify staging site is created
3. All staging environment variables are configured (staging values only)
4. The repository is connected and deployed

After deployment (when possible):
1. Record the staging URL
2. Open the homepage
3. Test `GET /api/health` (database connectivity)
4. Inspect function logs
5. Test public and protected API routes
6. Verify CORS, Origin validation, and CSRF behaviour

**Do not claim deployment succeeded without a real deployment result.**

---

## 9. Task 9: Playwright End-to-End Acceptance Tests

**NOT executed — no staging URL.**

The test file `tests/e2e/acceptance.test.mjs` exists and was fixed. It
requires:
- `BASE_URL` → the live staging URL
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` → staging administrator credentials
  (never committed to the file; tests skip if absent)

### Test coverage (when run against live staging)

| Category | Workflows |
|----------|-----------|
| Public website | Homepage, navigation, about, properties, filters, property details, contact, terms, footer, responsive |
| Property submission | Valid submission, field validation, invalid data, image upload, upload failure, confirmation |
| Administrator | Login, invalid login, session persistence, logout, protected routes, pending list, details, approve, reject, publish, unpublish, moderation history |
| Inspections | Booking, invalid booking, admin list, confirm, reschedule, cancel, complete |
| Customer enquiries | Public submission, admin list, details, status, priority, assignment, internal notes |
| Notifications & operations | Notification records, status, retry, system health, security events |

### Viewports (projects in `playwright.config.mjs`)

- Desktop 1440×900
- Laptop 1280×800
- Tablet 768×1024
- Mobile 390×844
- Small mobile 360×640

### How to run (when staging is live)

```bash
BASE_URL=https://<staging-site>.netlify.app \
ADMIN_EMAIL=<staging-admin> \
ADMIN_PASSWORD=<staging-password> \
npm run test:e2e
```

No hardcoded credential fallbacks. No credentials committed. Unique staging test
data only. Clean up only records created by the test suite, and only where
safe. Never run destructive tests against production.

---

## 10. Task 10: Security Acceptance Testing

**Code review complete; live testing not possible (no staging URL).**

Security controls verified by code inspection:

| Control | Implementation | Status |
|---------|---------------|--------|
| Unauthenticated admin access | `withAdminAuth` middleware returns 401 without valid session | Code reviewed |
| Invalid/expired sessions | `validateSession` checks token hash, expiry, `isRevoked`, admin active | Code reviewed |
| CSRF protection | `apex_csrf` cookie + `x-csrf-token` header, `safeCompare` | Code reviewed |
| Untrusted origins | `isOriginTrusted` against `TRUSTED_ORIGINS` set | Code reviewed |
| Rate limiting | IP-based rate limit records with TTL indexes | Code reviewed |
| Input validation | `property-submission.mjs` validator; email/phone/enquiry validation | Code reviewed |
| NoSQL injection | Normalized queries, no raw user input in MongoDB operators | Code reviewed |
| Secrets not in frontend | Cloudinary/Resend credentials server-side only | Code reviewed |
| Worker auth | `EMAIL_WORKER_SECRET` header on notification process endpoint | Code reviewed |
| Password hashing | Argon2id via `crypto.argon2Sync` (Node.js >=24.7.0) | Code reviewed |

Live security acceptance tests (unauthenticated access rejection, CSRF
rejection, origin rejection, rate limiting) cannot be executed without a
staging URL.

---

## 11. Task 11: Defects Discovered and Fixed

### Defect 1: Import extension mismatch (CRITICAL)

**Root cause:** Several files imported from `.js` extensions, but all source
files are `.mjs`. In Node.js ESM, the import extension must match the actual
file extension exactly. This causes `ERR_MODULE_NOT_FOUND` at runtime.

**Impact:** Administrator login, session validation, and logout would all fail
in a deployed environment — completely breaking admin authentication.

**Files fixed:**

| File | Fix |
|------|-----|
| `netlify/functions/admin/login.mjs` | `admin-auth.js` → `admin-auth.mjs`, `session.js` → `session.mjs`, `middleware.js` → `middleware.mjs`, `response.js` → `response.mjs` |
| `netlify/functions/admin/session.mjs` | `session.js` → `session.mjs`, `admin-auth.js` → `admin-auth.mjs`, `middleware.js` → `middleware.mjs`, `response.js` → `response.mjs` |
| `netlify/functions/admin/logout.mjs` | `admin-auth.js` → `admin-auth.mjs`, `session.js` → `session.mjs`, `middleware.js` → `middleware.mjs`, `response.js` → `response.mjs` |
| `src/services/admin-auth.mjs` | `connection.js` → `connection.mjs`, `password.js` → `password.mjs` |

**Verification:** Re-grepped all of `netlify/functions/` and `src/` — zero
`.js` import mismatches remain. Local test suite passes (219 passed).

### Defect 2: README Node.js version claims (incorrect documentation)

**Root cause:** README stated Node.js >=20.5.0 and `nodejs20.x` runtime, which
is incorrect — `crypto.argon2Sync` requires Node.js >=24.7.0.

**Files fixed:** `README.md` — Technology Stack line, Node.js Runtime section,
password hashing note. Added staging deployment section and updated roadmap
with Phases 15-17.

### Defect 3: package-lock.json engines mismatch

**Root cause:** `package-lock.json` still specified `>=20.5.0` while
`package.json` was corrected to `>=24.7.0`.

**Files fixed:** `package-lock.json` — engines updated to `>=24.7.0`. Validated
as parseable JSON.

No failing tests were removed. No real integration tests were converted to
mocks. No errors were hidden or suppressed.

---

## 12. Task 12: Final Verification

### Results (local, Node.js v24.21.0, `SESSION_SECRET` set)

| Command | Result |
|---------|--------|
| `npm run lint` | Pass |
| `npm test` | **219 passed, 0 failed, 2 skipped** |
| `npm run build` | Pass |
| `npm run test:e2e` | **Not executed** (no staging URL / `BASE_URL`) |

### Test breakdown

| Category | Count | Status |
|----------|-------|--------|
| Unit tests (services, validators, password, session, email, cloudinary, notification) | 171 | Pass |
| Security tests (auth, moderation, cloudinary, submission) | 48 | Pass |
| Mocked integration tests | 0 | N/A (no separate mocked integration suite) |
| Real MongoDB integration tests | 0 passed, 0 failed, **2 skipped** | Skipped: `MONGODB_URI` not configured (enquiry + inspection integration tests require a real database) |
| Real Cloudinary integration tests | 0 | Not executed (no Cloudinary credentials) |
| Real Resend integration tests | 0 | Not executed (no Resend credentials) |
| Scheduled execution tests | 0 | Not executed (not deployed) |
| Browser E2E tests | 0 | Not executed (no staging URL) |

Skipped tests are **not** counted as passed. They are skipped because no
`MONGODB_URI` is available.

Note: without `SESSION_SECRET`, `session.test.mjs` and `auth.test.mjs` fail
because `src/security/session.mjs` throws at line 16 when `SESSION_SECRET` is
unset. The `test:staging` script sets `SESSION_SECRET`.

### Database verification script

Not run against staging (no `MONGODB_URI`). When credentials available:
```bash
node scripts/verify-database.mjs <STAGING_URI> apex_staging
```

---

## 13. Remaining Blockers

| Blocker | Classification | Required |
|---------|---------------|----------|
| Netlify staging site | BLOCKED | Create separate Netlify site connected to this repository |
| Netlify `nodejs24.x` runtime support | BLOCKED | Confirm Netlify supports `nodejs24.x`; if not, deployment is blocked |
| MongoDB staging cluster (`apex_staging`) | BLOCKED | Staging `MONGODB_URI`; database `apex_staging` |
| Cloudinary staging (`apex-staging` folder) | BLOCKED | Staging Cloudinary credentials |
| Resend staging | BLOCKED | Staging Resend API key + verified sender domain |
| Netlify environment variables | BLOCKED | All variables from `.env.example` set in Netlify (staging values) |
| Administrator bootstrap | BLOCKED | `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` |
| Scheduled functions support | BLOCKED | Confirm Netlify plan supports scheduled functions |
| Staging URL + admin credentials for E2E | BLOCKED | `BASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` |

None of these blockers can be resolved from this environment without external
credentials/access.

---

## 14. Exact Manual Actions Required

1. **Confirm Netlify `nodejs24.x` support.** If unsupported, do not deploy;
   document the blocker and await Netlify support before deploying.
2. Create a separate Netlify staging site (distinct origin from production).
3. Create staging MongoDB cluster (`apex_staging` database); restrict network
   access to staging only.
4. Create staging Cloudinary account/folder (`apex-staging`).
5. Create staging Resend account; verify sender domain; obtain API key.
6. Set all staging environment variables in Netlify (refer to `.env.example`);
   use staging values only, never production values.
7. Deploy the repository to the staging site.
8. Verify `GET /api/health` returns database operational.
9. Bootstrap the staging administrator account.
10. Run `npm run test:e2e` with `BASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
11. Run database verification: `node scripts/verify-database.mjs <STAGING_URI> apex_staging`.

---

## 15. Files Created

| File | Purpose |
|------|---------|
| `docs/PHASE-17-LIVE-STAGING-DEPLOYMENT-AND-ACCEPTANCE-TESTING.md` | Phase 17 documentation (this file) |

---

## 16. Files Modified

| File | Change |
|------|--------|
| `package.json` | `engines.node` → `>=24.7.0`; added `test:staging` and `test:e2e` scripts |
| `package-lock.json` | `engines.node` → `>=24.7.0` |
| `netlify.toml` | Runtime → `nodejs24.x` with explanatory comments |
| `netlify/functions/admin/login.mjs` | Fixed 4 import extensions `.js` → `.mjs` |
| `netlify/functions/admin/session.mjs` | Fixed 4 import extensions `.js` → `.mjs` |
| `netlify/functions/admin/logout.mjs` | Fixed 4 import extensions `.js` → `.mjs` |
| `src/services/admin-auth.mjs` | Fixed 2 import extensions `.js` → `.mjs` |
| `README.md` | Node.js version corrected (>=24.7.0); staging deployment section added; roadmap updated with Phases 15-17 |
| `docs/PHASE-15-STAGING-DEPLOYMENT-AND-ACCEPTANCE-TESTING.md` | Runtime compatibility section corrected (Phase 16) |
| `docs/PHASE-16-LIVE-STAGING-INTEGRATION-VERIFICATION.md` | Created in Phase 16 (runtime correction + staging docs) |

---

## 17. Production Readiness Assessment

**Not ready for live staging verification.** The following must be resolved
before Phase 17 can be considered complete:

1. Netlify must support the `nodejs24.x` runtime (required for
   `crypto.argon2Sync`).
2. All staging infrastructure (MongoDB, Cloudinary, Resend) must be
   provisioned with staging-only credentials.
3. The Netlify staging site must be deployed and verified.
4. Playwright E2E tests must be executed against the live staging URL at all
   five viewports.

Until these are complete, no live integration results can be claimed. The code
base is syntactically valid and the local test suite passes (219 passed, 0
failed), but this is **not** evidence of live staging operation.

---

## Recommended Git Commit Message

`test: complete Phase 17 staging deployment preparation and defect fixes`

Note: this commit contains no live deployment results because no staging
environment was available. Live verification must be completed manually once
staging credentials and Netlify access are provided.
