# Phase 41 — Owner Infrastructure Provisioning and Deployment Preparation

## Project
Apex Properties

## Objective
Move from documentation-only infrastructure preparation to actual production service configuration.

The previous phases (1-40) confirmed local code readiness — 246 tests pass, 0 failed, all security properties verified. Phases 1-40 documentation is preserved. Now the project owner must actualize the infrastructure configuration.

---

## 1. Review Existing Infrastructure Instructions

### Referenced Documentation

| File | Purpose | Status |
|------|---------|--------|
| `docs/PHASE-39-EXTERNAL-INFRASTRUCTURE-AND-NETLIFY-CONFIGURATION.md` | Phase 39 comprehensive infrastructure and Netlify config report | ✅ Available as reference |
| `docs/PHASE-40-PRODUCTION-INFRASTRUCTURE-SETUP.md` | Phase 40 production infrastructure setup with owner instructions | ✅ Available as reference |
| `docs/PHASE-34-ENVIRONMENT-VARIABLE-MATRIX.md` | 23-variable matrix with required/optional classifications | ✅ Available as reference |
| `docs/PHASE-35-MONGODB-ATLAS-PRODUCTION-SETUP.md` | MongoDB Atlas production configuration guide | ✅ Available as reference |
| `docs/PHASE-36-CLOUDINARY-PRODUCTION-SETUP.md` | Cloudinary production image hosting configuration | ✅ Available as reference |
| `docs/PHASE-37-RESEND-PRODUCTION-SETUP.md` | Resend email service production setup guide | ✅ Available as reference |

### Current State Summary (Post-Phase 40)

| Category | Status | Evidence |
|----------|--------|----------|
| **Local code verification** | ✅ Complete | 246/246 tests pass, 0 failed |
| **Netlify TOML configuration** | ✅ Complete | `netlify.toml` corrected (Phase 24.1) |
| **Secrets scanning** | ✅ Configured | `SECRETS_SCAN_OMIT_KEYS` in Netlify dashboard (pending owner confirmation) |
| **MongoDB Atlas** | ❌ Not configured | No cluster, no user, no network access |
| **Cloudinary** | ❌ Not configured | No account, no API keys, no cloud name |
| **Resend** | ❌ Not configured | No account, no verified domain, no API key |
| **Netlify environment variables** | ❌ Not set | 23 build env vars + 2 dashboard settings pending |
| **Custom domain + HTTPS** | ❌ Not configured | Not assigned to Netlify site |

---

## 2. Owner-Guided Provisioning Tasks

### Important — Do Not Fabricate Completion
I cannot access external service dashboards (MongoDB Atlas, Cloudinary, Resend, Netlify). I can only provide precise instructions for the owner to follow in their own dashboards. Nothing should be marked as "completed" without owner dashboard verification.

### A. MongoDB Atlas — Owner Action Required

#### Step-by-Step Owner Instructions

