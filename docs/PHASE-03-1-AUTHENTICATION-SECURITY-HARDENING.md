# Phase 03.1: Authentication Security Audit and Hardening

## Overview

Phase 03.1 performed a security audit of the Phase 03 administrator authentication system, identified vulnerabilities and gaps, and implemented corrections. No new features were added—this was purely a corrective and verification phase.

## Vulnerabilities and Gaps Discovered

| # | Issue | Severity | Location |
|---|-------|----------|----------|
| 1 | **No CSRF protection** - State-changing endpoints had no CSRF token validation or Origin checking | Critical | `netlify/functions/admin/login.mjs`, `logout.mjs`, `src/security/middleware.mjs` |
| 2 | **Logout revoked ALL sessions** - Default logout behavior revoked every session for an admin, not just the current browser session | High | `src/services/admin-auth.mjs`, `netlify/functions/admin/logout.mjs` |
| 3 | **No MongoDB TTL index** on sessions - Expired sessions accumulated until manually cleaned | Medium | `src/security/session.mjs` |
| 4 | **validateSession didn't check admin active status** - Deactivated admin sessions remained valid | High | `src/security/session.mjs` |
| 5 | **ensureBootstrapAdmin() ran on every login** - Unnecessary DB query on every request, race condition risk | Medium | `src/services/admin-auth.mjs`, `netlify/functions/admin/login.mjs` |
| 6 | **No unique index on admins.email** - Duplicate administrator accounts possible | Medium | `src/services/admin-auth.mjs` |
| 7 | **Race conditions in rate limiting** - Non-atomic read-modify-write on loginAttempts could allow bypass | High | `src/services/admin-auth.mjs` |
| 8 | **Fake admin records for unknown emails** - Upsert created inactive admin records for non-existent emails | Medium | `src/services/admin-auth.mjs` |
| 9 | **password.mjs used `globalThis.crypto` fallback** - Confusing and potentially incorrect API resolution | Low | `src/security/password.mjs` |
| 10 | **No automated security tests** - Zero tests for authentication | High | Project root |

## Corrections Made

### 1. CSRF and Origin Protection (src/security/middleware.mjs)

Added:
- `generateCsrfToken()` - Cryptographically secure CSRF token generation
- `signCsrfToken()` - Token signing for integrity
- `validateCsrfToken(token, cookieToken)` - Constant-time CSRF token comparison
- `isOriginTrusted(origin)` - Origin validation against `TRUSTED_ORIGINS` env var
- `buildCsrfCookie()` / `clearCsrfCookie()` - CSRF cookie management
- `withAdminAuth()` now validates CSRF on POST/PUT/PATCH/DELETE and Origin on all requests

Updated Netlify Functions:
- `login.mjs` - Requires `x-csrf-token` header, validates Origin, sets CSRF cookie
- `logout.mjs` - Requires `x-csrf-token` header, validates Origin
- `session.mjs` - Returns CSRF token in response for frontend use

Frontend updates:
- `admin-login.js` - Fetches CSRF token from `/api/admin/session`, sends it in login request
- `admin.js` - Fetches CSRF token, sends it in logout request

### 2. Session Logout Behavior (src/security/session.mjs, src/services/admin-auth.mjs)

- Added `revokeCurrentSession(token)` - Revokes ONLY the session matching the provided token (correct default logout behavior)
- `logoutAdmin()` now calls `revokeCurrentSession()` instead of `revokeAllSessionsForAdmin()`
- `revokeAllSessionsForAdmin()` retained for explicit "logout everywhere" security action
- Login no longer revokes all sessions (multiple legitimate sessions allowed)

### 3. MongoDB TTL Index (src/security/session.mjs)

- Added `ensureSessionIndexes()` creating:
  - TTL index on `expiresAt` (auto-removes expired sessions)
  - Unique index on `tokenHash` (prevents duplicate tokens)
  - Index on `adminId` (efficient admin queries)

### 4. Admin Active Status Check (src/security/session.mjs)

- `validateSession()` now checks that the associated admin account is `isActive: true`
- Deactivated admin sessions are automatically revoked

### 5. Bootstrap Admin (src/services/admin-auth.mjs)

- `ensureBootstrapAdmin()` is now a provisioning function, NOT called on every login
- Added password strength validation (min 12 characters)
- Added `force` option to error if admin already exists
- Added `ensureAdminIndexes()` with unique index on `email`
- Removed from login path—must be called explicitly during setup

### 6. Race Condition Fixes (src/services/admin-auth.mjs)

- `recordFailedAttempt()` uses atomic `findOneAndUpdate` with `$inc`
- Lockout is set atomically when threshold is reached
- Removed upsert of fake admin records for unknown emails
- Unknown email attempts tracked in separate `login_attempts` collection keyed by email hash

### 7. Password Module (src/security/password.mjs)

- Removed confusing `globalThis.crypto` fallback, uses `node:crypto` directly
- Added input validation
- Argon2id parameters: 3 passes, 64 MiB memory, 4 parallelism, 32-byte tag

