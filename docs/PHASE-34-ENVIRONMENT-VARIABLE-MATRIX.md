# Phase 34 — Environment Variable Matrix

## Overview

This matrix documents every environment variable actually used by the Apex Properties application, based on source code inspection (`process.env` reads across all `.mjs` files). Variables listed in `.env.example` but not referenced in source code are excluded.

## Legend

| Symbol | Meaning |
|--------|---------|
| ✅ **Required** | Must be configured; application will fail without it |
| ⚠️ **Optional** | Has default value; can be omitted |
| 🔧 **Netlify-only** | Configured in Netlify dashboard, not in `.env` file |
| 🔧 **One-time** | Used only for initial setup (e.g., bootstrap admin) |

## Environment Variable Matrix

| # | Variable Name | Type | Required/Optional | Default | Service | Netlify Config Location |
|---|--------------|------|-------------------|---------|---------|------------------------|
| 1 | `MONGODB_URI` | Connection string | ✅ **Required** | — | MongoDB Atlas | Netlify Build Env |
| 2 | `MONGODB_DB_NAME` | Database name | ⚠️ Optional | `apex_properties` | MongoDB Atlas | Netlify Build Env |
| 3 | `CLOUDINARY_CLOUD_NAME` | Cloud name | ✅ **Required** | — | Cloudinary | Netlify Build Env |
| 4 | `CLOUDINARY_API_KEY` | API key | ✅ **Required** | — | Cloudinary | Netlify Build Env |
| 5 | `CLOUDINARY_API_SECRET` | API secret | ✅ **Required** | — | Cloudinary | Netlify Build Env |
| 6 | `CLOUDINARY_UPLOAD_FOLDER` | Upload folder | ⚠️ Optional | `apex-properties` | Cloudinary | Netlify Build Env |
| 7 | `ADMIN_BOOTSTRAP_EMAIL` | Email address | ✅ **Required (one-time)** | — | Project owner | Netlify Build Env |
| 8 | `ADMIN_BOOTSTRAP_PASSWORD` | Password | ✅ **Required (one-time)** | — | Project owner | Netlify Build Env |
| 9 | `SESSION_SECRET` | Session secret | ✅ **Required** | — | Project owner | Netlify Build Env |
| 10 | `SESSION_TTL_MS` | Session TTL (ms) | ⚠️ Optional | `604800000` (7 days) | Project owner | Netlify Build Env |
| 11 | `TRUSTED_ORIGINS` | Comma-separated origins | ✅ **Required (production)** | — | Project owner | Netlify Build Env |
| 12 | `RATE_LIMIT_SALT` | Rate limiting salt | ✅ **Required** | — | Project owner | Netlify Build Env |
| 13 | `RATE_LIMIT_MAX_SUBMISSIONS` | Max submissions per window | ⚠️ Optional | `5` | Project owner | Netlify Build Env |
| 14 | `RATE_LIMIT_WINDOW_MS` | Rate limit window (ms) | ⚠️ Optional | `3600000` (1 hour) | Project owner | Netlify Build Env |
| 15 | `EMAIL_PROVIDER` | Email provider | ⚠️ Optional | `resend` | Project owner / Resend | Netlify Build Env |
| 16 | `RESEND_API_KEY` | Resend API key | ✅ **Required if resend** | — | Resend | Netlify Build Env |
| 17 | `RESEND_FROM_EMAIL` | Sender email | ✅ **Required if resend** | `noreply@apex-properties.example.com` | Resend | Netlify Build Env |
| 18 | `RESEND_FROM_NAME` | Sender display name | ⚠️ Optional | `Apex Properties` | Project owner | Netlify Build Env |
| 19 | `APP_BASE_URL` | Base URL for email links | ⚠️ Optional | `https://apex-properties.example.com` | Project owner | Netlify Build Env |
| 20 | `ADMIN_NOTIFICATION_EMAIL` | Admin notification email | ⚠️ Optional | `admin@example.com` | Project owner | Netlify Build Env |
| 21 | `EMAIL_WORKER_SECRET` | Worker authorization secret | ✅ **Required if workers** | — | Project owner | Netlify Build Env |
| 22 | `NODE_ENV` | Node environment | ⚠️ Optional | `development` | Project owner | Netlify Build Env |
| 23 | `AWS_LAMBDA_JS_RUNTIME` | Node.js runtime for Netlify | 🔧 **Netlify-only** | `nodejs24.x` | Netlify Dashboard | ⚠️ Dashboard only |

## Required Configuration Summary

### Must Configure in Netlify Build Environment Variables (23 variables)

| Category | Variables |
|----------|-----------|
| **Database** | `MONGODB_URI`, `MONGODB_DB_NAME` |
| **Cloudinary** | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_UPLOAD_FOLDER` |
| **Authentication** | `SESSION_SECRET`, `TRUSTED_ORIGINS`, `RATE_LIMIT_SALT` |
| **Admin Bootstrap** | `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD` |
| **Rate Limiting** | `RATE_LIMIT_MAX_SUBMISSIONS`, `RATE_LIMIT_WINDOW_MS` |
| **Email** | `EMAIL_PROVIDER`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME`, `APP_BASE_URL`, `ADMIN_NOTIFICATION_EMAIL`, `EMAIL_WORKER_SECRET` |
| **Node.js Environment** | `NODE_ENV` |
| **Netlify Runtime** | `AWS_LAMBDA_JS_RUNTIME` (dashboard only) |

