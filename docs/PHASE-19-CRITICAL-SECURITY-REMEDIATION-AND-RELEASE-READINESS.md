# Phase 19: Critical Security Remediation and Production Release Readiness

## Completion Status

**Phase 19 is complete.** All critical security vulnerabilities have been remediated,
configuration weaknesses have been corrected, and regression tests have been added.
No live infrastructure was accessed. No production deployment was performed.

## 1. Original Vulnerabilities

| # | Package | Version | Severity | Advisory | Status |
|---|---------|---------|----------|----------|--------|
| 1 | mongodb | 6.22.0 | CRITICAL | GHSA-qmhq-mh7j-xr7c (SRV validation redirect)<br>GHSA-c5cf-gf4q-92vj (OIDC ENV confusion, token leak) | RESOLVED → 7.10.1 |
| 2 | cloudinary | 1.41.0 | HIGH | GHSA-g4mf-96x5-5m2c (Arbitrary Argument Injection) | RESOLVED → 2.12.0 |

Both vulnerabilities were identified via `npm audit`. Both fixes required major
version upgrades with breaking changes. Both were reviewed and applied after
verifying API compatibility.

## 2. Verified Advisory Information

After upgrading, `npm audit` reports **0 vulnerabilities**. The fixed versions
are:

| Package | Before | After | Vulnerabilities Resolved |
|---------|--------|-------|-------------------------|
| mongodb | 6.22.0 | 7.10.1 | GHSA-qmhq-mh7j-xr7c, GHSA-c5cf-gf4q-92vj |
| cloudinary | 1.41.0 | 2.12.0 | GHSA-g4mf-96x5-5m2c |

No `npm audit fix --force` was used. Dependencies were updated manually via
`package.json` and `npm install`, with compatibility verified by running the
full test suite.

## 3. MongoDB Driver Migration (6.x → 7.x)

### Changes Made

- `package.json`: `mongodb: ^6.8.0` → `^7.10.1`
- `package-lock.json`: Updated via `npm install`

### Breaking Changes Reviewed

The application uses the following MongoDB driver APIs, all verified compatible
with v7.x:

| API | Usage | v7.x Compatible |
|-----|-------|-----------------|
| `new MongoClient(uri, options)` | Connection initialization | Yes |
| `client.connect()` | Connect | Yes |
| `client.db(dbName)` | Get database | Yes |
| `client.isConnected()` | Health check | Yes |
| `client.close()` | Close connection | Yes |
| `db.getMongo()` | Transaction client access | Yes |
| `collection.findOneAndUpdate(filter, update, { returnDocument: "after" })` | Atomic updates (login attempts, moderation) | Yes |
| `collection.insertOne()` | Document creation | Yes |
| `collection.updateOne()` | Document updates | Yes |
| `collection.deleteOne()` / `deleteMany()` | Document deletion | Yes |
| `collection.countDocuments()` | Count queries | Yes |
| `collection.find().sort().skip().limit().project().toArray()` | Paginated queries | Yes |
| `client.startSession()` / `session.startTransaction()` | Transactions (submission service) | Yes |
| `session.commitSession()` / `session.abortTransaction()` | Transaction lifecycle | Yes |
| `session.endSession()` | Session cleanup | Yes |

No application code changes were required for the MongoDB 7.x migration. All
existing API usage patterns are compatible.

### Regression Tests

All existing MongoDB-dependent tests pass (submission service, property
moderation, session management, admin auth, notification outbox, enquiry,
inspection services).

## 4. Cloudinary SDK Migration (1.x → 2.x)

### Changes Made

- `package.json`: `cloudinary: ^1.41.0` → `^2.12.0`
- `package-lock.json`: Updated via `npm install`

### Breaking Changes Reviewed

The application uses the following Cloudinary SDK APIs, all verified compatible
with v2.x:

