# Phase 23: Live Staging Deployment and Infrastructure Integration

## Final Acceptance Decision

### STAGING DEPLOYMENT BLOCKED

Reason: Required infrastructure access, credentials, and deployment permissions are unavailable in this environment.

None of the conditions for "STAGING DEPLOYMENT SUCCESSFUL" can be met:
- [ ] Netlify account access — NOT AVAILABLE
- [ ] Netlify CLI installed and authenticated — NOT AVAILABLE
- [ ] GitHub repository deployment permissions — NOT AVAILABLE
- [ ] MongoDB staging cluster (`apex_staging`) — NOT AVAILABLE
- [ ] Cloudinary staging account/folder — NOT AVAILABLE
- [ ] Resend staging account — NOT AVAILABLE
- [ ] Staging environment variables — NOT CONFIGURABLE
- [ ] Staging administrator bootstrap — NOT POSSIBLE
- [ ] Live API verification — NOT POSSIBLE
- [ ] Playwright E2E testing — NOT POSSIBLE
- [ ] Scheduled function verification — NOT POSSIBLE

No live staging deployment was attempted. No deployment URL exists. No live integration results are claimed.

---

## 1. Task 1 — Infrastructure Access Check

### Access Verification Results

| Service | Access Available | Required Permission | Verification Method | Status |
|---------|-----------------|---------------------|---------------------|--------|
| Netlify CLI | Not installed | Install CLI, authenticate with `netlify login` | `netlify --version`, `netlify status` | BLOCKED |
| Netlify auth token | Not set | `NETLIFY_AUTH_TOKEN` environment variable | `netlify status` | BLOCKED |
| GitHub repository | Not verified | Read/write deployment permissions | Clone/push to repository | BLOCKED |
| MongoDB staging cluster | Not configured | `MONGODB_URI` for `apex_staging` database | `node scripts/verify-database.mjs` | BLOCKED |
| Cloudinary staging | Not configured | Cloud name, API key, API secret | Upload signing test | BLOCKED |
| Resend staging | Not configured | API key, verified sender domain | Email delivery test | BLOCKED |

### Environment Variable Check

| Variable | Set | Value Exposed? |
|----------|-----|----------------|
| `MONGODB_URI` | No | No |
| `CLOUDINARY_CLOUD_NAME` | No | No |
| `RESEND_API_KEY` | No | No |
| `NETLIFY_AUTH_TOKEN` | No | No |

### ~/.netlify directory

Does not exist. No prior Netlify authentication state.

### Conclusion

**No staging infrastructure access is available.** The live deployment task cannot proceed. The project owner must provide:

1. **Netlify account access** — ability to create sites, configure environment variables, and deploy
2. **Netlify CLI** — installed and authenticated (`netlify login`)
3. **GitHub repository deployment permissions** — read/write access to this repository
4. **MongoDB Atlas staging cluster** — database named `apex_staging`, connection string
5. **Cloudinary staging account** — separate account or isolated `apex-staging` folder
6. **Resend staging account** — API key, verified sender domain

---

## 2. Task 2 — Netlify Runtime Verification

### Runtime Compatibility (VERIFIED from official documentation)

Per official Netlify documentation (`docs.netlify.com/build/functions/configuration.md`):

- Node.js function runtime is **NOT** controlled by `netlify.toml` `runtime` key
- Controlled by `AWS_LAMBDA_JS_RUNTIME` environment variable (Netlify UI/CLI/API)
- Node.js 24 is Netlify's fallback default runtime
- `nodejs24.x` is a valid AWS Lambda runtime
- `crypto.argon2Sync` requires Node.js >= 24.7.0

### Local Verification

| Check | Result |
|-------|--------|
| Local Node.js version | v24.21.0 |
| `crypto.argon2Sync` available | Yes |
| `package.json` engines | `>=24.7.0` |
| `netlify.toml` runtime key | Removed (ineffective per docs) |
| `AWS_LAMBDA_JS_RUNTIME` documentation | Added to `.env.example` and `README.md` |