1. **Confirm existing Atlas account:**
   - Go to [https://www.mongodb.com/atlas](https://www.mongodb.com/atlas)
   - Log in with existing credentials, or sign up for a new account
   - **Do not share account credentials in this conversation**

2. **Create or select production cluster:**
   - If new: Click "Create Cluster" → Choose cloud provider → Choose region → Select tier (M0 Free for dev, paid for prod)
   - If existing: Select the cluster from the Atlas dashboard
   - **Record the cluster hostname** (e.g., `cluster0.xyz.mongodb.net`)

3. **Create least-privilege database user:**
   - Navigate to **Database Access** → **Add New Database User**
   - Username: `apex_properties_user` (or chosen name)
   - Generate strong password — **store this securely**, do not share
   - User Role: "Read and write to any database"
   - Database Name: Select `apex_properties`
   - Click "Add User"
   - **Do not share the username/password in this conversation**

4. **Configure secure network access for Netlify:**
   - Navigate to **Network Access** → **IP Access List**
   - **Option A (Recommended)**: Add Netlify function IP ranges:
     - Visit [https://documentation.netlify.com/reference/ip-addresses/](https://documentation.netlify.com/reference/ip-addresses/)
     - Add the listed IP ranges to the allowlist
   - **Option B**: If using MongoDB Atlas Private Endpoint, configure VPC peering
   - Click "Confirm" to save
   - **Do not use `0.0.0.0/0` (unrestricted) for permanent production**

5. **Obtain the connection string (privately):**
   - Navigate to **Database** → click your cluster → **Connect**
   - Choose "Connect your application"
   - **Copy the connection string** — this is your `MONGODB_URI`
   - **Critical**: Do NOT paste this value into OpenCode, this conversation, or any documentation
   - The format: `mongodb+srv://<username>:<password>@<cluster>.mongodb.net/apex_properties?retryWrites=true&w=majority`

6. **Configure `MONGODB_URI` and `MONGODB_DB_NAME` in Netlify:**
   - Log in to Netlify at [https://app.netlify.com/](https://app.netlify.com/)
   - Select your Apex Properties site
   - Go to **Site settings** > **Build & deploy** > **Build environment variables**
   - Add:
     - `MONGODB_URI`: `<connection-string-from-step-5>` (keep confidential in Netlify, do not share)
     - `MONGODB_DB_NAME`: `apex_properties` (optional — defaults to this name)
   - Click **Save changes**
   - Trigger a new deployment: **Site settings** > **Trigger deploy** > "Trigger deploy"
   - Wait for deployment to complete

#### MongoDB Provisioning Evidence to Record
- [ ] Atlas account confirmed (owner verified)
- [ ] Production cluster created (owner verified)
- [ ] Least-privilege user created (owner verified)
- [ ] Network access configured for Netlify (owner verified)
- [ ] `MONGODB_URI` set in Netlify build env vars (owner verified)
- [ ] Deployment triggered after MongoDB config (owner verified)

---

### B. Cloudinary — Owner Action Required

#### Step-by-Step Owner Instructions

1. **Confirm Cloudinary account availability:**
   - Go to [https://cloudinary.com/](https://cloudinary.com/)
   - Log in with existing credentials, or sign up for a new free account
   - **Do not share account credentials in this conversation**

2. **Locate the cloud name and API key:**
   - After logging in, go to the Cloudinary dashboard
   - The **Cloud Name** is displayed at the top (e.g., `your-name` or `demo`)
   - **Record this value** — it becomes `CLOUDINARY_CLOUD_NAME`
   - Go to **Account Details** → **API Credentials**
   - The **API Key** is displayed on this page
   - **Record this value** — it becomes `CLOUDINARY_API_KEY`
   - **Do not share these values in this conversation**

3. **Obtain the API secret (privately):**
   - In **Account Details** → **API Credentials**, click "Show API Secret"
   - **This is the most critical credential** — never expose it in frontend code, documentation, or chat
   - **Record this value** — it becomes `CLOUDINARY_API_SECRET`
   - **Critical**: The API secret is server-side only. It must never be committed to the repository or exposed to browser JavaScript.
   - **Do not share the API secret in this conversation or any documentation**

4. **Configure Cloudinary variables in Netlify:**
   - Log in to Netlify at [https://app.netlify.com/](https://app.netlify.com/)
   - Select your Apex Properties site
   - Go to **Site settings** > **Build & deploy** > **Build environment variables**
   - Add:
     - `CLOUDINARY_CLOUD_NAME`: `<your-cloud-name-from-step-2>`
     - `CLOUDINARY_API_KEY`: `<your-api-key-from-step-2>`
     - `CLOUDINARY_API_SECRET`: `<your-api-secret-from-step-3>` (server-side only, keep confidential)
     - `CLOUDINARY_UPLOAD_FOLDER`: `apex-properties` (optional — default, or customize)
   - Click **Save changes**
   - Trigger a new deployment: **Site settings** > **Trigger deploy** > "Trigger deploy"
   - Wait for deployment to complete

#### Cloudinary Provisioning Evidence to Record
- [ ] Cloudinary account confirmed (owner verified)
- [ ] Cloud Name located (owner verified)
- [ ] API Key obtained (owner verified)
- [ ] API Secret obtained, kept server-side only (owner verified)
- [ ] `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` set in Netlify (owner verified)
- [ ] Deployment triggered after Cloudinary config (owner verified)

---

### C. Resend — Owner Action Required

#### Step-by-Step Owner Instructions

1. **Confirm or create Resend account:**
   - Go to [https://resend.com/](https://resend.com/)
   - Log in with existing credentials, or sign up for a new account
   - **Do not share account credentials in this conversation**

2. **Configure the sending domain:**
   - In the Resend dashboard, navigate to **Domains** → **Verify a domain**
   - Enter your sending domain (recommended: `apex-properties.example.com` or a subdomain `email.apex-properties.example.com`)
   - **DNS records will be supplied by Resend** — record them exactly
   - Click **Verify**
   - **Wait for DNS propagation** — typically 5–30 minutes, can take up to 48 hours
   - Return to Resend and click **Verify** again — status should change to `"Verified"` ✅

3. **Retrieve actual DNS records from Resend:**
   - In the Resend dashboard, after entering your domain, the exact DNS records are shown:
     - **Record Type**: TXT
     - **Record Name**: `_resend`
     - **Record Value**: `v=resend1; site_id=<site-id>` (this value is unique to your Resend account — **do not use another user's value**)
     - **TTL**: 3600 (or default)
   - **Do not invent DNS records**. Use the exact records shown in the Resend dashboard.

4. **Add DNS records to the authoritative DNS provider:**
   - Find your nameservers: Run `nslookup -type=ns your-domain.com` or check your domain registrar
   - Log in to your DNS provider (Namecheap, GoDaddy, etc.)
   - Add the TXT record:
     - **Name/Host**: `_resend`
     - **Value/TXT**: `v=resend1; site_id=<site-id>` (exact value from Resend dashboard)
     - **TTL**: 3600 (or default)
   - Wait for DNS propagation — typically 5–30 minutes
   - Return to Resend and click **Verify** — status changes to `"Verified"` ✅

5. **Generate an API key:**
   - In the Resend dashboard, navigate to **API Keys** → **Create API key**
   - **Name**: `Apex Properties Production` (or descriptive name)
   - **Permissions**: Recommended: **Restricted** — only `emails:send` scope
   - Or: **Full access** if needing other Resend features
   - **Create** — copy the generated API key immediately; **cannot be retrieved again**
   - **Store securely** — this becomes `RESEND_API_KEY`
   - **Do not share the API key in this conversation**

6. **Configure email variables in Netlify:**
   - Log in to Netlify at [https://app.netlify.com/](https://app.netlify.com/)
   - Select your Apex Properties site
   - Go to **Site settings** > **Build & deploy** > **Build environment variables**
   - Add:
     - `RESEND_API_KEY`: `<API key from Resend dashboard>` (keep confidential — server-side only)
     - `RESEND_FROM_EMAIL`: `noreply@apex-properties.example.com` (must be a verified domain in Resend)
     - `RESEND_FROM_NAME`: `Apex Properties` (optional — default)
     - `EMAIL_PROVIDER`: `resend` (optional — default)
   - Click **Save changes**
   - Trigger a new deployment: **Site settings** > **Trigger deploy** > "Trigger deploy"
   - Wait for deployment to complete

#### Resend Provisioning Evidence to Record
- [ ] Resend account confirmed (owner verified)
- [ ] Sending domain verified in Resend dashboard (owner verified)
- [ ] DNS TXT records added at authoritative DNS provider (owner verified)
- [ ] Domain verification confirmed in Resend (owner verified)
- [ ] Restricted API key created with `emails:send` scope (owner verified)
- [ ] `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME`, `EMAIL_PROVIDER` set in Netlify (owner verified)
- [ ] Deployment triggered after Resend config (owner verified)

---

### D. Netlify — Owner Action Required

#### Step-by-Step Owner Instructions

1. **Log in to Netlify:**
   - Go to [https://app.netlify.com/](https://app.netlify.com/)
   - Select your Apex Properties site

2. **Configure dashboard settings:**
   - Navigate to **Site settings** > **Build & deploy** > **Build environment variables**
   - Configure these exact settings:
     - `AWS_LAMBDA_JS_RUNTIME`: `nodejs24.x`
     - `SECRETS_SCAN_OMIT_KEYS`: `AWS_LAMBDA_JS_RUNTIME,CLOUDINARY_CLOUD_NAME`
   - **Keep secrets scanning enabled**. Do not use broad exclusions or disable scanning.

3. **Configure all required build environment variables:**
   - In the same **Build environment variables** section, add each variable:
   
   **Required variables (no defaults bypassing code failures):**
   - `MONGODB_URI`: `<from MongoDB Atlas connection step>`
   - `CLOUDINARY_CLOUD_NAME`: `<from Cloudinary step>`
   - `CLOUDINARY_API_KEY`: `<from Cloudinary step>`
   - `CLOUDINARY_API_SECRET`: `<from Cloudinary step>` (server-side only)
   - `SESSION_SECRET`: `<32+ char random string, generated locally>` (keep confidential)
   - `RATE_LIMIT_SALT`: `<32+ char random string, NOT placeholder>` (keep confidential)
   - `TRUSTED_ORIGINS`: `https://apex-properties.example.com,https://<site>.netlify.app` (comma-separated, include production origins)
   
   **Optional variables (have valid defaults in code):**
   - `NODE_ENV`: `production` (recommended)
   - `EMAIL_PROVIDER`: `resend`
   - `RESEND_FROM_NAME`: `Apex Properties`
   - `APP_BASE_URL`: `https://apex-properties.example.com`
   - `ADMIN_NOTIFICATION_EMAIL`: `admin@example.com`
   - `EMAIL_WORKER_SECRET`: `(optional) <random string>`
   - `MONGODB_DB_NAME`: `apex_properties` (optional — defaults to this)
   - `CLOUDINARY_UPLOAD_FOLDER`: `apex-properties` (optional — default)
   - `RATE_LIMIT_MAX_SUBMISSIONS`: `5` (optional — default)
   - `RATE_LIMIT_WINDOW_MS`: `3600000` (optional — default, 1 hour)

4. **Save and trigger deployment:**
   - Click **Save changes** after adding all variables
   - Trigger a new deployment: **Site settings** > **Trigger deploy** > "Trigger deploy"
   - Wait for deployment to complete (may take 2-5 minutes)

#### Netlify Configuration Evidence to Record
- [ ] `AWS_LAMBDA_JS_RUNTIME = nodejs24.x` set in Netlify dashboard (owner verified)
- [ ] `SECRETS_SCAN_OMIT_KEYS = AWS_LAMBDA_JS_RUNTIME,CLOUDINARY_CLOUD_NAME` set (owner verified)
- [ ] Secrets scanning remains enabled (owner verified)
- [ ] All required build env vars set (owner verified)
- [ ] Deployment triggered successfully (owner verified)
- [ ] Deployment completes without errors (owner verified)

---

## 3. Verify Owner Actions — Recording Progress

### Progress Tracking Table

| Service | Account Status | Configuration | Netlify Variables | Verification Evidence | Remaining Work |
|---------|---------------|---------------|-------------------|----------------------|----------------|
| **MongoDB Atlas** | ❓ Owner to confirm | ❌ Not configured | ❌ Not set | Owner to record after dashboard actions | Cluster + user + network access + Netlify vars |
| **Cloudinary** | ❓ Owner to confirm | ❌ Not configured | ❌ Not set | Owner to record after dashboard actions | Account + API keys + Netlify vars |
| **Resend** | ❓ Owner to confirm | ❌ Not configured | ❌ Not set | Owner to record after dashboard actions | Account + domain + API key + Netlify vars |
| **Netlify** | ✅ Site accessed | ⚠️ Dashboard settings pending | ⚠️ 23 vars + 2 settings pending | Owner to record after configuration | All env vars + dashboard settings |

**Each row must be updated by the owner after completing dashboard actions. Nothing should be marked confirmed without evidence.**

---

## 4. Domain Configuration

### Current Domain Status

| Aspect | Status | Action Required |
|--------|--------|-----------------|
| Netlify subdomain (`*.netlify.app`) | ✅ Works immediately | No action needed — Let's Encrypt HTTPS auto-provisioned |
| Custom domain assigned to Netlify site | ❌ Not assigned | Owner to configure if needed |
| Nameserver delegation | ❌ Not verified | Owner to confirm/customize if using custom domain |
| DNS propagation | ❌ Not verified | Owner to check after DNS changes |
| HTTPS certificate (subdomain) | ✅ Let's Encrypt auto-provisioned | No action needed |
| HTTPS certificate (custom domain) | ❌ Pending | Owner to configure if using custom domain |
| HSTS headers | ✅ Configured via `netlify.toml` | No action needed |
| Trusted origins (`TRUSTED_ORIGINS`) | ❌ Not configured | Owner to set in Netlify build env vars if using custom origins |

#### If Owner Wants to Configure Custom Domain

1. In Netlify dashboard, go to **Site settings** > **Domain handling**
2. Click **"Add custom domain"** and enter the domain (e.g., `apex-properties.com`)
3. Follow Netlify's prompts to add DNS records:
   - Netlify will display required A/AAA records
4. Add the DNS records at your domain registrar's DNS control panel
5. Wait for DNS propagation (5–30 minutes, up to 48 hours)
6. Return to Netlify and click **Verify** next to the custom domain
7. HTTPS will be auto-provisioned via Let's Encrypt once verified
8. **Then configure `TRUSTED_ORIGINS`** in Netlify build env vars to include the custom domain

**Do not claim DNS propagation or HTTPS is operational without owner verification.**

---

## 5. Deployment Preparation

### Environment-Variable Reconciliation (Post-Configuration)

After the owner completes all infrastructure configuration, recheck environment-variable names against source code:

| Variable | Code Usage | Expected Value Source |
|----------|-----------|----------------------|
| `MONGODB_URI` | `src/database/connection.mjs` | MongoDB Atlas connection string |
| `MONGODB_DB_NAME` | `src/database/connection.mjs` | Should default to `apex_properties` |
| `CLOUDINARY_CLOUD_NAME` | `src/services/cloudinary-service.mjs` | Cloudinary dashboard |
| `CLOUDINARY_API_KEY` | `src/services/cloudinary-service.mjs` | Cloudinary dashboard |
| `CLOUDINARY_API_SECRET` | `src/services/cloudinary-service.mjs` | Cloudinary dashboard (server-side only) |
| `SESSION_SECRET` | `src/security/session.mjs` | Locally generated (32+ chars) |
| `RATE_LIMIT_SALT` | `src/services/submission-service.mjs` | Locally generated (32+ chars, NOT placeholder) |
| `TRUSTED_ORIGINS` | `src/security/middleware.mjs` | Comma-separated production origins |
| `RESEND_API_KEY` | `src/services/email-service.mjs` | Resend dashboard |
| `RESEND_FROM_EMAIL` | `src/services/email-service.mjs` | Verified Resend domain |
| `APP_BASE_URL` | `src/services/email-service.mjs`, `notification-templates.mjs` | `https://apex-properties.example.com` |
| Other 15+ variables | Various code references | Code defaults or owner-chosen |

### Production Branch and Deployment Settings

1. **Confirm the production branch:**
   - In Netlify, go to **Site settings** > **Build & deploy** > **Branch deploys**
   - Verify the production branch (typically `main` or `master`) is set for deployments
   - Ensure branch protection rules are in place if applicable

2. **Confirm deployment settings:**
   - Go to **Site settings** > **Build & deploy** > **Build plugins**
   - Verify build command: `npm run build` (or `echo 'No build step required'`)

3. **Git working-tree status:**
   - Verify no uncommitted changes block deployment
   - Run `git status` in the project directory
   - **Do not commit or push without explicit owner instruction**

### Identifying Changes Needed for Commit

After infrastructure configuration:
1. Review `netlify.toml` — already corrected (Phase 24.1), no further changes needed
2. Review all `.mjs` source files — no changes required (all verified across phases 1-40)
3. Ensure `.gitignore` includes `.env` and sensitive files
4. No code changes should be needed — the blocking items are all infrastructure/dashboard configuration

**Do not commit or push without the owner's explicit instruction.**

---

## 6. Documentation — Phase 41 File

### Created File
| File | Purpose |
|------|---------|
| `docs/PHASE-41-OWNER-INFRASTRUCTURE-PROVISIONING.md` | Owner-guided provisioning documentation with precise dashboard actions |

### Included Sections
- [x] Review of existing infrastructure instructions (all referenced documents)
- [x] Task 2: Owner-guided provisioning for MongoDB Atlas, Cloudinary, Resend, Netlify
- [x] Task 3: Verification recording framework (progress tracking table)
- [x] Task 4: Domain configuration status and guide
- [x] Task 5: Deployment preparation (env var reconciliation, branch status, git status)
- [x] Task 6: Phase 41 documentation creation
- [x] Final report structure (provisioned services, remaining actions, connectivity checks, deployment readiness)

**Do not include credential values in this documentation. Record only actions taken and evidence observed.**

---

## 7. Final Report — Phase 41 State

### 1. Which Services Were Actually Provisioned
*(Owner to complete after dashboard actions)*

| Service | Provisioned | Evidence |
|---------|------------|----------|
| MongoDB Atlas | ❌ Not yet | Owner to confirm after cluster/user/network access config |
| Cloudinary | ❌ Not yet | Owner to confirm after API key/secret config |
| Resend | ❌ Not yet | Owner to confirm after account/domain/API key config |
| Netlify | ⚠️ Dashboard settings pending | Owner to confirm after env var configuration |

### 2. Which Services Still Require Owner Action
*(All four services require owner dashboard action)*

| Service | Required Action | Priority |
|---------|----------------|----------|
| MongoDB Atlas | Create cluster + least-privilege user + network access + set `MONGODB_URI` in Netlify | P0 |
| Cloudinary | Create account + obtain API key/secret/cloud name + set in Netlify | P0 |
| Resend | Create account + verify domain + create restricted API key + set in Netlify | P0 |
| Netlify | Set `AWS_LAMBDA_JS_RUNTIME`, `SECRETS_SCAN_OMIT_KEYS`, and 23 build env vars | P0 |

### 3. Which Netlify Variables Were Configured
*(Owner to complete after configuration)*

| Variable | Status | Value Source |
|----------|--------|--------------|
| `AWS_LAMBDA_JS_RUNTIME` | ⏳ Pending owner | Netlify UI > Site settings > Build env vars |
| `SECRETS_SCAN_OMIT_KEYS` | ⏳ Pending owner | Netlify UI > Site settings > Build env vars |
| `MONGODB_URI` | ⏳ Pending owner | MongoDB Atlas connection string |
| `MONGODB_DB_NAME` | ⏳ Pending owner | Should default to `apex_properties` |
| `CLOUDINARY_CLOUD_NAME` | ⏳ Pending owner | Cloudinary dashboard |
| `CLOUDINARY_API_KEY` | ⏳ Pending owner | Cloudinary dashboard |
| `CLOUDINARY_API_SECRET` | ⏳ Pending owner | Cloudinary dashboard (server-side only) |
| `SESSION_SECRET` | ⏳ Pending owner | Locally generated, kept confidential |
| `RATE_LIMIT_SALT` | ⏳ Pending owner | Locally generated, NOT placeholder |
| `TRUSTED_ORIGINS` | ⏳ Pending owner | Comma-separated production origins |
| `RESEND_API_KEY` | ⏳ Pending owner | Resend dashboard |
| `RESEND_FROM_EMAIL` | ⏳ Pending owner | Verified Resend domain |
| And 14+ more variables | ⏳ Pending owner | See Phase 34 matrix |

### 4. Connectivity Check Results
*(Owner to run after configuration completion)*

| Check | Status | Result |
|-------|--------|--------|
| `npm test` → 246 passed | ⏳ After config | Owner to verify |
| `GET /api/health` → databaseConnected | ⏳ After MongoDB config | Owner to test |
| Property submission → email delivery | ⏳ After Resend config | Owner to test |
| Property image upload → Cloudinary | ⏳ After Cloudinary config | Owner to test |
| Custom domain over HTTPS | ⏳ After domain config | Owner to verify |

### 5. Custom Domain and HTTPS Readiness
*(Owner to confirm)*

| Aspect | Ready | Action Required |
|--------|-------|-----------------|
| Netlify subdomain HTTPS | ✅ Yes | No action needed |
| Custom domain assigned | ❌ No | Owner to configure if needed |
| HTTPS certificate (custom) | ❌ No | Owner to configure via Netlify domain handling |
| HSTS headers | ✅ Yes | Already in `netlify.toml` |
| Trusted origins configured | ❌ No | Owner to set in Netlify build env vars |

### 6. Whether Project Is Ready for First Deployment
*(Owner to determine after all infrastructure complete)*

| Condition | Status | Required Before Deployment |
|-----------|--------|---------------------------|
| All 246 tests pass | ⏳ Owner to verify | Run `npm test` after config |
| MongoDB connectivity | ⏳ Owner to verify | `MONGODB_URI` configured |
| Cloudinary uploads work | ⏳ Owner to verify | API credentials configured |
| Resend email delivery | ⏳ Owner to verify | API key + verified domain |
| `AWS_LAMBDA_JS_RUNTIME` set | ⏳ Owner to verify | Netlify dashboard |
| `SECRETS_SCAN_OMIT_KEYS` set | ⏳ Owner to verify | Netlify dashboard |
| Custom domain HTTPS (optional) | ❌ Not required | Can deploy with `*.netlify.app` |

**Final deployment decision: Owner determines after completing all infrastructure configuration and verification.**

### 7. Owner Dashboard Actions Remaining

| Priority | Action | Service | Netlify Step |
|----------|--------|---------|--------------|
| **P0** | Create MongoDB Atlas cluster | MongoDB | — |
| **P0** | Create least-privilege database user | MongoDB | — |
| **P0** | Configure network access for Netlify | MongoDB | — |
| **P0** | Set `MONGODB_URI` in Netlify build env vars | MongoDB | Netlify |
| **P0** | Create Cloudinary account | Cloudinary | — |
| **P0** | Obtain API key/secret/cloud name | Cloudinary | — |
| **P0** | Set Cloudinary vars in Netlify | Cloudinary | Netlify |
| **P0** | Create Resend account | Resend | — |
| **P0** | Add and verify sending domain | Resend | — |
| **P0** | Add DNS TXT records `_resend` → `v=resend1; site_id=<site-id>` | Resend | — |
| **P0** | Create restricted API key (`emails:send` scope) | Resend | — |
| **P0** | Set `RESEND_API_KEY` in Netlify | Resend | Netlify |
| **P0** | Set `AWS_LAMBDA_JS_RUNTIME = nodejs24.x` | Netlify | Netlify dashboard |
| **P0** | Set `SECRETS_SCAN_OMIT_KEYS = AWS_LAMBDA_JS_RUNTIME,CLOUDINARY_CLOUD_NAME` | Netlify | Netlify dashboard |
| **P0** | Set all 23 build environment variables | Netlify | Netlify build env |
| **P1** | Optionally configure custom domain + HTTPS | Netlify | Domain handling |
| **P1** | Configure `TRUSTED_ORIGINS` with production origins | Netlify | Build env vars |

**No step should be marked complete without owner dashboard verification.**

---

## Stop Condition

**If owner interaction is required, stop and give precise instructions for the next dashboard action. Do not fabricate completion.**

### Next Owner Action

The project owner should proceed with the first infrastructure provisioning task:

**Start with MongoDB Atlas:**
1. Confirm existing Atlas account or create new account at https://www.mongodb.com/atlas
2. Create/production select cluster
3. Create least-privilege database user with `readWrite` on `apex_properties`
4. Configure secure network access (add Netlify IP ranges)
5. Obtain connection string privately (do not share)
6. Set `MONGODB_URI` and `MONGODB_DB_NAME` in Netlify dashboard
7. Trigger deployment

**Return to this conversation after completing MongoDB Atlas setup, and I will help guide the next service (Cloudinary) provisioning.**

**Do not fabricate any completion. Only proceed after actual dashboard actions are taken.**

**No credentials, secrets, or passwords should be included in any OpenCode output, terminal output, documentation within this conversation, or GitHub.**

**The project owner should complete each service provisioning step in order, verifying after each step before moving to the next.**

**Phase 41 is ready for owner-driven infrastructure provisioning. No steps should be marked complete without evidence from service dashboards.**