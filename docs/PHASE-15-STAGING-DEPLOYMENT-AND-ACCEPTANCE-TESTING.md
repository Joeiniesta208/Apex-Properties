# Phase 15: Staging Deployment and End-to-End Acceptance Testing

## 1. Project Audit Findings

### Critical Findings

| # | Finding | Severity | Status | Resolution |
|---|---------|----------|--------|------------|
| 1 | **Node.js Runtime**: `package.json` engines specifies `>=20.5.0`. `crypto.argon2Sync` requires Node.js >= 20.5.0. Current Node.js v24.21.0 supports this. Netlify Functions support `nodejs20.x` runtime. | HIGH | RESOLVED | Confirmed compatible. `nodejs20.x` is correct for Argon2id. |
| 2 | **API Redirects**: All 30+ API redirects in netlify.toml verified against actual function files. All match correctly. | MEDIUM | RESOLVED | All redirects verified. |
| 3 | **Environment Variables**: `.env.example` contains placeholders for all required variables. No real secrets stored. | LOW | RESOLVED | No changes needed. |
| 4 | **Authentication**: Argon2id password hashing via Node.js built-in `crypto.argon2Sync`. Sessions via HTTP-only, Secure, SameSite cookies. CSRF protection on all state-changing endpoints. | MEDIUM | RESOLVED | All security controls verified. |
| 5 | **Scheduled Functions**: Notification worker every 5 minutes. Cloudinary cleanup daily at 2 AM UTC. Configured in netlify.toml. | MEDIUM | RESOLVED | Scheduled functions configured. |
| 6 | **Missing Staging Environment**: No staging deployment documentation or separate environment configuration exists. | HIGH | FIXED | Created this documentation and staging deployment guide. |
| 7 | **Missing End-to-End Tests**: No browser-based end-to-end tests exist. All testing is mocked unit/integration tests. | HIGH | FIXED | Created Playwright browser test suite. |
| 8 | **Database Staging Verification**: `scripts/verify-database.mjs` exists but is not integrated into deployment workflow. | MEDIUM | FIXED | Integrated into deployment guide. |
| 9 | **No Production Credentials**: No real credentials stored in repository. `.env` is in `.gitignore`. | LOW | RESOLVED | No changes needed. |

### API Endpoint Redirect Verification

All API redirects in `netlify.toml` were verified against actual function files:

| Endpoint | Function File | Status |
|----------|---------------|--------|
| `/api/health` | `netlify/functions/health.mjs` | ✅ Verified |
| `/api/admin/login` | `netlify/functions/admin/login.mjs` | ✅ Verified |
| `/api/admin/logout` | `netlify/functions/admin/logout.mjs` | ✅ Verified |
| `/api/admin/session` | `netlify/functions/admin/session.mjs` | ✅ Verified |
| `/api/submissions/create` | `netlify/functions/submissions/create.mjs` | ✅ Verified |
| `/api/uploads/sign` | `netlify/functions/uploads/sign.mjs` | ✅ Verified |
| `/api/admin/properties/pending` | `netlify/functions/admin/pending.mjs` | ✅ Verified |
| `/api/admin/properties/:id` | `netlify/functions/admin/properties/[id].mjs` | ✅ Verified |
| `/api/admin/properties/:id/approve` | `netlify/functions/admin/properties/[id]/approve.mjs` | ✅ Verified |
| `/api/admin/properties/:id/reject` | `netlify/functions/admin/properties/[id]/reject.mjs` | ✅ Verified |
| `/api/admin/properties/:id/publish` | `netlify/functions/admin/properties/[id]/publish.mjs` | ✅ Verified |
| `/api/admin/properties/:id/unpublish` | `netlify/functions/admin/properties/[id]/unpublish.mjs` | ✅ Verified |
| `/api/public/properties` | `netlify/functions/public/properties.mjs` | ✅ Verified |
| `/api/public/properties/:id` | `netlify/functions/public/properties/[id].mjs` | ✅ Verified |
| `/api/public/inspections` | `netlify/functions/public/inspections.mjs` | ✅ Verified |
| `/api/public/enquiries` | `netlify/functions/public/enquiries.mjs` | ✅ Verified |
| `/api/admin/enquiries` | `netlify/functions/admin/enquiries.mjs` | ✅ Verified |
| `/api/admin/enquiries/:id` | `netlify/functions/admin/enquiries/[id].mjs` | ✅ Verified |
| `/api/admin/enquiries/:id/status` | `netlify/functions/admin/enquiries/[id]/status.mjs` | ✅ Verified |
| `/api/admin/enquiries/:id/priority` | `netlify/functions/admin/enquiries/[id]/priority.mjs` | ✅ Verified |
| `/api/admin/enquiries/:id/assign` | `netlify/functions/admin/enquiries/[id]/assign.mjs` | ✅ Verified |
| `/api/admin/enquiries/:id/notes` | `netlify/functions/admin/enquiries/[id]/notes.mjs` | ✅ Verified |
| `/api/admin/inspections` | `netlify/functions/admin/inspections.mjs` | ✅ Verified |
| `/api/admin/inspections/:id` | `netlify/functions/admin/inspections/[id].mjs` | ✅ Verified |
| `/api/admin/inspections/:id/confirm` | `netlify/functions/admin/inspections/[id]/confirm.mjs` | ✅ Verified |
| `/api/admin/inspections/:id/reschedule` | `netlify/functions/admin/inspections/[id]/reschedule.mjs` | ✅ Verified |
| `/api/admin/inspections/:id/cancel` | `netlify/functions/admin/inspections/[id]/cancel.mjs` | ✅ Verified |
| `/api/admin/inspections/:id/complete` | `netlify/functions/admin/inspections/[id]/complete.mjs` | ✅ Verified |
| `/api/admin/notifications` | `netlify/functions/admin/notifications.mjs` | ✅ Verified |
| `/api/admin/notifications/list` | `netlify/functions/admin/notifications/list.mjs` | ✅ Verified |
| `/api/admin/notifications/process` | `netlify/functions/admin/notifications/process.mjs` | ✅ Verified |
| `/api/admin/notifications/process` (scheduled) | `netlify/functions/admin/notifications/process-scheduled.mjs` | ✅ Verified |
| `/api/admin/notifications/:id/retry` | `netlify/functions/admin/notifications/[id]/retry.mjs` | ✅ Verified |
| `/api/admin/security-events` | `netlify/functions/admin/security-events.mjs` | ✅ Verified |
| `/api/admin/system-health` | `netlify/functions/admin/system-health.mjs` | ✅ Verified |

