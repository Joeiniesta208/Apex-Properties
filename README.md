# Apex Properties

A real estate platform for buying, selling, renting and inspecting properties across Nigeria.

## Technology Stack

- **Frontend**: HTML5, CSS3, Vanilla JavaScript (no frameworks)
- **Backend**: Netlify Serverless Functions (Node.js >=24.7.0)
- **Authentication**: Administrator-only (Argon2id, HTTP-only Secure SameSite cookies, MongoDB sessions)
- **Property Submission**: Public property submission with idempotency, rate limiting, duplicate detection
- **Database**: MongoDB (official Node.js driver, no Mongoose)
- **Media Storage**: Cloudinary (signed upload URLs, server-side image verification)
- **Email Notifications**: Resend (transactional email, server-side only)
- **Hosting**: Netlify

## Folder Architecture

```
apex-properties/
├── site/                         # Public frontend (isolated)
│   ├── index.html                # Homepage
│   ├── about.html                # About Us
│   ├── properties.html           # Properties listing
│   ├── list.html                 # List Your Property
│   ├── contact.html              # Contact
│   ├── terms.html                # Terms & Conditions
│   ├── assets/
│   │   ├── css/                  # Public stylesheets
│   │   ├── js/                   # Public JavaScript
│   │   └── images/               # Public images
│   └── admin/                    # Administrator frontend (isolated)
│       ├── index.html            # Admin dashboard
│       ├── login.html            # Admin login
│       ├── pending.html          # Pending properties review
│       └── assets/
│           ├── css/              # Admin stylesheets
│           └── js/               # Admin JavaScript
├── archive/                      # Preserved legacy files
│   └── legacy-seller-auth/       # Archived seller auth pages
├── netlify/
│   └── functions/                # Serverless functions
│       ├── health.mjs            # Health-check endpoint (GET /api/health)
│       ├── admin/
│       │   ├── login.mjs         # Admin login (POST /api/admin/login)
│       │   ├── logout.mjs        # Admin logout (POST /api/admin/logout)
│       │   ├── session.mjs       # Session validation (GET /api/admin/session)
│       │   ├── pending.mjs       # Pending properties (GET /api/admin/properties/pending)
│       │   └── properties/
│       │       └── [id]/
│       │           ├── approve.mjs   # Approve property (POST /api/admin/properties/:id/approve)
│       │           ├── reject.mjs    # Reject property (POST /api/admin/properties/:id/reject)
│       │           ├── publish.mjs   # Publish property (POST /api/admin/properties/:id/publish)
│       │           └── unpublish.mjs # Unpublish property (POST /api/admin/properties/:id/unpublish)
│       ├── public/
│       │   ├── properties.mjs    # Public properties listing (GET /api/public/properties)
│       │   └── properties/
│       │       └── [id].mjs      # Public property detail (GET /api/public/properties/:id)
│       ├── submissions/
│       │   └── create.mjs        # Property submission (POST /api/submissions/create)
│       └── _shared/              # Shared function modules
│           └── response.mjs      # Shared JSON response helper
├── src/                          # Backend business logic
│   ├── config/                   # Configuration
│   ├── database/                 # MongoDB connection
│   │   ├── connection.mjs        # Reusable MongoDB client (warm instance reuse)
│   │   └── indexes.mjs           # Database index initialization
│   ├── models/                   # Data models
│   ├── repositories/             # Data access layer
│   ├── services/                 # Business services
│   │   ├── admin-auth.mjs        # Administrator authentication service
│   │   └── submission-service.mjs # Property submission service
│   ├── security/                 # Security middleware
│   │   ├── password.mjs          # Argon2id password hashing
│   │   ├── session.mjs           # Session management (create, validate, revoke)
│   │   └── middleware.mjs        # Admin auth middleware for Netlify functions
│   ├── validators/               # Request validation
│   │   └── property-submission.mjs # Property submission validation
│   └── utils/                    # Shared utilities
├── scripts/                      # Deployment scripts
├── tests/                        # Automated tests
│   ├── unit/
│   ├── integration/
│   └── security/
├── docs/                         # Documentation
├── package.json
├── netlify.toml
├── .env.example
├── .gitignore
└── README.md
```