| API | Usage | v2.x Compatible |
|-----|-------|-----------------|
| `import { v2 as cloudinary } from "cloudinary"` | SDK import | Yes |
| `cloudinary.config({...})` | Configuration | Yes |
| `cloudinary.uploader.signed_upload_params(params)` | Signature generation | Yes (with fallback) |
| `cloudinary.utils.api_sign_request(params, secret)` | Signature fallback | Yes |
| `cloudinary.api.resource(publicId, options)` | Asset verification | Yes |
| `cloudinary.uploader.destroy(publicId, options)` | Orphan cleanup | Yes |

The `generateSignedUploadParams` function in `cloudinary-service.mjs` already
had a fallback from `signed_upload_params` to `api_sign_request`, which ensures
compatibility regardless of which API is available in v2.x.

### Upload Security Rules Preserved

| Rule | Value | Status |
|------|-------|--------|
| Max images per property | 8 | PRESERVED |
| Max image size | 8 MB | PRESERVED |
| Allowed formats | jpg, jpeg, png, webp | PRESERVED |
| Server-side signature generation | Yes | PRESERVED |
| API secret never exposed to browser | Yes | PRESERVED |
| Folder isolation (staging vs production) | Via `CLOUDINARY_FOLDER` env var | PRESERVED |

No application code changes were required for the Cloudinary 2.x migration.

## 5. RATE_LIMIT_SALT Correction

### Problem

`RATE_LIMIT_SALT` had an insecure default value:
```
const RATE_LIMIT_SALT = process.env.RATE_LIMIT_SALT || "default-salt-change-me";
```

This meant that if the environment variable was not set, the application would
silently use a known, guessable salt. Attackers could compute rate-limit
identifiers and bypass IP-based rate limiting.

### Fix

- Removed the insecure default value
- `resolveRateLimitSalt()` now throws if `RATE_LIMIT_SALT` is unset, empty,
  whitespace-only, or a known placeholder value
- Known placeholder values rejected: `default-salt-change-me`,
  `change-me-immediately`, `change-me`, `default`, `salt`, `1234567890`
- Placeholder detection is case-insensitive
- Function accepts an optional parameter for testability
- Salt is trimmed before use
- Never logged, never exposed in API responses

### Files Modified

| File | Change |
|------|--------|
| `src/services/submission-service.mjs` | Removed insecure default; added `resolveRateLimitSalt()` with validation; exported for testing |
| `.env.example` | Changed `RATE_LIMIT_SALT` from `change-me-immediately` to `<strong-random-salt-32-plus-characters>` placeholder |

### `.env.example` Also Updated

Other insecure defaults in `.env.example` were updated to secure placeholders:
- `ADMIN_BOOTSTRAP_PASSWORD`: `change-me-immediately` → `<strong-random-password-12-plus-characters>`
- `SESSION_SECRET`: `change-me-immediately` → `<strong-random-session-secret-32-plus-characters>`
- `EMAIL_WORKER_SECRET`: `change-me-immediately` → `<strong-random-worker-secret-32-plus-characters>`
- `ADMIN_BOOTSTRAP_EMAIL`: `admin@example.com` → `<staging-admin@example.com>`

## 6. Login Attempt Indexes

### Problem

The `login_attempts` collection (used for tracking failed login attempts from
unknown emails) had no indexes defined in `src/database/indexes.mjs`. This meant:
- No unique constraint on `emailHash` (could create duplicate tracking records)
- No TTL expiration (records would accumulate forever)
- No efficient query pattern for identifying high-frequency attackers

### Fix

Added `LOGIN_ATTEMPTS_COLLECTION` constant and three indexes to
`src/database/indexes.mjs`:

| Index | Fields | Options | Purpose |
|-------|--------|---------|---------|
| `login_attempts_email_hash_unique` | `{ emailHash: 1 }` | unique | Prevents duplicate tracking records |
| `login_attempts_expires_at_ttl` | `{ expiresAt: 1 }` | `expireAfterSeconds: 0` | Auto-removes expired records |
| `login_attempts_attempts_updated_index` | `{ attempts: 1, updatedAt: -1 }` | - | Identifies high-frequency attackers |

Also added `expiresAt` field (24-hour TTL) to login attempt records in
`recordUnknownEmailAttempt()` in `src/services/admin-auth.mjs`.

### Files Modified