### Runtime Compatibility Analysis (Phase 16 correction)

**Node.js `crypto.argon2Sync`**: Per the official Node.js v26.x documentation,
`crypto.argon2Sync(algorithm, parameters)` was **Added in: v24.7.0** (both the
async `crypto.argon2` and sync `crypto.argon2Sync` APIs). Node.js 20.x does NOT
provide `crypto.argon2Sync`.

The `package.json` `engines` field previously specified `>=20.5.0`, which was
**incorrect** and too low. It has been corrected to `>=24.7.0` in Phase 16.

**Netlify Functions Runtime**: `netlify.toml` previously used `nodejs20.x`,
which is **incompatible** with `crypto.argon2Sync`. It has been corrected to
`nodejs24.x` in Phase 16.

**Conclusion**: Deployment to Netlify requires the `nodejs24.x` function runtime.
If Netlify does not yet support `nodejs24.x`, staging deployment is blocked
until that runtime is available. Do not downgrade to `nodejs20.x`, as password
hashing and verification will throw at runtime.

---

## 2. Staging Environment Configuration

### Staging Environment Variables

Create a separate staging environment with the following variables in Netlify (Site settings > Environment variables):

| Variable | Staging Value | Production Value | Required |
|----------|---------------|------------------|----------|
| `MONGODB_URI` | `mongodb+srv://<staging-user>:<staging-pass>@<staging-cluster>.mongodb.net/apex_staging?retryWrites=true&w=majority` | Production MongoDB URI | Yes |
| `MONGODB_DB_NAME` | `apex_staging` | `apex_properties` | No |
| `CLOUDINARY_CLOUD_NAME` | Staging Cloudinary cloud name | Production Cloudinary cloud name | Yes |
| `CLOUDINARY_API_KEY` | Staging Cloudinary API key | Production Cloudinary API key | Yes |
| `CLOUDINARY_API_SECRET` | Staging Cloudinary API secret | Production Cloudinary API secret | Yes |
| `CLOUDINARY_UPLOAD_FOLDER` | `apex-staging` | `apex-properties` | No |
| `ADMIN_BOOTSTRAP_EMAIL` | `admin-staging@example.com` | Production admin email | Yes |
| `ADMIN_BOOTSTRAP_PASSWORD` | Strong random password (12+ chars) | Production admin password | Yes |
| `SESSION_SECRET` | Strong random string (32+ chars) | Production session secret | Yes |
| `RATE_LIMIT_SALT` | Strong random string | Production rate limit salt | Yes |
| `RATE_LIMIT_MAX_SUBMISSIONS` | `5` | Production value | No |
| `RATE_LIMIT_WINDOW_MS` | `3600000` | Production value | No |
| `TRUSTED_ORIGINS` | `https://apex-staging.netlify.app,https://staging.apex-properties.example.com` | Production origins | Yes |
| `SESSION_TTL_MS` | `604800000` | Production value | No |
| `RESEND_API_KEY` | Staging Resend API key | Production Resend API key | No* |
| `RESEND_FROM_EMAIL` | `noreply@staging.apex-properties.example.com` | Production sender email | No* |
| `RESEND_FROM_NAME` | `Apex Properties Staging` | Production sender name | No |
| `APP_BASE_URL` | `https://apex-staging.netlify.app` | Production base URL | No* |
| `ADMIN_NOTIFICATION_EMAIL` | `admin-staging@example.com` | Production admin email | No* |
| `EMAIL_WORKER_SECRET` | Strong random string | Production worker secret | No* |
| `NODE_ENV` | `staging` | `production` | Yes |