## Installation

1. Clone or copy the repository.
2. Install dependencies:

```bash
npm install
```

3. Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

4. Configure the following environment variables (see `.env.example` for descriptions):
   - `MONGODB_URI` - MongoDB Atlas connection string
   - `CLOUDINARY_*` - Cloudinary credentials (future phase)
   - `ADMIN_BOOTSTRAP_EMAIL` - Initial administrator email (required for auth)
   - `ADMIN_BOOTSTRAP_PASSWORD` - Initial administrator password (required for auth)
   - `SESSION_SECRET` - Session signing secret (required for auth)
   - `RATE_LIMIT_SALT` - Rate limiting hash salt
   - `RATE_LIMIT_MAX_SUBMISSIONS` - Max submissions per window per IP (default: 5)
   - `RATE_LIMIT_WINDOW_MS` - Rate limit window in ms (default: 3600000 / 1 hour)
   - `TRUSTED_ORIGINS` - Comma-separated list of allowed origins (production only)
   - `NODE_ENV` - Environment (development/production)

## Local Development

Netlify Functions do not run with `npm run dev` out of the box. Use the Netlify CLI:

```bash
npm install -g netlify-cli
netlify dev
```

The site will be available at `http://localhost:8888`.

### Authentication

**Bootstrap administrator:**
On first startup, the system checks `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` environment variables. If no admin exists with that email, one is created automatically with the provided password.

**Admin login:**
- URL: `http://localhost:8888/admin/login.html`
- POST `/api/admin/login` with `{ email, password }` and `credentials: "include"`
- On success, an HTTP-only, Secure, SameSite session cookie is set
- The admin dashboard at `/admin/index.html` checks session validity on load

**Admin logout:**
- POST `/api/admin/logout` with `credentials: "include"`
- Revokes all sessions and clears the cookie

**Session validation:**
- GET `/api/admin/session` with `credentials: "include"`
- Returns `{ authenticated: true/false, admin: { id, email, role } }`

### Property Submission

**Submit a property:**
- URL: `http://localhost:8888/list.html`
- POST `/api/submissions/create` with JSON body and `credentials: "include"`
- Required headers: `Idempotency-Key`, `x-submission-csrf`
- On success, returns `201` with `submissionReference` and `status: "pending"`
- All submissions remain pending until approved and published by an administrator

**Admin pending properties:**
- GET `/api/admin/properties/pending` with `credentials: "include"`
- Requires administrator authentication
- Returns paginated list of pending submissions sorted newest first

## Property Publishing

All property submissions start with `approvalStatus: "pending"` and `isPublished: false`. They are not publicly visible until an administrator explicitly approves AND publishes them. Publishing is a separate operation from approval.

**Publish a property:**
- URL: `POST /api/admin/properties/:id/publish`
- Requires: administrator session, valid CSRF token, trusted Origin
- Sets `isPublished: true`, records `publishedAt` and `publishedBy`
- Only works on properties with `approvalStatus: "approved"` and `isPublished: false`
- Returns 409 if already published or not approved

**Unpublish a property:**
- URL: `POST /api/admin/properties/:id/unpublish`
- Requires: administrator session, valid CSRF token, trusted Origin
- Sets `isPublished: false`, records `unpublishedAt` and `unpublishedBy`
- Only works on properties with `approvalStatus: "approved"` and `isPublished: true`
- Returns 409 if already unpublished or not approved

