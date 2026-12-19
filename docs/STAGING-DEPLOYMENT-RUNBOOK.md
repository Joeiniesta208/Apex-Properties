# Staging Deployment Runbook — Apex Properties

## Purpose

This runbook provides a step-by-step guide for provisioning and deploying a
separate staging environment for Apex Properties. It is intended for the
infrastructure owner who has access to Netlify, MongoDB Atlas, Cloudinary, and
Resend.

**Never** use production credentials for staging. Staging must use isolated
resources with staging-only credentials.

## Prerequisites

- Netlify account with access to create sites
- GitHub repository access (this repository)
- MongoDB Atlas account (staging cluster)
- Cloudinary account (staging)
- Resend account (staging, with verified sender domain)

---

## Step 1: Create the Netlify Staging Site

1. Log in to Netlify.
2. Click **"Add new site"** → **"Deploy manually"** or **"Connect to Git"**.
3. If connecting to Git:
   - Select this repository.
   - Select the staging branch (not the production branch).
   - Site name: `apex-properties-staging` (or similar, distinct from production).
   - Base directory: (leave default / root).
   - Build command: (leave default — no build step required).
   - Publish directory: `site`.
   - Functions directory: `netlify/functions`.
4. Click **"Deploy site"**.
5. Record the staging URL (e.g., `https://apex-properties-staging.netlify.app`).

---

## Step 2: Configure Netlify Build Settings

In the Netlify UI, go to **Site settings → Build & deploy → Build settings**:

1. **Build command:** (leave empty or default — no build step).
2. **Publish directory:** `site`.
3. **Functions directory:** `netlify/functions`.
4. Save changes.

---

## Step 3: Configure the Node.js Function Runtime

Apex Properties uses native `crypto.argon2Sync` for Argon2id password hashing,
which requires Node.js >= 24.7.0.

In the Netlify UI, go to **Site settings → Environment variables** and add:

| Variable | Value | Required |
|----------|-------|----------|
| `AWS_LAMBDA_JS_RUNTIME` | `nodejs24.x` | Yes |

**Important:** Per official Netlify documentation, the `runtime` key in
`netlify.toml` does NOT control the Node.js function runtime. The runtime is
controlled by the `AWS_LAMBDA_JS_RUNTIME` environment variable set in the
Netlify UI (or by the build's Node.js version, with Node.js 24 as the fallback
default).

Save and redeploy after adding this variable.

---

## Step 4: Provision MongoDB Staging Database

1. Log in to MongoDB Atlas.
2. Create a new cluster (or use an existing one dedicated to staging).
3. Create a database named `apex_staging` (isolated from production).
4. Create a database user with read/write access to `apex_staging`.
5. Configure network access to allow Netlify outbound IPs (or allow all
   during initial testing, then restrict).
6. Obtain the connection string:
   `mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/apex_staging?retryWrites=true&w=majority`

---

## Step 5: Provision Cloudinary Staging

1. Log in to Cloudinary (or create a staging account).
2. Create or designate a folder named `apex-staging` (isolated from
   production folder `apex-properties`).
3. Obtain credentials:
   - Cloud name
   - API key
   - API secret

---

## Step 6: Provision Resend Staging

1. Log in to Resend (or create a staging account).
2. Verify a staging sender domain (e.g., `staging.apex-properties.example.com`).
3. Obtain the Resend API key.
4. Note the verified sender email address (e.g.,
   `noreply@staging.apex-properties.example.com`).

---

## Step 7: Configure Netlify Environment Variables

In the Netlify UI, go to **Site settings → Environment variables** and add all
staging values. **Use staging values only — never production values.**

### Required variables

| Variable | Staging value example | Required |
|----------|----------------------|----------|
| `MONGODB_URI` | `mongodb+srv://<staging-user>:<staging-pass>@<staging-cluster>.mongodb.net/apex_staging?retryWrites=true&w=majority` | Yes |
| `MONGODB_DB_NAME` | `apex_staging` | No |
| `CLOUDINARY_CLOUD_NAME` | Staging cloud name | Yes |
| `CLOUDINARY_API_KEY` | Staging API key | Yes |
| `CLOUDINARY_API_SECRET` | Staging API secret | Yes |
| `CLOUDINARY_UPLOAD_FOLDER` | `apex-staging` | No |
| `ADMIN_BOOTSTRAP_EMAIL` | Staging admin email | Yes |
| `ADMIN_BOOTSTRAP_PASSWORD` | Staging admin password (12+ chars) | Yes |
| `SESSION_SECRET` | Strong random string (32+ chars) | Yes |
| `SESSION_TTL_MS` | `604800000` | No |
| `TRUSTED_ORIGINS` | `https://apex-properties-staging.netlify.app` | Yes |
| `RATE_LIMIT_SALT` | Strong random string (32+ chars) | Yes |
| `RATE_LIMIT_MAX_SUBMISSIONS` | `5` | No |
| `RATE_LIMIT_WINDOW_MS` | `3600000` | No |
| `AWS_LAMBDA_JS_RUNTIME` | `nodejs24.x` | Yes |
| `EMAIL_PROVIDER` | `resend` | No |
| `RESEND_API_KEY` | Staging Resend API key | No* |
| `RESEND_FROM_EMAIL` | Staging verified sender email | No* |
| `RESEND_FROM_NAME` | `Apex Properties Staging` | No |
| `APP_BASE_URL` | `https://apex-properties-staging.netlify.app` | No* |
| `ADMIN_NOTIFICATION_EMAIL` | Staging admin email | No* |
| `EMAIL_WORKER_SECRET` | Strong random string (32+ chars) | No* |
| `NODE_ENV` | `staging` | Yes |