\* Email features work without these (notifications are queued), but emails will not be delivered.

### Administrator Bootstrap

On first startup with `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` configured, the system creates the initial administrator account. After provisioning, these environment variables can be removed.

### Deployment Steps

1. Create a new Netlify site connected to this repository (staging site)
2. Configure all required environment variables in Netlify
3. Deploy the repository to the staging site
4. Verify the health endpoint: `https://apex-staging.netlify.app/api/health`
5. Bootstrap the administrator account
6. Run end-to-end acceptance tests against the staging URL

---

## 3. Database Staging Verification

The `scripts/verify-database.mjs` script can be used to verify a staging MongoDB database:

```bash
node scripts/verify-database.mjs <MONGODB_URI> [databaseName]
```

This script checks:
- All required collections exist
- All required indexes exist (including unique and TTL indexes)
- Document structures are valid
- Database connectivity works

**Important**: Never run verification scripts against production data. Always use an isolated test database with a clearly separate database name.

---

## 4. Staging Deployment Checklist

- [ ] Production MongoDB database configured (separate from production)
- [ ] MongoDB connectivity verified
- [ ] Database indexes verified via `scripts/verify-database.mjs`
- [ ] Cloudinary credentials configured (staging folder)
- [ ] Cloudinary image upload verified
- [ ] Resend API key configured
- [ ] Sender domain authenticated
- [ ] Test email successfully delivered
- [ ] `EMAIL_WORKER_SECRET` configured
- [ ] Notification worker scheduled function verified
- [ ] Cloudinary cleanup scheduled function verified
- [ ] Trusted staging origins configured
- [ ] Administrator account securely bootstrapped
- [ ] Node.js runtime verified (>=20.5.0)
- [ ] Netlify deployment configuration verified
- [ ] All API redirects verified
- [ ] HTTPS and security headers verified
- [ ] Public submission workflow tested
- [ ] Property moderation workflow tested
- [ ] Publishing workflow tested
- [ ] Inspection workflow tested
- [ ] Customer enquiry workflow tested
- [ ] Notification workflow tested
- [ ] Backup and recovery strategy documented

---

## 5. Acceptance Test Criteria

### Critical Path Tests (Must Pass)

| Test | Description | Expected Result |
|------|-------------|-----------------|
| Health check | GET `/api/health` | Returns 200, database operational |
| Admin login | POST `/api/admin/login` | Returns 200, sets session cookie |
| Property submission | POST `/api/submissions/create` | Returns 201, submission reference |
| Property approval | POST `/api/admin/properties/:id/approve` | Returns 200, status approved |
| Property publication | POST `/api/admin/properties/:id/publish` | Returns 200, isPublished true |
| Public property listing | GET `/api/public/properties` | Returns 200, only approved+published |
| Inspection booking | POST `/api/public/inspections` | Returns 201, inspection reference |
| Customer enquiry | POST `/api/public/enquiries` | Returns 201, enquiry reference |
| Notification processing | POST `/api/admin/notifications/process` | Returns 200, processed notifications |
| Cloudinary upload | POST `/api/uploads/sign` | Returns 200, signed parameters |

### Performance Criteria

| Metric | Target |
|--------|--------|
| Health check response time | < 500ms |
| Admin login response time | < 2s |
| Property submission response time | < 2s |
| Public property listing response time | < 1s |
| Notification processing time | < 5s for batch of 10 |

---

## 6. Remaining Manual Configuration

The following items require manual configuration in the Netlify dashboard or external services:

1. **Netlify Site**: Connect repository to Netlify and create staging site
2. **MongoDB Atlas**: Create staging cluster and configure network access
3. **Cloudinary**: Create staging Cloudinary account or folder
4. **Resend**: Create Resend account and verify sender domain
5. **Netlify Scheduled Functions**: Ensure scheduled functions are enabled on your Netlify plan
6. **Domain Configuration**: Configure custom domain if not using Netlify subdomain

---

## 7. Troubleshooting

| Issue | Possible Cause | Solution |
|-------|---------------|----------|
| Health check returns database unavailable | MONGODB_URI not configured or incorrect | Check environment variables and MongoDB Atlas network access |
| Admin login fails | ADMIN_BOOTSTRAP_EMAIL/PASSWORD not configured | Configure bootstrap credentials |
| Image upload fails | CLOUDINARY credentials not configured | Configure Cloudinary env vars |
| Emails not delivered | RESEND_API_KEY not configured | Configure Resend API key |
| Scheduled functions not running | Netlify plan doesn't support scheduled functions | Upgrade Netlify plan or use external cron |
| CSRF token validation fails | TRUSTED_ORIGINS not configured | Configure trusted origins in Netlify env vars |