**Public properties listing:**
- URL: `GET /api/public/properties`
- No authentication required
- Returns only properties with `approvalStatus: "approved"` AND `isPublished: true`
- Supports pagination (`page`, `limit`), filtering (`state`, `city`, `neighbourhood`, `purpose`, `propertyType`, `minPrice`, `maxPrice`, `minBedrooms`), and sorting (`newest`, `price_asc`, `price_desc`)
- Page size capped at 50
- No internal fields (`_fingerprint`, `_id`, moderation history) are exposed

**Public property detail:**
- URL: `GET /api/public/properties/:id`
- No authentication required
- Returns a single property only if approved and published

## Property Inspection Booking

Visitors can request property inspections for published properties. Administrators manage confirmation, rescheduling, cancellation, and completion through the admin dashboard.

**Request an inspection:**
- URL: `POST /api/public/inspections`
- No authentication required
- Body: `{ propertyId, visitorName, visitorEmail, visitorPhone, preferredDate, preferredTime, alternativeDate?, message? }`
- Validates property is approved + published
- Rate limited by IP address
- Returns unique inspection reference with `status: "pending"`

**Admin inspection management:**
- `GET /api/admin/inspections` - List inspections (pagination, filters, search)
- `GET /api/admin/inspections/:id` - Inspection detail
- `POST /api/admin/inspections/:id/confirm` - Confirm pending inspection
- `POST /api/admin/inspections/:id/reschedule` - Reschedule appointment
- `POST /api/admin/inspections/:id/cancel` - Cancel with reason
- `POST /api/admin/inspections/:id/complete` - Mark completed
- All admin endpoints require session + CSRF + trusted Origin

**Status transitions:** pending → confirmed → rescheduled/completed/cancelled. Invalid transitions return 409.

## Customer Enquiries and Contact Management

Visitors can submit general enquiries through the contact page and property-specific enquiries through property detail pages. Administrators manage enquiries through the admin dashboard.

**Submit an enquiry:**
- URL: `POST /api/public/enquiries`
- No authentication required
- Body: `{ fullName, email, phone, category, message, propertyId?, source? }`
- Validates all fields, property (if supplied) must be approved + published
- Rate limited by IP address
- Returns unique enquiry reference with `status: "new"`

**Admin enquiry management:**
- `GET /api/admin/enquiries` - List enquiries (pagination, filters, search)
- `GET /api/admin/enquiries/:id` - Enquiry detail
- `POST /api/admin/enquiries/:id/status` - Update status (new → in_progress → awaiting_customer → resolved → closed, or → spam)
- `POST /api/admin/enquiries/:id/priority` - Update priority (low, normal, high, urgent)
- `POST /api/admin/enquiries/:id/assign` - Assign to administrator
- `POST /api/admin/enquiries/:id/notes` - Add internal note (admin-only)
- All admin endpoints require session + CSRF + trusted Origin

**Status transitions:** new → in_progress → awaiting_customer → resolved → closed, or new → spam, or resolved → in_progress. Invalid transitions return 409.

## Transactional Email Notifications

Phase 11 implements a secure, reliable transactional email notification system using a MongoDB-backed outbox pattern and Resend as the preferred provider.

**Email provider:** Resend (server-side API key, never exposed to frontend)

**Notification events:**
- Customer: property submission acknowledgement, inspection request acknowledgement, inspection confirmed/rescheduled/cancelled, enquiry acknowledgement
- Admin: new property submission, new inspection request, new customer enquiry

**API endpoints:**
- `POST /api/admin/notifications/process` - Process due notifications (worker, requires `EMAIL_WORKER_SECRET`)
- `GET /api/admin/notifications` - Notification delivery status diagnostics (admin session required)
- `GET /api/admin/notifications/list` - List notifications with pagination, filters, search (admin session required)
- `POST /api/admin/notifications/:id/retry` - Retry a failed notification (admin session + CSRF + Origin required)

**Notification monitoring dashboard:**
- View notification delivery status with overview stats (total, pending, delivered, failed)
- Filter by status, event type, or search by reference/recipient
- Paginated notification records table
- View notification details in a modal
- Retry failed or permanently failed notifications

