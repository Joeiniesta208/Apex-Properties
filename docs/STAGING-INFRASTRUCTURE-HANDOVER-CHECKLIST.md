# Staging Infrastructure Handover Checklist — Apex Properties

## Purpose

This checklist is for the infrastructure owner responsible for provisioning
and verifying the Apex Properties staging environment. Each item includes the
responsible party, required action, evidence required, and completion status.

**Never** use production credentials for staging. Staging must use isolated
resources with staging-only credentials.

## Instructions

- Mark each item as "Complete", "In Progress", or "Blocked".
- Record evidence (URLs, deployment IDs, screenshot references, etc.) where
  applicable.
- Do not fill in names, credentials, or secret values that have not been
  supplied.
- All items must be "Complete" before staging acceptance testing begins.

---

## 1. Netlify Account and Repository Access

| # | Item | Responsible Party | Required Action | Evidence Required | Status |
|---|------|-------------------|-----------------|-------------------|--------|
| 1.1 | Netlify account access | Infrastructure owner | Log in to Netlify, confirm ability to create sites | Netlify dashboard URL | [ ] |
| 1.2 | Repository access | Infrastructure owner | Confirm read/write access to the Apex Properties repository | Repository URL | [ ] |
| 1.3 | Staging site created | Infrastructure owner | Create separate Netlify site (not production) | Site name / URL | [ ] |
| 1.4 | Repository connected | Infrastructure owner | Connect repository to staging site, select staging branch | Connected branch name | [ ] |

## 2. Runtime Configuration

| # | Item | Responsible Party | Required Action | Evidence Required | Status |
|---|------|-------------------|-----------------|-------------------|--------|
| 2.1 | Node.js function runtime | Infrastructure owner | Set `AWS_LAMBDA_JS_RUNTIME=nodejs24.x` in Netlify environment variables | Environment variable present in Netlify UI | [ ] |
| 2.2 | Build directory | Infrastructure owner | Confirm build command and publish directory = `site` | Build settings screenshot | [ ] |
| 2.3 | Functions directory | Infrastructure owner | Confirm functions directory = `netlify/functions` | Build settings screenshot | [ ] |

## 3. MongoDB Staging

| # | Item | Responsible Party | Required Action | Evidence Required | Status |
|---|------|-------------------|-----------------|-------------------|--------|
| 3.1 | Staging cluster | Database admin | Provision MongoDB Atlas cluster for staging | Cluster name | [ ] |
| 3.2 | Staging database | Database admin | Create database named `apex_staging` | Database name | [ ] |
| 3.3 | Connection string | Database admin | Generate `MONGODB_URI` for `apex_staging` | Connection string (stored securely, not in this doc) | [ ] |
| 3.4 | Network access | Database admin | Configure network access for Netlify outbound IPs | IP allowlist entry | [ ] |
| 3.5 | Database user | Database admin | Create user with read/write access to `apex_staging` | Username (no password) | [ ] |

## 4. Cloudinary Staging

| # | Item | Responsible Party | Required Action | Evidence Required | Status |
|---|------|-------------------|-----------------|-------------------|--------|
| 4.1 | Staging account | Infrastructure owner | Provision separate Cloudinary account or folder | Account name | [ ] |
| 4.2 | Staging folder | Infrastructure owner | Create/designate folder `apex-staging` | Folder name | [ ] |
| 4.3 | Cloudinary credentials | Infrastructure owner | Obtain cloud name, API key, API secret | Stored securely (not in this doc) | [ ] |

## 5. Resend Staging

| # | Item | Responsible Party | Required Action | Evidence Required | Status |
|---|------|-------------------|-----------------|-------------------|--------|
| 5.1 | Staging account | Infrastructure owner | Provision separate Resend account | Account email | [ ] |
| 5.2 | Sender domain | Infrastructure owner | Verify staging sender domain | Domain name | [ ] |
| 5.3 | Sender email | Infrastructure owner | Verify staging sender email address | Email address | [ ] |
| 5.4 | Resend API key | Infrastructure owner | Obtain staging Resend API key | Stored securely (not in this doc) | [ ] |

## 6. Environment Variable Configuration

| # | Item | Responsible Party | Required Action | Evidence Required | Status |
|---|------|-------------------|-----------------|-------------------|--------|
| 6.1 | All staging env vars | Infrastructure owner | Set all variables from `.env.example` in Netlify (staging values) | Netlify env var list (no values) | [ ] |
| 6.2 | AWS_LAMBDA_JS_RUNTIME | Infrastructure owner | Set to `nodejs24.x` | Environment variable present | [ ] |
| 6.3 | TRUSTED_ORIGINS | Infrastructure owner | Set to staging origin(s) only | Origin value(s) | [ ] |
| 6.4 | No production values | Infrastructure owner | Confirm no production credentials used | Confirmation note | [ ] |