### 8. Netlify Configuration (netlify.toml)

Added security headers:
- `Content-Security-Policy` - Restricts script, style, img, font, connect sources
- `Permissions-Policy` - Disables camera, microphone, geolocation
- `Strict-Transport-Security` - Admin routes only

### 9. Automated Security Tests

Created 38 tests across 3 test files:

| Test File | Tests | Passed | Failed |
|-----------|-------|--------|--------|
| `tests/unit/password.test.mjs` | 15 | 15 | 0 |
| `tests/unit/session.test.mjs` | 14 | 14 | 0 |
| `tests/security/auth.test.mjs` | 9 | 9 | 0 |
| **Total** | **38** | **38** | **0** |

## Files Created

| File | Purpose |
|------|---------|
| `tests/unit/password.test.mjs` | Password hashing/verification unit tests |
| `tests/unit/session.test.mjs` | Session management unit tests (mock DB) |
| `tests/security/auth.test.mjs` | CSRF and Origin validation security tests |
| `docs/PHASE-03-1-AUTHENTICATION-SECURITY-HARDENING.md` | This document |

## Files Modified

| File | Change |
|------|--------|
| `src/security/password.mjs` | Removed `globalThis.crypto` fallback; use `node:crypto` directly; added input validation |
| `src/security/session.mjs` | Added `ensureSessionIndexes()`, admin active check, `revokeCurrentSession()`, TTL index |
| `src/security/middleware.mjs` | Complete rewrite: CSRF tokens, Origin validation, dynamic env reading |
| `src/services/admin-auth.mjs` | Fixed logout behavior, atomic rate limiting, removed bootstrap from login path, unique email index |
| `netlify/functions/admin/login.mjs` | CSRF validation, Origin validation, CSRF cookie, removed bootstrap call |
| `netlify/functions/admin/logout.mjs` | Revokes only current session, CSRF validation, CSRF cookie clearing |
| `netlify/functions/admin/session.mjs` | Returns CSRF token, sets CSRF cookie |
| `site/admin/assets/js/admin-login.js` | Fetches and sends CSRF token with login request |
| `site/admin/assets/js/admin.js` | Fetches and sends CSRF token with logout request |
| `netlify.toml` | Added CSP, Permissions-Policy, HSTS headers |
| `package.json` | Added `test:security` script; updated `test` to include security tests |
| `.env.example` | Added `TRUSTED_ORIGINS`, `SESSION_TTL_MS` variables |
| `README.md` | Updated with CSRF/Origin, session, testing documentation |
| `docs/PHASE-03-ADMINISTRATOR-AUTHENTICATION.md` | Updated to reflect hardened implementation |

## Password Hashing Runtime Compatibility

- **Node.js**: v24.21.0 (confirmed working)
- **Argon2id**: Native via `crypto.argon2Sync("argon2id", {...})`
- **Parameters**: passes=3, memory=64MiB, parallelism=4, tagLength=32
- **Netlify compatibility**: Netlify Functions run Node.js 18+ (Argon2id available since Node 22.12). For Netlify's Node 18 runtime, Argon2id would NOT be available. **Recommendation**: Pin Netlify function runtime to Node 20+ or use bcrypt as fallback for Node 18.

## Session and Logout Behavior

- **Default logout**: Revokes only the current session (`revokeCurrentSession`)
- **Logout everywhere**: `revokeAllSessionsForAdmin()` available as explicit security action
- **Login**: Does NOT revoke existing sessions (multiple legitimate sessions allowed)
- **Session expiration**: TTL index on `expiresAt` (MongoDB automatic cleanup)
- **Session validation**: Checks token hash, expiration, revocation status, AND admin active status
- **Cookie**: `apex_session` with `HttpOnly`, `Secure`, `SameSite=Strict`

## CSRF and Origin Protection Results

| Protection | Status | Details |
|------------|--------|---------|
| CSRF token generation | ✅ | `generateCsrfToken()` using `randomBytes(32)` |
| CSRF token validation | ✅ | `validateCsrfToken()` with constant-time comparison |
| CSRF on state-changing endpoints | ✅ | login, logout require `x-csrf-token` header |
| Origin validation | ✅ | `isOriginTrusted()` against `TRUSTED_ORIGINS` env var |
| Dev mode (no origins configured) | ✅ | All origins allowed when `TRUSTED_ORIGINS` unset |
| Production (origins configured) | ✅ | Only listed origins allowed; null origin rejected |

## Rate-Limiting Verification

| Feature | Status | Details |
|---------|--------|---------|
| Failed attempt counting | ✅ | Atomic `$inc` via `findOneAndUpdate` |
| Account lockout | ✅ | 5 failed attempts → 15-minute lockout |
| Lockout expiration | ✅ | `lockedUntil` timestamp compared at login |
| Unknown-email handling | ✅ | Tracked in separate `login_attempts` collection (no fake admin records) |
| IP-based signals | ⚠️ | IP captured in session metadata but not used for rate limiting (per requirement: IP not treated as identity) |
| Race-condition resistance | ✅ | Atomic MongoDB operations prevent concurrent bypass |
| Shared-IP handling | ✅ | No IP-based blocking; rate limiting is per-account |