\* Email features work without these (notifications are queued), but emails
will not be delivered.

**Generate secrets with:** `openssl rand -hex 32`

**Never** print secret values in terminal output, logs, or documentation.

---

## Step 8: Configure Trusted Origins

Ensure `TRUSTED_ORIGINS` includes the staging site origin:

```
https://apex-properties-staging.netlify.app
```

If using a custom domain, add that origin as well. Multiple origins are
comma-separated with no spaces.

---

## Step 9: Deploy the Staging Site

1. In the Netlify UI, go to **Site settings → Build & deploy → Deploys**.
2. Trigger a new deploy (or push to the connected branch if using continuous
   deployment).
3. Wait for the deploy to complete.
4. Record the deployment ID and timestamp.

---

## Step 10: Verify the Health Endpoint

1. Open `https://<staging-url>/api/health` in a browser or with curl.
2. Confirm it returns HTTP 200.
3. Confirm the response includes `"database": "operational"`.
4. Confirm no credentials, connection strings, or internal details are exposed.

---

## Step 11: Bootstrap the Administrator Account

1. Ensure `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` are set in
   Netlify environment variables.
2. The first request to any admin endpoint that requires authentication will
   trigger bootstrap (or call the bootstrap endpoint if available).
3. Confirm the administrator account was created in MongoDB `admins`
   collection.
4. **After** bootstrapping, consider removing `ADMIN_BOOTSTRAP_*` variables
   from Netlify (optional but recommended).

---

## Step 12: Verify Database Connectivity

Run the database verification script against staging:

```bash
node scripts/verify-database.mjs <STAGING_MONGODB_URI> apex_staging
```

Confirm:
- All required collections exist
- All required indexes exist (unique and TTL)
- Document structures are valid
- Database connectivity works

**Never** run this against production.

---

## Step 13: Run Playwright E2E Tests

Set the required environment variables and run:

```bash
BASE_URL=https://<staging-url>.netlify.app \
ADMIN_EMAIL=<staging-admin-email> \
ADMIN_PASSWORD=<staging-admin-password> \
npm run test:e2e
```

Viewports tested: desktop (1440×900), laptop (1280×800), tablet (768×1024),
mobile (390×844), small mobile (360×640).

**Never** hardcode administrator credentials into test files.

---

## Step 14: Verify Scheduled Functions

1. In the Netlify UI, go to **Functions**.
2. Confirm both scheduled functions are deployed:
   - `admin/notifications/process-scheduled` (every 5 minutes)
   - `admin/uploads/cleanup-scheduled` (daily at 2 AM UTC)
3. Confirm they show a "Scheduled" badge.
4. Check function logs for execution evidence.
5. Optionally use the **"Run now"** button to manually invoke each function
   and confirm it executes without errors.

---

## Step 15: Review Deployment and Function Logs

1. In the Netlify UI, go to **Functions → Logs**.
2. Review logs for errors or warnings.
3. Confirm no credentials or secrets are logged.
4. Confirm no stack traces or internal implementation details are exposed in
   error responses.

---

## Step 16: Security Acceptance Checks

Verify the following against the staging deployment:

| Check | Expected | Method |
|-------|----------|--------|
| HTTPS enforced | All traffic over HTTPS | Browser / curl |
| Secure session cookies | HttpOnly, Secure, SameSite=Strict | Browser DevTools |
| CSRF enforcement | Invalid/missing CSRF → 403 | Browser / curl |
| Origin validation | Untrusted origin → 403 | curl with Origin header |
| Rate limiting | Exceeded limit → 429 | Repeated requests |
| Authentication | Unauthenticated admin → 401 | curl without cookie |
| Error sanitisation | Generic messages, no stack traces | Invalid requests |
| Security headers | CSP, X-Frame-Options, etc. present | curl -I |

---

## Security Notes

- **Never** commit `.env` or any real credentials to the repository.
- **Never** print secret values in terminal output, logs, or documentation.
- **Never** use production MongoDB, Cloudinary, or Resend for staging.
- **Never** send test emails to real customers.
- **Never** run destructive database operations against production.
- **Never** clean up production Cloudinary assets from staging.

## Rollback

If a staging deployment fails:

1. In the Netlify UI, go to **Deploys**.
2. Select the previous successful deploy.
3. Click **"Publish deploy"** to roll back.
4. Investigate the failure using function logs and build logs.