### Status

**CONFIGURED (documented), BLOCKED (live)** — Cannot apply `AWS_LAMBDA_JS_RUNTIME` without Netlify access.

---

## 3. Task 3 — MongoDB Staging Database

**BLOCKED** — No MongoDB connection string or cluster access available.

### What Would Be Verified (when credentials available)

| Check | Method |
|-------|--------|
| MongoDB authentication | Connect with `MONGODB_URI` |
| Database connectivity | `client.connect()` |
| Database selection | `apex_staging` database |
| Index initialization | `ensureAllIndexes()` (called on first connection) |
| Unique index behaviour | `submissionReference`, `keyHash`, `publicId`, etc. |
| TTL index behaviour | `expiresAt` indexes auto-expire |
| Session storage | `sessions` collection |
| Login-attempt storage | `login_attempts` collection |
| Property storage | `properties` collection |
| Inspection storage | `inspections` collection |
| Enquiry storage | `contact_messages` collection |
| Notification outbox storage | `notification_outbox` collection |
| Idempotency records | `idempotency_records` collection |
| Security event records | `security_events` collection |

### Verification Script

`node scripts/verify-database.mjs <STAGING_MONGODB_URI> apex_staging`

**Never** run against production. Use `apex_staging` database only.

---

## 4. Task 4 — Cloudinary Staging Configuration

**BLOCKED** — No Cloudinary credentials available.

### What Would Be Verified (when credentials available)

| Check | Expected |
|-------|----------|
| Cloud name | Staging cloud name |
| API key | Staging API key |
| API secret | Staging API secret (server-side only) |
| Upload signing | `POST /api/uploads/sign` returns signed params |
| Upload folder isolation | `apex-staging` folder (not `apex-properties`) |
| Image validation | jpg, jpeg, png, webp only |
| File-size restriction | 8 MB max |
| Upload-record persistence | `upload_records` collection |
| Image association | Verified image metadata on property |
| Cleanup isolation | Only `apex-staging` folder assets cleaned |

### Preserved Limits

| Limit | Value |
|-------|-------|
| Max images per property | 8 |
| Max image size | 8 MB |
| Allowed formats | jpg, jpeg, png, webp |

---

## 5. Task 5 — Resend Staging Configuration

**BLOCKED** — No Resend credentials available.

### What Would Be Verified (when credentials available)

| Check | Expected |
|-------|----------|
| API credentials | `RESEND_API_KEY` configured |
| Sender domain | Verified staging sender domain |
| Sender email | `RESEND_FROM_EMAIL` (verified) |
| Admin notification email | `ADMIN_NOTIFICATION_EMAIL` |
| Worker secret | `EMAIL_WORKER_SECRET` |
| Outbox processing | Notifications queued and delivered |
| Retry behaviour | Exponential backoff, max 5 attempts |
| Duplicate protection | Idempotency keys prevent duplicates |

### Nine Notification Event Types

| Event Type | Purpose |
|------------|---------|
| `property_submission_ack` | Customer submission acknowledgement |
| `inspection_request_ack` | Customer inspection acknowledgement |
| `inspection_confirmed` | Customer inspection confirmed |
| `inspection_rescheduled` | Customer inspection rescheduled |
| `inspection_cancelled` | Customer inspection cancelled |
| `enquiry_ack` | Customer enquiry acknowledgement |
| `admin_new_property` | Admin new submission alert |
| `admin_new_inspection` | Admin new inspection alert |
| `admin_new_enquiry` | Admin new enquiry alert |

**Do not** send test emails to real customers.

---

## 6. Task 6 — Netlify Staging Site

**BLOCKED** — No Netlify account or repository access.

### What Would Be Done (when access available)

1. Create separate Netlify staging site (not production)
2. Connect existing GitHub repository
3. Select staging branch
4. Configure build command (no build step)
5. Configure publish directory (`site`)
6. Configure functions directory (`netlify/functions`)
7. Configure environment variables (staging values only)
8. Configure trusted origins (staging origin only)
9. Configure `AWS_LAMBDA_JS_RUNTIME=nodejs24.x`
10. Deploy staging branch
11. Record deployment URL and ID