## 7. Administrator Bootstrap

| # | Item | Responsible Party | Required Action | Evidence Required | Status |
|---|------|-------------------|-----------------|-------------------|--------|
| 7.1 | Bootstrap email | Infrastructure owner | Set `ADMIN_BOOTSTRAP_EMAIL` in Netlify | Email address | [ ] |
| 7.2 | Bootstrap password | Infrastructure owner | Set `ADMIN_BOOTSTRAP_PASSWORD` (12+ chars) | Set (value not recorded) | [ ] |
| 7.3 | Account created | Infrastructure owner | Verify admin account exists in MongoDB | Admin record confirmed | [ ] |

## 8. Deployment

| # | Item | Responsible Party | Required Action | Evidence Required | Status |
|---|------|-------------------|-----------------|-------------------|--------|
| 8.1 | Site deployed | Infrastructure owner | Deploy repository to staging site | Deploy ID / timestamp | [ ] |
| 8.2 | Health endpoint | Infrastructure owner | Verify `GET /api/health` returns 200 | Response body (sanitized) | [ ] |
| 8.3 | Database connectivity | Infrastructure owner | Confirm database is operational through health endpoint | Database status | [ ] |

## 9. Database Verification

| # | Item | Responsible Party | Required Action | Evidence Required | Status |
|---|------|-------------------|-----------------|-------------------|--------|
| 9.1 | Collections | Infrastructure owner | Run `node scripts/verify-database.mjs <STAGING_URI> apex_staging` | All collections exist | [ ] |
| 9.2 | Indexes | Infrastructure owner | Confirm all required indexes exist (unique + TTL) | All indexes present | [ ] |
| 9.3 | Document structures | Infrastructure owner | Confirm valid document structures | No structural failures | [ ] |

## 10. Scheduled Functions

| # | Item | Responsible Party | Required Action | Evidence Required | Status |
|---|------|-------------------|-----------------|-------------------|--------|
| 10.1 | Notification worker | Infrastructure owner | Confirm `process-scheduled` deployed with schedule | Function visible in Netlify UI | [ ] |
| 10.2 | Cloudinary cleanup | Infrastructure owner | Confirm `cleanup-scheduled` deployed with schedule | Function visible in Netlify UI | [ ] |
| 10.3 | Execution evidence | Infrastructure owner | Check Netlify function logs for execution | Log entries | [ ] |

## 11. Security Acceptance

| # | Item | Responsible Party | Required Action | Evidence Required | Status |
|---|------|-------------------|-----------------|-------------------|--------|
| 11.1 | HTTPS | Tester | Confirm all traffic over HTTPS | URL uses https:// | [ ] |
| 11.2 | Secure cookies | Tester | Confirm session cookies: HttpOnly, Secure, SameSite=Strict | Browser DevTools | [ ] |
| 11.3 | CSRF protection | Tester | Confirm invalid CSRF → 403 | Test result | [ ] |
| 11.4 | Origin validation | Tester | Confirm untrusted origin → 403 | Test result | [ ] |
| 11.5 | Authentication | Tester | Confirm unauthenticated admin → 401 | Test result | [ ] |
| 11.6 | Error sanitisation | Tester | Confirm no stack traces in error responses | Test result | [ ] |

## 12. End-to-End Acceptance Testing

| # | Item | Responsible Party | Required Action | Evidence Required | Status |
|---|------|-------------------|-----------------|-------------------|--------|
| 12.1 | E2E credentials | Infrastructure owner | Provide `BASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Values (stored securely) | [ ] |
| 12.2 | Playwright tests | Tester | Run `npm run test:e2e` against staging | Test results (pass/fail/skip) | [ ] |
| 12.3 | Desktop results | Tester | Confirm desktop (1440×900) tests pass | Test results | [ ] |
| 12.4 | Mobile results | Tester | Confirm mobile (390×844, 360×640) tests pass | Test results | [ ] |

---

## Sign-off

| Role | Name | Signature | Date |
|------|------|-----------|------|
| Infrastructure Owner | | | |
| Security Reviewer | | | |
| Release Manager | | | |

**All items must be "Complete" before staging is accepted for use.**
