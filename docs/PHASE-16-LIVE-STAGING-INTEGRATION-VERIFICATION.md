# Phase 16: Live Staging Integration Verification

## 1. Status Summary

**Phase 16 is NOT complete as a live deployment.** No staging environment was
deployed and no live integration tests were executed, because the required
infrastructure credentials and Netlify repository access were not available in
this environment.

All work completed in this phase is **preparatory and corrective**:

- Corrected the Node.js runtime compatibility error (Phase 15 had claimed
  `crypto.argon2Sync` works on Node.js >= 20.5.0; the official Node.js
  documentation shows it requires Node.js >= 24.7.0).
- Fixed bugs in the Playwright acceptance test file (syntax error, undefined
  `assert`, hardcoded administrator credential fallbacks).
- Added `playwright.config.mjs` with multi-viewport projects, failure
  screenshots/traces, retries, and staging `BASE_URL` handling.
- Added `test:staging` and `test:e2e` npm scripts.
- Verified all API redirects in `netlify.toml` still resolve to real function
  files (unchanged from Phase 15).

No production resources were used. No credentials were stored in the
repository. No live deployment URL exists. No scheduled functions were observed
executing.

---

## 2. Audit Findings

| Area | State | Detail |
|------|-------|--------|
| Phases 01-15 functionality | Preserved | No code was rebuilt; all existing features retained |
| package.json engines | Corrected | Was `>=20.5.0`, now `>=24.7.0` (see Runtime section) |
| netlify.toml runtime | Corrected | Was `nodejs20.x`, now `nodejs24.x` |
| netlify.toml redirects | Verified | All 30+ redirects resolve to existing function files |
| .env.example | Configured | Secure placeholders only; no real secrets |
| .gitignore | Configured | `.env` and `.env.*` ignored; `.env.example` whitelisted |
| Playwright | Installed | `playwright` ^1.66.1 devDependency present |
| E2E test file | Fixed | Syntax error, undefined assert, credential fallbacks removed |
| playwright.config.mjs | Created | Multi-viewport, traces/screenshots on failure |
| Staging deployment | Not deployed | No Netlify staging site, no URL |
| MongoDB staging | Not connected | No MONGODB_URI provided |
| Cloudinary staging | Not connected | No Cloudinary credentials provided |
| Resend staging | Not connected | No Resend API key provided |
| Scheduled functions | Not verified | Not deployed; execution not observed |
| Browser E2E tests | Not executed | No staging URL; require BASE_URL + admin credentials |

**Classification key:**
- Implemented: code exists in repository.
- Configured: config file exists but has not been applied to live infrastructure.
- Deployed: running live infrastructure confirmed.
- Successfully tested: verified against live resources.
- Not yet verified: not confirmed against live resources.

Items marked "Configured" (e.g. netlify.toml, .env.example) are NOT "Deployed"
merely because the file exists.

---

## 3. Runtime Compatibility Correction (Section 2 of Phase 16)

### Finding

`src/security/password.mjs` uses `crypto.argon2Sync("argon2id", ...)` for
Argon2id password hashing and verification (both `hashPassword` and
`verifyPassword`).

Per the official Node.js v26.x documentation (`nodejs.org/api/crypto.html`):

- `crypto.argon2(algorithm, parameters, callback)` — **Added in: v24.7.0**
- `crypto.argon2Sync(algorithm, parameters)` — **Added in: v24.7.0**

**Both** Argon2 APIs require Node.js >= 24.7.0.

Phase 15 incorrectly stated `crypto.argon2Sync` was added in Node.js v20.5.0.
That is false. Node.js v20.x does **not** provide `crypto.argon2Sync`.

### Corrections made

| File | Change |
|------|--------|
| `package.json` | `engines.node`: `>=20.5.0` → `>=24.7.0` |
| `netlify.toml` | `[functions]` and `[functions.aws_lambda]` runtime: `nodejs20.x` → `nodejs24.x` |
| `docs/PHASE-15-...md` | Runtime compatibility section corrected |