## Administrator Provisioning Security

| Check | Status | Details |
|-------|--------|---------|
| Bootstrap on first login | ❌ REMOVED | Now explicit provisioning via `ensureBootstrapAdmin()` |
| Bootstrap credentials exposed | ❌ | Never logged; only used for hash creation |
| Existing admin overwrite | ❌ | `findOne` before `insertOne`; `force` option to error on existing |
| Concurrent bootstrap | ⚠️ | Unique email index prevents duplicates; race window minimized |
| Unique email index | ✅ | `ensureAdminIndexes()` creates unique index |
| Weak password rejection | ✅ | Min 12 characters for bootstrap |
| Bootstrap removal after provisioning | ✅ | Env vars can be unset after initial admin creation |
| Public admin registration | ❌ | Not implemented (per requirement) |

## Frontend Path Verification

All public and admin pages verified for correct dot-relative paths:

| Page | CSS | JS | Navigation |
|------|-----|-----|------------|
| `site/index.html` | ✅ `./assets/css/style.css` | ✅ `./assets/js/script.js` | ✅ Relative |
| `site/about.html` | ✅ `./assets/css/about.css` | ✅ `./assets/js/about.js` | ✅ Relative |
| `site/properties.html` | ✅ `./assets/css/properties.css` | ✅ `./assets/js/properties.js` | ✅ Relative |
| `site/list.html` | ✅ `./assets/css/list.css` | ✅ `./assets/js/list.js` | ✅ Relative |
| `site/contact.html` | ✅ `./assets/css/contact.css` | ✅ `./assets/js/contact.js` | ✅ Relative |
| `site/terms.html` | ✅ `./assets/css/terms.css` | ✅ `./assets/js/terms.js` | ✅ Relative |
| `site/admin/index.html` | ✅ `./assets/css/admin.css` | ✅ `./assets/js/admin.js` | ✅ JS-driven |
| `site/admin/pending.html` | ✅ `./assets/css/pending.css` | ✅ `./assets/js/pending.js` | ✅ Relative |
| `site/admin/login.html` | ✅ `./assets/css/admin.css` | ✅ `./assets/js/admin-login.js` | ✅ Already correct |

No existing frontend functionality was broken.

## Automated Test Counts and Results

| Test Suite | Tests | Passed | Failed |
|------------|-------|--------|--------|
| `tests/unit/password.test.mjs` | 15 | 15 | 0 |
| `tests/unit/session.test.mjs` | 14 | 14 | 0 |
| `tests/security/auth.test.mjs` | 9 | 9 | 0 |
| **Total** | **38** | **38** | **0** |

Commands:
- `npm test` - All tests (38 passed)
- `npm run test:unit` - Unit tests (29 passed)
- `npm run test:security` - Security tests (9 passed)
- `npm run lint` - Passed
- `npm run build` - Passed

## Remaining Risks

1. **Netlify Node 18 runtime**: Argon2id requires Node 22.12+. If Netlify deploys with Node 18, authentication will fail. Must pin runtime to Node 20+ or add bcrypt fallback.

2. **No IP-based rate limiting**: Per the requirement, IP is not used for rate limiting. This means a single attacker can make unlimited login attempts from different accounts without IP-based blocking. Account lockout provides per-account protection only.

3. **No refresh token rotation**: Sessions are not rotated on each request. Session hijacking would remain valid until expiration.

4. **No audit logging**: Admin actions (login, logout, approve, reject) are not logged for security auditing.

5. **Session fixation**: No session ID regeneration on privilege changes (though login creates a new session).

6. **Tests use mock database**: Session tests use in-memory mocks, not a real MongoDB instance. Integration tests against a real database are needed for production confidence.

7. **`TRUSTED_ORIGINS` must be set in production**: Without it, all origins are accepted (dev mode only). Netlify environment variables must be configured.

## Recommended Git Commit Message

```
sec: harden administrator authentication (Phase 03.1)

- Add CSRF token generation, validation, and cookie management
- Add Origin validation against TRUSTED_ORIGINS environment variable
- Fix logout to revoke only current session (not all sessions)
- Add MongoDB TTL index on sessions.expiresAt for automatic cleanup
- Add admin active status check in session validation
- Add unique index on admins.email to prevent duplicate accounts
- Fix rate limiting race conditions with atomic MongoDB operations
- Remove ensureBootstrapAdmin() from login path (explicit provisioning)
- Remove fake admin record creation for unknown emails
- Use node:crypto directly (remove globalThis.crypto fallback)
- Add Content-Security-Policy, Permissions-Policy, HSTS headers
- Add 38 automated security tests (all passing)
- Update netlify.toml, package.json, .env.example, README
```

**Phase 03.1 is complete. Do not proceed to Phase 04 automatically. Wait for approval.**