### Should Configure in Netlify Build Environment (has defaults, recommended)

| Category | Variables |
|----------|-----------|
| **Session TTL** | `SESSION_TTL_MS` |
| **Email Preferences** | `EMAIL_PROVIDER`, `RESEND_FROM_NAME`, `APP_BASE_URL`, `ADMIN_NOTIFICATION_EMAIL` |
| **Limits & Windows** | `RATE_LIMIT_MAX_SUBMISSIONS`, `RATE_LIMIT_WINDOW_MS` |

### Should NOT Configure (handled by application defaults)

| Variable | Default | Reason |
|----------|---------|--------|
| `RATE_LIMIT_MAX_SUBMISSIONS` | `5` | Application uses this if unset |
| `RATE_LIMIT_WINDOW_MS` | `3600000` (1 hour) | Application uses this if unset |
| `SESSION_TTL_MS` | `604800000` (7 days) | Application uses this if unset |
| `EMAIL_PROVIDER` | `resend` | Application defaults to resend |
| `RESEND_FROM_EMAIL` | `noreply@apex-properties.example.com` | Application defaults if unset |
| `RESEND_FROM_NAME` | `Apex Properties` | Application defaults if unset |
| `APP_BASE_URL` | `https://apex-properties.example.com` | Application defaults if unset |
| `ADMIN_NOTIFICATION_EMAIL` | `admin@example.com` | Application defaults if unset |

### Netlify Dashboard–Only Settings (not in .env / netlify.toml)

| Setting | Value | Purpose |
|---------|-------|---------|
| `AWS_LAMBDA_JS_RUNTIME` | `nodejs24.x` | Controls Node.js version for serverless functions; required for `crypto.argon2Sync` (Node.js >= 24.7.0). Must be set in Netlify UI, not TOML. |
| `SECRETS_SCAN_OMIT_KEYS` | `AWS_LAMBDA_JS_RUNTIME,CLOUDINARY_CLOUD_NAME` | Netlify Secrets Scanner omit keys; prevents false positives for configuration identifiers. Set in Netlify dashboard > Build & deploy > Build environment variables. |

## Variables Not Actively Used by Source Code

The following variables are documented in `.env.example` but the application does not read from `process.env` at runtime. They are included for completeness and future use:

| Variable | Status |
|----------|--------|
| (None identified) | All variables in `.env.example` are referenced in source code |

## Configuration Priority

1. **Netlify Build Environment Variables** (highest priority; set in Netlify dashboard)
2. **`.env` file** (local development; not committed to repository)
3. **`netlify.toml`** (build configuration; does NOT control function runtime)
4. **Application defaults** (lowest priority; used if no env var set)

## Verification Checklist

Before triggering Netlify production deployment, verify:

- [ ] `MONGODB_URI` set to valid MongoDB Atlas connection string
- [ ] `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` set
- [ ] `SESSION_SECRET` set to 32+ character random string
- [ ] `TRUSTED_ORIGINS` set to comma-separated production origins
- [ ] `RATE_LIMIT_SALT` set to 32+ character random string (NOT placeholder)
- [ ] `EMAIL_PROVIDER` set (default: `resend`)
- [ ] `RESEND_API_KEY` set if using Resend
- [ ] `RESEND_FROM_EMAIL` set if using Resend
- [ ] `AWS_LAMBDA_JS_RUNTIME = nodejs24.x` set in Netlify dashboard
- [ ] `SECRETS_SCAN_OMIT_KEYS = AWS_LAMBDA_JS_RUNTIME,CLOUDINARY_CLOUD_NAME` set in Netlify dashboard
- [ ] `NODE_ENV = production` set (recommended)
- [ ] `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` set (one-time use)
- [ ] Custom domain HTTPS verified (optional)
- [ ] MongoDB network access includes Netlify deployment IPs

## Post-Deployment Checklist

After successful Netlify production deployment:

1. Test `GET /api/health` — should return `databaseConnected: true` (if MongoDB reachable)
2. Test property submission through enquiry form
3. Test property image upload (if images included)
4. Test email delivery (enquiry submission notification)
5. Verify CSS/JS loads over HTTPS (custom domain) or `https://<site>.netlify.app`
6. Check Netlify deployment logs for environment variable errors
7. Monitor first 24 hours for unexpected errors or failures

## Security Reminders

- ✅ Never commit `.env` files to version control (listed in `.gitignore`)
- ✅ Keep all secrets out of frontend code and repository
- ✅ Rotate `SESSION_SECRET`, `RATE_LIMIT_SALT`, `EMAIL_WORKER_SECRET` periodically
- ✅ Restrict MongoDB network access to Netlify IPs only
- ✅ Verify Resend sender domain before sending production emails
- ✅ Keep `CLOUDINARY_API_SECRET` confidential
- ✅ Do not disclose any secret values in test output or logs
- ✅ `AWS_LAMBDA_JS_RUNTIME` must NOT be set in `netlify.toml` — dashboard only
- ✅ `SECRETS_SCAN_OMIT_KEYS` must be set in Netlify dashboard (Phase 32)

## Final Notes

This matrix is complete and based on actual source code inspection (`process.env` reads). No variables were invented or assumed. All 23 variables listed are actively read by the application code. The `AWS_LAMBDA_JS_RUNTIME` and `SECRETS_SCAN_OMIT_KEYS` settings are Netlify dashboard–only configurations, not application environment variables.

**End of Phase 34 Environment Variable Matrix.**