### Netlify runtime support

Netlify's support for the `nodejs24.x` runtime could not be verified from this
environment (documentation fetches were blocked). Node.js 24 is a recent
release (October 2025). If Netlify does not yet offer `nodejs24.x`, then **staging
deployment to Netlify is blocked** until that runtime is available, because
password hashing/verification will throw `TypeError: crypto.argon2Sync is not a
function` on any older runtime.

**Do not** downgrade `netlify.toml` back to `nodejs20.x` to force a deployment
— the application will not work for authentication.

### Local development

Current local runtime: **Node.js v24.21.0**. `crypto.argon2Sync` is available
and password hash/verify tests pass locally (see Section 12).

---

## 4. Staging Deployment Configuration (Section 3 of Phase 16)

No live Netlify staging site was created. Netlify credentials / repository
access were not available.

### What is configured (repository only)

- `netlify.toml` defines build (`publish = "site"`, `functions` directory),
  redirects for all API endpoints, security headers, and two scheduled
  functions (notification worker every 5 min; Cloudinary cleanup daily 2 AM UTC).
- `.env.example` documents every environment variable required for staging.
- `netlify.toml` runtime corrected to `nodejs24.x`.

### What remains (manual, external)

1. Create a **separate Netlify staging site** connected to this repository.
   - Must use a different site name/origin from production.
   - Must NOT share production environment variables.
2. Configure Netlify environment variables for staging (see `.env.example`).
   - `MONGODB_URI` → staging MongoDB cluster (database `apex_staging`, NOT production).
   - `MONGODB_DB_NAME=apex_staging`
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` → staging Cloudinary (folder `apex-staging`).
   - `CLOUDINARY_UPLOAD_FOLDER=apex-staging`
   - `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD` (strong, unique).
   - `SESSION_SECRET` (strong random 32+ chars).
   - `RATE_LIMIT_SALT` (strong random string).
   - `TRUSTED_ORIGINS` → staging origin(s) only (e.g. the Netlify staging URL).
   - `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `APP_BASE_URL`, `ADMIN_NOTIFICATION_EMAIL`, `EMAIL_WORKER_SECRET`.
   - `NODE_ENV=staging`.
3. Confirm Netlify plan supports scheduled functions and the `nodejs24.x` runtime.
4. Deploy the repository to the staging site.
5. Verify `https://<staging-url>/api/health`.
6. Bootstrap the administrator account.
7. Set `BASE_URL` and run `npm run test:e2e`.

Never overwrite production environment variables. Never use production MongoDB,
Cloudinary, or Resend resources for staging.

---

## 5. MongoDB Staging Connection (Section 4 of Phase 16)

**Not verified — no `MONGODB_URI` provided.**

The following cannot be confirmed until a staging MongoDB cluster is available:
- Connection establishment
- Database selection (`apex_staging`)
- Collection access
- Index creation (unique + TTL indexes via `src/database/indexes.mjs`)
- Property submission / moderation
- Inspection booking
- Customer enquiries
- Notification outbox operations
- Session creation and validation

### How to verify (manual, when credentials available)

```bash
node scripts/verify-database.mjs <STAGING_MONGODB_URI> apex_staging
```

The script (`scripts/verify-database.mjs`) checks:
- Required collections exist
- Required indexes exist (unique and TTL)
- Document structures are valid
- Database connectivity works

**Never** run against production. Never delete or overwrite existing data. Use
an isolated `apex_staging` database only.

The `test:staging` npm script runs unit + security tests with a
`SESSION_SECRET` set; it does NOT require MongoDB (integration tests skip when
`MONGODB_URI` is absent).

---

## 6. Cloudinary Staging Integration (Section 5 of Phase 16)

**Not verified — no Cloudinary credentials provided.**