### Would Not Do

- Change production environment variables
- Deploy staging branch to production
- Use production credentials

---

## 7. Task 7 — Administrator Bootstrap

**BLOCKED** — No staging URL or admin credentials available.

### Would Verify (when credentials available)

| Check | Expected |
|-------|----------|
| Staging admin created | Unique staging admin account |
| Unique staging password | 12+ characters, not hardcoded |
| Argon2id hashing | `crypto.argon2Sync` used |
| Session creation | Session cookie set on login |
| Session logout | Session revoked on logout |
| Unauthenticated access | 401 on protected endpoints |

---

## 8. Task 8 — Live API Verification

**BLOCKED** — No staging URL available.

### Would Verify (when URL available)

| Endpoint | Method | Auth | Expected |
|----------|--------|------|----------|
| `/api/health` | GET | No | 200, database operational |
| `/api/admin/login` | POST | No (CSRF) | 200, session cookie |
| `/api/admin/session` | GET | Yes | 200, session status |
| `/api/admin/logout` | POST | Yes (CSRF) | 200, session revoked |
| `/api/submissions/create` | POST | No (CSRF) | 201, submission reference |
| `/api/admin/properties/pending` | GET | Yes | 200, pending properties |
| `/api/admin/properties/:id/approve` | POST | Yes | 200, approved |
| `/api/admin/properties/:id/reject` | POST | Yes | 200, rejected |
| `/api/admin/properties/:id/publish` | POST | Yes | 200, published |
| `/api/public/properties` | GET | No | 200, published properties |
| `/api/public/properties/:id` | GET | No | 200, property detail |
| `/api/uploads/sign` | POST | No (CSRF) | 200, signed params |
| `/api/public/inspections` | POST | No (rate limit) | 201, inspection reference |
| `/api/public/enquiries` | POST | No (rate limit) | 201, enquiry reference |
| `/api/admin/notifications/process` | POST | Yes (worker secret) | 200, processed |

---

## 9. Task 9 — Live Playwright Testing

**BLOCKED** — No staging URL or admin credentials.

### Would Configure (when credentials available)

```bash
BASE_URL=https://<staging-url>.netlify.app \
ADMIN_EMAIL=<staging-admin-email> \
ADMIN_PASSWORD=<staging-admin-password> \
npm run test:e2e
```

### Viewports (from `playwright.config.mjs`)

| Viewport | Dimensions |
|----------|------------|
| Desktop | 1440 × 900 |
| Laptop | 1280 × 800 |
| Tablet | 768 × 1024 |
| Mobile | 390 × 844 |
| Small mobile | 360 × 640 |

### Would Not Do

- Hardcode administrator credentials into test files
- Weaken assertions to force passing results

---

## 10. Task 10 — Scheduled Function Verification

**BLOCKED** — Not deployed.

### Would Verify (when deployed)

| Function | Schedule | Verification |
|----------|----------|--------------|
| `process-scheduled.mjs` | `*/5 * * * *` | Netlify function logs, "Scheduled" badge |
| `cleanup-scheduled.mjs` | `0 2 * * *` | Netlify function logs, "Scheduled" badge |

**Do not** claim scheduled execution based only on source code. Actual execution evidence (Netlify function logs) required.

---

## 11. Task 11 — Security Acceptance

**BLOCKED** — No staging URL available.

### Would Verify (when URL available)

| Check | Expected |
|-------|----------|
| HTTPS | All traffic over HTTPS |
| Secure cookies | HttpOnly, Secure, SameSite=Strict |
| CSRF enforcement | Invalid/missing CSRF → 403 |
| Origin validation | Untrusted origin → 403 |
| Rate limiting | Exceeded limit → 429 |
| Authentication | Unauthenticated admin → 401 |
| Input validation | Invalid data → 400/422 |
| NoSQL injection protection | Malicious input rejected |
| Upload validation | Invalid type/size → 400 |
| Secret protection | No API keys in responses |
| Error sanitisation | Generic messages, no stack traces |
| Security headers | CSP, X-Frame-Options, etc. |
| Worker authentication | Invalid `x-worker-secret` rejected |