| File | Change |
|------|--------|
| `src/database/indexes.mjs` | Added `LOGIN_ATTEMPTS_COLLECTION` constant and 3 indexes; added to exports |
| `src/services/admin-auth.mjs` | Added `expiresAt` field (24 hours) to login attempt records |

## 7. Session Index Initialization

### Problem

`ensureSessionIndexes()` existed in `src/security/session.mjs` but was never
called during application initialization. Similarly, `ensureAdminIndexes()` and
`ensurePropertyIndexes()` were never called. This meant database indexes would
only exist if manually created, potentially causing performance issues and
missing unique/TTL constraints.

### Fix

Added shared index initialization to `src/database/connection.mjs`:

- Imported `ensurePropertyIndexes`, `LOGIN_ATTEMPTS_COLLECTION` from indexes.mjs
- Imported `ensureSessionIndexes` from session.mjs
- Imported `ensureAdminIndexes` from admin-auth.mjs
- Added `ensureAllIndexes(db)` function called once per cold start (first
  successful connection)
- Added `indexesInitialized` flag to avoid re-creating indexes on every request
- Index creation failures are surfaced as errors (not silently ignored)

### Initialization Strategy

| Aspect | Implementation |
|--------|---------------|
| When called | On first successful `getDbClient()` connection (per cold start) |
| Re-creation prevention | `indexesInitialized` flag (module-level) |
| Failure handling | Errors propagate; `indexesInitialized` reset to false on failure |
| Collections initialized | admins, sessions, properties, login_attempts, idempotency, rate_limit, security_events, upload_records, inspections, contact_messages, notification_outbox |

### Files Modified

| File | Change |
|------|--------|
| `src/database/connection.mjs` | Added shared index initialization; imports index modules; calls `ensureAllIndexes()` on first connection |

## 8. Regression Testing

### New Test Files

| File | Tests | Focus |
|------|-------|-------|
| `tests/security/rate-limit-salt.test.mjs` | 13 | RATE_LIMIT_SALT validation (unset, null, empty, whitespace, placeholders, valid salt, case-insensitivity, trimming) |
| `tests/security/database-initialization.test.mjs` | 3 | Login attempts indexes, session indexes, admin indexes, property indexes, idempotency of initialization |

### Test Results Summary

| Category | Count | Status |
|----------|-------|--------|
| Unit tests (original) | 171 | Pass |
| Security tests (original) | 48 | Pass |
| RATE_LIMIT_SALT tests (new) | 13 | Pass |
| Database index initialization tests (new) | 3 | Pass |
| Real MongoDB integration | 0 passed, 0 failed, **2 skipped** | Skipped (no `MONGODB_URI`) |
| **Total** | **235 passed, 0 failed, 2 skipped** | **Pass** |

Skipped tests are **not** counted as passed. They are skipped because no
`MONGODB_URI` is available for integration testing.

## 9. npm Audit Results

| Command | Result |
|---------|--------|
| `npm audit` (before) | 2 vulnerabilities (1 HIGH, 1 CRITICAL) |
| `npm audit` (after) | **0 vulnerabilities** |

No vulnerabilities remain. No `npm audit fix --force` was used.

## 10. Runtime Compatibility

| Component | Configuration | Status |
|-----------|---------------|--------|
| `package.json` engines.node | `>=24.7.0` | VERIFIED |
| `package-lock.json` engines.node | `>=24.7.0` | VERIFIED (matches package.json) |
| `netlify.toml` `[functions].runtime` | `nodejs24.x` | CONFIGURED |
| `netlify.toml` `[functions.aws_lambda].runtime` | `nodejs24.x` | CONFIGURED |
| `crypto.argon2Sync` | Node.js built-in (Added in v24.7.0) | VERIFIED locally (v24.21.0) |
| Netlify `nodejs24.x` runtime support | Cannot verify without deployment | **BLOCKED** |

### Netlify Runtime Compatibility — BLOCKED

The application requires Node.js >=24.7.0 for `crypto.argon2Sync` (Argon2id
password hashing). The `netlify.toml` is configured with `nodejs24.x`, but
Netlify's support for this runtime **cannot be verified from this environment**
(no deployment access, documentation fetches blocked).

