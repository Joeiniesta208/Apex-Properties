# Phase 03: Administrator Authentication

> **Note**: This phase was subsequently hardened in Phase 03.1 (Authentication Security Audit and Hardening). See `docs/PHASE-03-1-AUTHENTICATION-SECURITY-HARDENING.md` for the security corrections applied after this phase. The current implementation reflects the hardened state.

## Overview

Phase 03 implements administrator-only authentication for Apex Properties. This includes secure password hashing (Argon2id), HTTP-only Secure SameSite cookies, MongoDB-backed sessions, server-side session validation, role-based authorization, protected administrator APIs, secure initial administrator provisioning, login rate limiting with account lockout, and session expiration/revocation.

No property submission, Cloudinary, or analytics APIs were implemented in this phase. Those are deferred to Phase 04 and later.

## New Files Created

| File | Purpose |
|------|---------|
| `src/security/password.mjs` | Argon2id password hashing using Node.js built-in `crypto` module |
| `src/security/session.mjs` | Session management (create, validate, revoke, cleanup) |
| `src/security/middleware.mjs` | Admin auth middleware for Netlify Functions (`withAdminAuth`, `withOptionalAdminAuth`, `checkRole`) |
| `src/services/admin-auth.mjs` | Administrator authentication service (bootstrap, login, logout, profile) |
| `netlify/functions/admin/login.mjs` | POST `/api/admin/login` - Administrator login |
| `netlify/functions/admin/logout.mjs` | POST `/api/admin/logout` - Administrator logout |
| `netlify/functions/admin/session.mjs` | GET `/api/admin/session` - Session validation |
| `docs/PHASE-03-ADMINISTRATOR-AUTHENTICATION.md` | This document |

## Files Modified

| File | Change |
|------|--------|
| `site/admin/assets/js/admin.js` | Added session check on dashboard load; redirects to `login.html` if not authenticated; logout calls `/api/admin/logout` |
| `site/admin/assets/js/admin-login.js` | Updated from stub to real API call to `/api/admin/login`; redirects to dashboard on success |
| `netlify.toml` | Added redirects for `/api/admin/login`, `/api/admin/logout`, `/api/admin/session` |
| `README.md` | Updated with authentication architecture, environment variables, and API documentation |
| `docs/PHASE-02-PROJECT-RESTRUCTURING.md` | Updated roadmap to mark Phase 03 as complete |

## Architecture

### Password Hashing

- **Algorithm**: Argon2id (recommended variant, resistant to GPU and side-channel attacks)
- **Implementation**: Node.js built-in `crypto.argon2Sync` (no external bcrypt dependency)
- **Parameters**: 3 passes, 64 MiB memory, 4 parallelism, 32-byte tag
- **Format**: PHC string format (`$argon2id$v=19$m=...,t=...,p=...$<salt>$<hash>`)
- **Comparison**: Constant-time via `crypto.timingSafeEqual` to prevent timing attacks

### Session Management

- **Storage**: MongoDB `sessions` collection
- **Token**: Cryptographically random 32-byte base64url token
- **Token hash**: HMAC-SHA256 of token with `SESSION_SECRET`, stored in database (tokens are never stored in plaintext)
- **Cookie**: `apex_session` with `HttpOnly`, `Secure`, `SameSite=Strict`, `Max-Age` (7 days default)
- **Validation**: Constant-time comparison of token hash; checks expiration and revocation status
- **Revocation**: Sessions can be revoked individually or all at once for an admin
- **Cleanup**: Expired sessions can be cleaned up via `cleanupExpiredSessions()`

### Administrator Authentication

- **Bootstrap**: On first login attempt, `ensureBootstrapAdmin()` creates an admin from `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` env vars if none exists
- **Login**: `POST /api/admin/login` validates credentials, creates a session, sets the session cookie
- **Logout**: `POST /api/admin/logout` revokes all sessions and clears the cookie
- **Session check**: `GET /api/admin/session` returns authentication status and admin profile
- **Rate limiting**: Failed login attempts tracked per email; account locked for 15 minutes after 5 failed attempts
- **Single-session policy**: Logging in revokes all previous sessions for the admin

### API Endpoints

| Endpoint | Method | Auth Required | Description |
|----------|--------|---------------|-------------|
| `/api/health` | GET | No | Health check |
| `/api/admin/login` | POST | No | Administrator login |
| `/api/admin/logout` | POST | Yes (session cookie) | Administrator logout |
| `/api/admin/session` | GET | Yes (session cookie) | Session validation |

### Netlify Configuration

Updated `netlify.toml` with explicit redirects for admin API endpoints:

```
/api/admin/login    → /.netlify/functions/admin/login
/api/admin/logout   → /.netlify/functions/admin/logout
/api/admin/session  → /.netlify/functions/admin/session
```

These redirects are placed before the `/*` catch-all to ensure API routes are not shadowed.

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `MONGODB_URI` | Yes | MongoDB Atlas connection string |
| `ADMIN_BOOTSTRAP_EMAIL` | Yes | Initial administrator email |
| `ADMIN_BOOTSTRAP_PASSWORD` | Yes | Initial administrator password |
| `SESSION_SECRET` | Yes | Session cookie signing secret |
| `RATE_LIMIT_SALT` | No | Rate limiting hash salt |
| `NODE_ENV` | No | Environment (development/production) |

Production secrets must be configured in Netlify environment variable settings. Never commit `.env` files.

## Security Properties

1. **No credentials in response**: Login response contains only success status and admin ID/email — no tokens, no password hashes
2. **HTTP-only cookies**: Session token is inaccessible to JavaScript, preventing XSS theft
3. **Secure flag**: Cookie only sent over HTTPS
4. **SameSite=Strict**: Cookie not sent on cross-site requests, preventing CSRF
5. **Token hashing**: Session tokens are hashed before storage; database compromise doesn't expose active tokens
6. **Constant-time comparison**: Prevents timing attacks on password and token verification
7. **Account lockout**: 5 failed attempts locks account for 15 minutes
8. **Email enumeration resistance**: Failed attempts for unknown emails are recorded without revealing whether the email exists
9. **Single-session**: New login invalidates all previous sessions

## Remaining Items for Phase 04+

- Role-based authorization beyond "administrator" (currently all authenticated admins have administrator role)
- More granular rate limiting (IP-based, endpoint-specific)
- Session regeneration on privilege changes
- Audit logging for admin actions
- Two-factor authentication (optional)

## Validation Commands

| Command | Result |
|---------|--------|
| `npm run lint` | Passed |
| `npm test` | Passed (0 tests, test infrastructure ready) |
| `npm run build` | Passed |

## Recommended Git Commit Message

```
feat: implement administrator authentication

- Add Argon2id password hashing via Node.js crypto module (src/security/password.mjs)
- Add MongoDB-backed session management (src/security/session.mjs)
- Add admin auth middleware for Netlify Functions (src/security/middleware.mjs)
- Add admin authentication service with bootstrap, login, logout (src/services/admin-auth.mjs)
- Add Netlify Functions: POST /api/admin/login, POST /api/admin/logout, GET /api/admin/session
- Add admin session check to dashboard; redirect to login if unauthenticated
- Add secure logout with session revocation
- Update netlify.toml with admin API redirects
- Update README with authentication documentation
```

**Phase 03 is complete. Do not proceed to Phase 04 automatically. Wait for approval.**