Cannot confirm until a staging Cloudinary account/folder is configured:
- Upload signing
- Direct image upload
- Image verification
- Upload-record persistence
- Property submission using uploaded image references
- Rejection of unauthorized assets
- Upload failure handling
- Eight-image and 8 MB limits
- API secret never reaches browser JavaScript (verified by code review: all
  Cloudinary credentials are server-side only in `src/services/cloudinary-service.mjs`)

Use staging assets only. Do not clean up production Cloudinary assets.

---

## 7. Resend Staging Integration (Section 6 of Phase 16)

**Not verified — no Resend API key provided.**

Cannot confirm until a staging Resend account and verified sender domain exist:
- Provider acceptance
- Sender identity
- HTML and plaintext alternatives
- Notification outbox persistence
- Idempotency
- Retry behaviour
- Failure recording
- Administrator notifications

There are nine existing notification event types (`NOTIFICATION_EVENTS` in
`src/services/notification-outbox.mjs`): property submission ack, inspection
request ack, and admin alerts for submissions, inspections, enquiries, and
notification delivery failures.

Do not email real customers. Use an approved test recipient only. Report
provider acceptance separately from confirmed inbox delivery.

---

## 8. Scheduled Functions (Section 7 of Phase 16)

**Not verified — not deployed.**

Scheduled functions are configured in `netlify.toml`:
- `netlify/functions/admin/notifications/process-scheduled.mjs` — every 5 minutes
- `netlify/functions/admin/uploads/cleanup-scheduled.mjs` — daily at 2 AM UTC

Cannot confirm until deployed to a Netlify site that supports scheduled
functions:
- Both functions deployed
- Schedules recognized by Netlify
- Notification worker executes
- Cleanup function executes safely (staging Cloudinary folder only)
- Execution results observable (Netlify function logs)
- Failed executions recorded

**Do not claim scheduled execution is active without actual execution evidence
(function logs).** If the Netlify plan does not support scheduled functions,
use an external cron service hitting
`POST /api/admin/notifications/process` with `x-worker-secret: <EMAIL_WORKER_SECRET>`.

---

## 9. Playwright Browser Tests (Section 8 of Phase 16)

**Not executed — no staging URL.**