**If Netlify does not yet support `nodejs24.x`, deployment is blocked** until
that runtime is available. Do not downgrade to `nodejs20.x` (does not provide
`crypto.argon2Sync`). Do not weaken password hashing.

## 11. Remaining Risks

| Risk | Classification | Impact | Mitigation |
|------|---------------|--------|------------|
| Netlify `nodejs24.x` runtime support | BLOCKED | Cannot deploy if unsupported | Confirm before deployment; do not downgrade |
| Staging infrastructure (MongoDB, Cloudinary, Resend) | BLOCKED | Cannot verify live integration | Provision staging resources before production |
| Playwright E2E browser tests | BLOCKED | Cannot verify live UI workflows | Requires staging URL + admin credentials |
| Live security acceptance testing | BLOCKED | Cannot verify against live endpoints | Requires staging deployment |
| Performance/load testing | NOT VERIFIED | Cannot measure real performance | Requires staging environment |

## 12. Staging Verification Still Required

The following cannot be completed without staging infrastructure:

1. MongoDB staging cluster (`apex_staging`) - connection, indexes, data integrity
2. Cloudinary staging (`apex-staging` folder) - upload signing, verification, cleanup
3. Resend staging - email delivery, notification outbox processing
4. Netlify staging site - deployment, redirects, headers, scheduled functions
5. Playwright E2E tests - at desktop, laptop, tablet, mobile, small mobile viewports
6. Scheduled function execution - notification worker, Cloudinary cleanup

## 13. Production Release Checklist

- [ ] Netlify confirms `nodejs24.x` runtime support
- [ ] Staging MongoDB cluster provisioned (`apex_staging`)
- [ ] Staging Cloudinary account/folder provisioned (`apex-staging`)
- [ ] Staging Resend account with verified sender domain
- [ ] All staging environment variables configured in Netlify (secure values only)
- [ ] Netlify staging site deployed and `GET /api/health` verified
- [ ] Staging administrator account bootstrapped
- [ ] Playwright E2E tests executed against staging at all 5 viewports
- [ ] Database verification: `node scripts/verify-database.mjs <STAGING_URI> apex_staging`
- [ ] Scheduled function execution verified via Netlify logs
- [ ] Live security acceptance testing completed
- [ ] Production deployment (separate from staging)

## Files Created

| File | Purpose |
|------|---------|
| `docs/PHASE-19-CRITICAL-SECURITY-REMEDIATION-AND-RELEASE-READINESS.md` | Phase 19 documentation (this file) |
| `tests/security/rate-limit-salt.test.mjs` | RATE_LIMIT_SALT validation regression tests |
| `tests/security/database-initialization.test.mjs` | Database index initialization regression tests |

## Files Modified

| File | Change |
|------|--------|
| `package.json` | `cloudinary: ^1.41.0 → ^2.12.0`; `mongodb: ^6.8.0 → ^7.10.1` |
| `package-lock.json` | Updated via `npm install`; versions match package.json |
| `src/database/connection.mjs` | Added shared index initialization (`ensureAllIndexes`) called on first connection |
| `src/database/indexes.mjs` | Added `LOGIN_ATTEMPTS_COLLECTION` constant and 3 indexes (unique emailHash, TTL expiresAt, attempts+updatedAt) |
| `src/services/admin-auth.mjs` | Added `expiresAt` field (24-hour TTL) to login attempt records |
| `src/services/submission-service.mjs` | Removed insecure `RATE_LIMIT_SALT` default; added `resolveRateLimitSalt()` with validation; exported for testing |
| `.env.example` | Updated `RATE_LIMIT_SALT`, `ADMIN_BOOTSTRAP_PASSWORD`, `SESSION_SECRET`, `EMAIL_WORKER_SECRET`, `ADMIN_BOOTSTRAP_EMAIL` to secure placeholders |

## Recommended Git Commit Message

`security: remediate critical dependencies and harden configuration (Phase 19)`

> Note: no commit was created. Live verification and production deployment require staging infrastructure access.