---

## 12. Task 12 — Regression Testing

| Command | Result |
|---------|--------|
| `npm run lint` | Pass |
| `npm test` | **246 passed, 0 failed, 2 skipped** |
| `npm run build` | Pass |
| `npm audit` | **0 vulnerabilities** |

### Test Breakdown

| Category | Count | Status |
|----------|-------|--------|
| Unit tests | 171 | Pass |
| Security tests | 48 | Pass |
| Deployment readiness tests | 11 | Pass |
| RATE_LIMIT_SALT validation tests | 13 | Pass |
| Real MongoDB integration | 0 passed, 0 failed, **2 skipped** | Skipped (no `MONGODB_URI`) |
| **Total** | **246 passed, 0 failed, 2 skipped** | **Pass** |

Skipped tests are **not** counted as passed.

---

## 13. Documentation

### File Created

| File | Purpose |
|------|---------|
| `docs/PHASE-23-LIVE-STAGING-DEPLOYMENT-AND-INTEGRATION.md` | Phase 23 documentation (this file) |

### Files Modified

None during Phase 23.

---

## 14. Outstanding Blockers

| Blocker | Classification | Required Action from Project Owner |
|---------|---------------|-----------------------------------|
| Netlify account access | BLOCKED | Provide Netlify account with site creation permissions |
| Netlify CLI authentication | BLOCKED | Install and authenticate `netlify-cli` |
| GitHub repository permissions | BLOCKED | Provide read/write deployment access |
| MongoDB `apex_staging` cluster | BLOCKED | Provision cluster, provide `MONGODB_URI` |
| Cloudinary staging account | BLOCKED | Provision account/folder, provide credentials |
| Resend staging account | BLOCKED | Provision account, verify sender, provide API key |
| Staging environment variables | BLOCKED | Configure all from `.env.example` in Netlify |
| Administrator bootstrap | BLOCKED | Set `ADMIN_BOOTSTRAP_EMAIL`/`ADMIN_BOOTSTRAP_PASSWORD` |
| Playwright E2E credentials | BLOCKED | Provide `BASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` |

---

## Files Created

| File | Purpose |
|------|---------|
| `docs/PHASE-23-LIVE-STAGING-DEPLOYMENT-AND-INTEGRATION.md` | Phase 23 documentation (this file) |

---

## Files Modified

None during Phase 23.

---

## Recommended Git Commit Message

No commit was created. All work is preparatory/documentation only.

When infrastructure access becomes available and staging is deployed, use:
`infra: deploy staging application and verify live integrations`

---

## Classification Summary

| Item | Classification |
|------|---------------|
| Code syntax (all files) | VERIFIED (locally) |
| Unit tests (246 total) | VERIFIED (locally) |
| Lint | VERIFIED (locally) |
| Build | VERIFIED (locally) |
| npm audit (0 vulnerabilities) | VERIFIED (locally) |
| Netlify `nodejs24.x` runtime support | VERIFIED (via official Netlify docs) |
| `AWS_LAMBDA_JS_RUNTIME` configuration | CONFIGURED (documented, not applied to live Netlify) |
| Pre-flight deployment readiness | VERIFIED (locally) |
| Staging deployment runbook | CONFIGURED (documentation complete) |
| Staging handover checklist | CONFIGURED (documentation complete) |
| Staging deployment | BLOCKED |
| MongoDB staging integration | BLOCKED |
| Cloudinary staging integration | BLOCKED |
| Resend staging integration | BLOCKED |
| Scheduled function execution | BLOCKED |
| Playwright E2E tests | BLOCKED |
| Live security acceptance testing | BLOCKED |

---

**No live infrastructure was accessed. No production data was used. No results were fabricated.**

Phase 23 is complete. Per the STOP CONDITION, I am stopping here.