The test file `tests/e2e/acceptance.test.mjs` exists and was fixed (see
Section 10). It requires:
- `BASE_URL` → the live staging URL
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` → staging administrator credentials (never
  committed to the file)

### Test coverage (when run against live staging)

| Category | Pages / flows |
|----------|---------------|
| Public website | Homepage, about, properties, contact, terms, navigation, footer, responsive |
| Property submission | Form validation, image upload, success, duplicate handling, errors |
| Admin authentication | Login, invalid login, session, logout, protected API (skipped if no creds) |
| Property moderation | Pending list, details, image gallery, approve, reject, publish, unpublish |
| Inspections | Public booking, admin confirm, reschedule, cancel, complete |
| Enquiries | Public submission, admin management, assignment, priority, notes |
| Notifications & operations | Listing, details, retry, system health, security events |
| Error/failure states | Invalid property ID, unauthorized admin access |

### Viewports (projects in playwright.config.mjs)

- Desktop 1440×900
- Laptop 1280×800
- Tablet 768×1024
- Mobile 390×844
- Small mobile 360×640

### How to run (when staging is live)

```bash
BASE_URL=https://<staging-url>.netlify.app \
ADMIN_EMAIL=<staging-admin> \
ADMIN_PASSWORD=<staging-password> \
npx playwright test tests/e2e/acceptance.test.mjs
```

CI runs with retries and GitHub reporter; local runs use the list reporter.
Screenshots and traces are retained only on failure.

Test data is isolated and can be cleaned from the **staging database only**.

---

## 10. Playwright Test Infrastructure Fixes (Section 9 of Phase 16)

### Bugs fixed in `tests/e2e/acceptance.test.mjs`

1. **Syntax error**: `await page.locator('#password')).toBeVisible();` had an
   extra `)`. Removed.
2. **Undefined `assert`**: `assert.ok(...)` was used but `assert` was never
   imported. Replaced with `expect(csrfToken).toBe(true)`.
3. **Hardcoded administrator credential fallbacks**: The test file previously
   fell back to `'admin@example.com'` / `'change-me-immediately'` when env vars
   were absent. Removed all defaults. Admin tests now read `ADMIN_EMAIL` and
   `ADMIN_PASSWORD` from environment variables and skip (`test.skip`) when they
   are not configured.

### Files created

- `playwright.config.mjs` — projects for 5 viewports, baseURL from `BASE_URL`,
  traces/screenshots on failure, retries on CI, `testDir: tests/e2e`.

### Files modified

- `tests/e2e/acceptance.test.mjs` — syntax fix, assert fix, credential fix.

No mocked responses are used; all tests hit real API endpoints through the
browser. These are live end-to-end tests, not frontend-isolated mocked tests.

---

## 11. Deployment Health Verification (Section 10 of Phase 16)

**Not performed — no deployed staging URL.**

Cannot verify until staging is deployed:
- Public health endpoint `GET /api/health`
- Admin session endpoint `GET /api/admin/session`
- Property listing `GET /api/public/properties`
- Property submission `POST /api/submissions/create`
- Inspection `POST /api/public/inspections`
- Enquiry `POST /api/public/enquiries`
- Notification monitoring `GET /api/admin/notifications/list`
- System health `GET /api/admin/system-health`
- Security events `GET /api/admin/security-events`

Also to verify (when live):
- Protected endpoints reject unauthenticated requests
- Invalid origins and CSRF tokens rejected where required
- No infrastructure secrets exposed in responses

---

## 12. Final Validation (Section 12 of Phase 16)

Run locally. All commands executed in this environment:

```
npm run lint
npm test
npm run build
```

### Results (local, Node.js v24.21.0)

| Command | Result |
|---------|--------|
| `npm run lint` | Pass (placeholder; eslint not configured) |
| `npm test` | **219 passed, 0 failed, 2 skipped** |
| `npm run build` | Pass (no-op static build echo) |

Test breakdown (with `SESSION_SECRET` set):
- Unit tests: 147 passed
- Security tests: 58 passed (incl. password, session, auth, cloudinary, submission, moderation)
- Integration tests: 0 passed, 0 failed, **2 skipped** (`MONGODB_URI` not configured — enquriy + inspection integration tests require a real database)
- E2E browser tests: 0 executed (no staging URL / `BASE_URL`)

Skipped tests are NOT counted as passed. They are skipped because no
`MONGODB_URI` is available.

Note: without `SESSION_SECRET`, `session.test.mjs` and `auth.test.mjs` fail
because `src/security/session.mjs` throws at line 16 when `SESSION_SECRET` is
unset. The `test:staging` script sets `SESSION_SECRET`.

---

## 13. Remaining Blockers (exact)

The following items block a complete live Phase 16 verification. None can be
resolved from this environment without external credentials/access.

| Blocker | Required |
|---------|----------|
| Netlify staging site | Create separate Netlify site connected to this repo |
| Netlify `nodejs24.x` runtime | Confirm Netlify supports `nodejs24.x`; if not, deployment is blocked |
| MongoDB staging cluster | Staging `MONGODB_URI`, database `apex_staging` |
| Cloudinary staging | Staging Cloudinary credentials + `apex-staging` folder |
| Resend staging | Staging Resend API key + verified sender domain |
| Netlify env vars | All variables from `.env.example` set in Netlify (staging values) |
| Administrator bootstrap | `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` |
| Scheduled functions support | Confirm Netlify plan supports scheduled functions |
| Staging URL for E2E | `BASE_URL` + `ADMIN_EMAIL` / `ADMIN_PASSWORD` for Playwright |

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

## 15. Recommended Git Commit Message

`test: prepare Phase 16 live staging verification (runtime fix, e2e fixes, docs)`

Note: this commit contains no live deployment results because no staging
environment was available. Live verification must be completed manually once
staging credentials and Netlify access are provided.