**Environment variables:**
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME`
- `APP_BASE_URL`, `ADMIN_NOTIFICATION_EMAIL`, `EMAIL_WORKER_SECRET`

If email is not configured, business operations still succeed — notifications are queued but do not block submissions, inspections, or enquiries.

## Production Deployment

### 1. Prerequisites

Before deploying to production, ensure the following are configured:

- **MongoDB Atlas**: A running MongoDB cluster with network access configured for Netlify outbound IPs.
- **Cloudinary**: A Cloudinary account with image upload enabled.
- **Resend**: A Resend account with a verified sender domain for transactional email.
- **Netlify account**: Connected to this repository.

### 2. Environment Variables

Configure the following in Netlify (Site settings > Environment variables):

| Variable | Description | Required |
|----------|-------------|----------|
| `MONGODB_URI` | MongoDB Atlas connection string | Yes |
| `MONGODB_DB_NAME` | Database name (default: `apex_properties`) | No |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name | Yes |
| `CLOUDINARY_API_KEY` | Cloudinary API key | Yes |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret | Yes |
| `CLOUDINARY_UPLOAD_FOLDER` | Cloudinary upload folder | No |
| `ADMIN_BOOTSTRAP_EMAIL` | Initial administrator email | Yes |
| `ADMIN_BOOTSTRAP_PASSWORD` | Initial administrator password (12+ chars) | Yes |
| `SESSION_SECRET` | Session signing secret (32+ chars) | Yes |
| `RATE_LIMIT_SALT` | Rate limiting hash salt | Yes |
| `RATE_LIMIT_MAX_SUBMISSIONS` | Max submissions per window per IP | No |
| `RATE_LIMIT_WINDOW_MS` | Rate limit window in ms | No |
| `TRUSTED_ORIGINS` | Comma-separated allowed origins | Yes |
| `SESSION_TTL_MS` | Session TTL in milliseconds | No |
| `RESEND_API_KEY` | Resend API key | No* |
| `RESEND_FROM_EMAIL` | Verified sender email address | No* |
| `RESEND_FROM_NAME` | Sender display name | No |
| `APP_BASE_URL` | Application base URL for email links | No* |
| `ADMIN_NOTIFICATION_EMAIL` | Admin notification recipient | No* |
| `EMAIL_WORKER_SECRET` | Notification worker authorization secret | No* |
| `AWS_LAMBDA_JS_RUNTIME` | Netlify function runtime (`nodejs24.x`) | Yes |
| `NODE_ENV` | Environment (`production`) | Yes |

\* Email features work without these (notifications are queued), but emails will not be delivered.

### 3. Deployment Steps

1. Connect your repository to Netlify.
2. Configure all required environment variables.
3. Deploy the repository.
4. Verify the health endpoint: `https://your-site.netlify.app/api/health`
5. Bootstrap the administrator account (see below).
6. Verify all API redirects resolve correctly.

### 4. Administrator Bootstrap

On first startup with `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` configured, the system creates the initial administrator account. After provisioning, these environment variables can be removed.

### 5. Node.js Runtime

The application requires Node.js >= 24.7.0 (for `crypto.argon2id` support).
The `crypto.argon2Sync` API used for Argon2id password hashing was added in
Node.js v24.7.0 and is NOT available on Node.js 20.x. The `package.json`
`engines` field specifies `>=24.7.0`.

Per official Netlify documentation, the Node.js function runtime is controlled
by the `AWS_LAMBDA_JS_RUNTIME` environment variable set in the Netlify UI
(or by the build's Node.js version, with Node.js 24 as the fallback default).
The `runtime` key in `netlify.toml` does NOT control the function runtime.

**Required Netlify environment variable:**
- `AWS_LAMBDA_JS_RUNTIME=nodejs24.x` — set in Netlify Site settings >
  Environment variables (UI, CLI, or API).

If Netlify does not yet support the `nodejs24.x` runtime, deployment is
blocked until that runtime is available. Do not downgrade to `nodejs20.x`,
as password hashing and verification will throw at runtime. Do not replace
Argon2id with a weaker password-hashing mechanism.

### 6. Database Indexes

All database indexes are defined in `src/database/indexes.mjs` and are created idempotently. The `ensurePropertyIndexes()` function should be called during application initialization.

### 7. Security Headers

Netlify automatically applies security headers defined in `netlify.toml`:
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Content-Security-Policy` (restrictive, allows Cloudinary for image uploads)
- `Permissions-Policy` (disables camera, microphone, geolocation)
- `Strict-Transport-Security` (admin routes only)

### 8. Health Checks

The `/api/health` endpoint reports service availability including database connectivity status without exposing credentials or internal details.


1. Connect your repository to Netlify.
2. Configure the following environment variables in Netlify (Site settings > Environment variables):
   - `MONGODB_URI`
   - `CLOUDINARY_CLOUD_NAME`
   - `CLOUDINARY_API_KEY`
   - `CLOUDINARY_API_SECRET`
   - `ADMIN_BOOTSTRAP_EMAIL`
   - `ADMIN_BOOTSTRAP_PASSWORD`
   - `SESSION_SECRET`
   - `RATE_LIMIT_SALT`
   - `NODE_ENV=production`
3. Deploy.

## Testing

```bash
npm test
npm run test:unit
npm run test:integration
npm run lint
```

## Development Roadmap

- **Phase 01** (complete): Project reconnaissance and architecture audit
- **Phase 02** (complete): Project restructuring and backend foundation
- **Phase 02.1** (complete): Frontend CSS, JavaScript and asset path correction
- **Phase 03** (complete): Administrator authentication (Argon2id, sessions, cookies, rate limiting)
- **Phase 04** (complete): Property submission API (idempotency, IP rate limiting, validation, duplicate detection)
- **Phase 05** (complete): Admin approval/rejection API (separate from publication)
- **Phase 06** (complete): Cloudinary property image upload and management
- **Phase 07** (complete): Admin dashboard UI integration (property details, approval, rejection, moderation history)
- **Phase 08** (complete): Publication API and public property listing
- **Phase 09** (complete): Property inspection booking system
- **Phase 10** (complete): Customer enquiries and contact management
- **Phase 11** (complete): Transactional email notification system
- **Phase 12** (complete): Admin notification monitoring dashboard
- **Phase 13** (complete): Production readiness, live integration and deployment verification
- **Phase 14** (complete): Production operations, backup, recovery and scheduled maintenance
- **Phase 15** (complete): Staging deployment preparation and acceptance testing documentation
- **Phase 16** (complete): Runtime compatibility correction (Node.js >=24.7.0 / nodejs24.x), Playwright test infrastructure fixes, staging documentation
- **Phase 17** (in progress): Live staging deployment and end-to-end acceptance testing — requires staging credentials and Netlify access

## Staging Deployment

A separate staging environment must be provisioned before live verification:

1. **Netlify staging site** — separate site from production, connected to this repository.
2. **MongoDB staging database** — named `apex_staging`, isolated from production.
3. **Cloudinary staging** — isolated staging folder `apex-staging`, separate from production.
4. **Resend staging** — separate Resend account and verified sender identity.
5. **Staging environment variables** — all variables from `.env.example` set in Netlify with staging values only.
6. **Staging administrator account** — bootstrapped via `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD`.

### Staging environment variables (Netlify Site settings > Environment variables)

| Variable | Staging value | Required |
|----------|---------------|----------|
| `MONGODB_URI` | Staging MongoDB Atlas URI (`.../apex_staging?retryWrites=true&w=majority`) | Yes |
| `MONGODB_DB_NAME` | `apex_staging` | No |
| `CLOUDINARY_CLOUD_NAME` | Staging Cloudinary cloud name | Yes |
| `CLOUDINARY_API_KEY` | Staging Cloudinary API key | Yes |
| `CLOUDINARY_API_SECRET` | Staging Cloudinary API secret | Yes |
| `CLOUDINARY_UPLOAD_FOLDER` | `apex-staging` | No |
| `ADMIN_BOOTSTRAP_EMAIL` | Staging admin email | Yes |
| `ADMIN_BOOTSTRAP_PASSWORD` | Staging admin password (12+ chars) | Yes |
| `SESSION_SECRET` | Strong random string (32+ chars) | Yes |
| `RATE_LIMIT_SALT` | Strong random string | Yes |
| `TRUSTED_ORIGINS` | Staging origin(s) only (e.g. Netlify staging URL) | Yes |
| `RESEND_API_KEY` | Staging Resend API key | No* |
| `RESEND_FROM_EMAIL` | Staging verified sender email | No* |
| `APP_BASE_URL` | Staging application base URL | No* |
| `ADMIN_NOTIFICATION_EMAIL` | Staging admin notification email | No* |
| `EMAIL_WORKER_SECRET` | Strong random string | No* |
| `AWS_LAMBDA_JS_RUNTIME` | `nodejs24.x` | Yes |
| `NODE_ENV` | `staging` | Yes |

\* Email features work without these (notifications are queued), but emails will not be delivered.

### Running acceptance tests against staging

```bash
BASE_URL=https://<staging-site>.netlify.app \
ADMIN_EMAIL=<staging-admin> \
ADMIN_PASSWORD=<staging-password> \
npm run test:e2e
```

## Important Notes

- Administrator authentication is implemented. The admin login page (`site/admin/login.html`) connects to the real `/api/admin/login` endpoint.
- Property submission is implemented. The list page (`site/list.html`) connects to the real `/api/submissions/create` endpoint with idempotency, CSRF, rate limiting, and Cloudinary image upload.
- Admin moderation is implemented. The admin dashboard can retrieve property details, approve pending properties, and reject pending properties with a required reason via:
  - `GET /api/admin/properties/:id` - Property details (includes image metadata)
  - `POST /api/admin/properties/:id/approve` - Approve property
  - `POST /api/admin/properties/:id/reject` - Reject property
- All submissions are stored with `approvalStatus: "pending"` and `isPublished: false`. They are not publicly visible until approved and published by an administrator.
- Legacy seller authentication pages are archived in `archive/legacy-seller-auth/` and are NOT exposed through the public website.
- No real credentials or secrets are stored in this repository.
- The health-check endpoint (`/api/health`) confirms function responsiveness and database connectivity without exposing credentials.
- Passwords are hashed with Argon2id using Node.js built-in `crypto` module (no external bcrypt dependency). Requires Node.js >= 24.7.0.
- Sessions are stored in MongoDB with HTTP-only, Secure, SameSite cookies.
- Cloudinary media upload is implemented. Property images are uploaded directly to Cloudinary via signed URLs. Image metadata (public ID, URL, format, dimensions, size) is stored alongside the property record. Image URLs are server-side verified before property creation.
- Transactional email notifications are implemented via Resend with a MongoDB-backed outbox pattern for reliability. Notifications are queued even if the email provider is not configured, so business operations never fail due to email delivery issues.
- Notification delivery is processed by a scheduled Netlify function every 5 minutes via `POST /api/admin/notifications/process`.
- Cloudinary orphan upload cleanup runs daily at 2 AM UTC via `POST /api/admin/uploads/cleanup`.
- System operations monitoring is available in the admin dashboard under "System Operations", showing database status, notification queue status, and recent security events.
- Database backup and recovery documentation is available at `docs/DATABASE-BACKUP-AND-RECOVERY.md`.
- Database restore verification script is available at `scripts/verify-database.mjs`.
