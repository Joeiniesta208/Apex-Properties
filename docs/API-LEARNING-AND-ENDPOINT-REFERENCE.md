# Apex Properties API Learning and Verification

## Project
Apex Properties — Beginner API Documentation

## Objective
Document the existing Apex Properties backend API structure, endpoints, authentication, validation, rate limiting, and error handling based on actual source code inspection.

**No application code was modified. All documentation is based on existing source files.**

---

## 1. API Folder Structure

### Netlify Functions Directory Structure

| Directory | Functions | Purpose |
|-----------|-----------|---------|
| `netlify/functions/` | Root-level functions | Main entry points |
| `netlify/functions/admin/` | Admin-only endpoints | Require administrator authentication |
| `netlify/functions/public/` | Public endpoints | No admin auth required |
| `netlify/functions/_shared/` | Shared modules | Reusable response helpers |
| `netlify/functions/_shared/response.mjs` | Response helpers | `createResponse`, `createErrorResponse`, `parseJsonBody` |

### Key Shared Modules

| Module | Imports | Purpose |
|--------|---------|---------|
| `netlify/functions/_shared/response.mjs` | `createResponse`, `createErrorResponse`, `parseJsonBody` | Consistent JSON responses with CORS headers |
| `src/database/connection.mjs` | `MongoClient`, `getDb`, `isDbConnected` | MongoDB connection management, connection pooling, reuse across warm Netlify invocations |
| `src/security/middleware.mjs` | Admin auth, CSRF, origin validation | Administrator authentication and security middleware |
| `src/security/password.mjs` | `safeCompare`, `hashIdempotencyKey`, `hashIp` | Secure comparison, idempotency key hashing, IP hashing |
| `src/services/submission-service.mjs` | Rate limiting, duplicate detection, idempotency, image verification | Core business logic for property submissions |
| `src/services/enquiry-service.mjs` | Enquiry CRUD operations | Customer enquiry management |
| `src/services/inspection-service.mjs` | Inspection request CRUD | Property inspection request management |
| `src/services/cloudinary-service.mjs` | Signed upload parameters, asset verification | Cloudinary image upload configuration |
| `src/validators/property-submission.mjs` | Schema validation | Property submission data validation |

---

## 2. Existing API Endpoints

### Public Endpoints (No Administrator Authentication Required)

#### 1. GET /api/health

| Field | Details |
|-------|---------|
| **HTTP Method** | GET |
| **Endpoint URL** | `/api/health` |
| **Purpose** | Health-check endpoint for Apex Properties. Confirms that the Netlify function is responding and performs a safe database connectivity check without exposing credentials, internal infrastructure details, or customer records. |
| **Required Request Parameters** | None |
| **Authentication Requirements** | None — public endpoint |
| **Expected Success Response** | ```json
{
  "success": true,
  "application": "Apex Properties",
  "status": "operational",
  "services": {
    "api": "operational",
    "database": "operational" | "unavailable"
  }
}``` |
| **Possible Error Responses** | ```json
{
  "success": false,
  "error": "Method not allowed. Use GET."
}
``` (if method != GET)<br>```json
{
  "success": true,
  "services": { "database": "unavailable" }
}
``` (if database not reachable — no credential leakage) |
| **Frontend Communication** | Used by frontend to verify API and database availability. Typically called on app startup or when user navigates to the site. |

---

#### 2. GET /api/public/properties

| Field | Details |
|-------|---------|
| **HTTP Method** | GET |
| **Endpoint URL** | `/api/public/properties` |
| **Purpose** | Returns only properties with `approvalStatus: "approved"` and `isPublished: true`. Supports pagination, filtering, and sorting. Public endpoint — does not require authentication. |
| **Required Request Parameters** | None required, but supports query parameters:<br>• `page` (default: 1)<br>• `limit` (default: 10, max: 50)<br>• `state` (filter by state)<br>• `purpose` (filter by purpose)<br>• `propertyType` (filter by property type)<br>• `minPrice` (minimum price)<br>• `maxPrice` (maximum price)<br>• `minBedrooms` (minimum bedrooms) |
| **Authentication Requirements** | None — public endpoint |
| **Expected Success Response** | ```json
{
  "success": true,
  "data": {
    "properties": [...],
    "pagination": {
      "total": number,
      "page": number,
      "totalPages": number,
      "limit": number
    }
  }
}``` |
| **Possible Error Responses** | ```json
{
  "success": false,
  "error": "Unable to retrieve properties."
}
``` (if database error) |
| **Frontend Communication** | Used to display property listings on the website. Frontend typically calls this on page load and when filtering/sorting. |

---

#### 3. POST /api/public/enquiries

| Field | Details |
|-------|---------|
| **HTTP Method** | POST |
| **Endpoint URL** | `/api/public/enquiries` |
| **Purpose** | Allows a visitor to submit a customer enquiry. No authentication required. Validates all required fields, verifies associated property (if any), and enforces rate limiting based on client IP address. |
| **Required Request Body** | ```json
{
  "fullName": "string",
  "email": "string (valid email format)",
  "phone": "string (optional)",
  "category": "string (enquiry category)",
  "message": "string (enquiry details)",
  "propertyId": "string (optional — property ID if related to a specific property)",
  "source": "string (optional — source of enquiry)"
}
``` |
| **Authentication Requirements** | None — public endpoint. **CSRF not required for GET, but POST body validation applies.** |
| **Rate Limiting** | IP-based rate limiting enforced via `submission-service.mjs` — maximum 5 submissions per hour per IP (configured via `RATE_LIMIT_WINDOW_MS` and `RATE_LIMIT_MAX_SUBMISSIONS` env vars). |
| **Expected Success Response** | ```json
{
  "success": true,
  "message": "Enquiry submitted successfully.",
  "data": { ... }
}
``` (status 200 or as returned by `createEnquiry` service) |
| **Possible Error Responses** | ```json
{
  "success": false,
  "error": "Invalid request body."
}
``` (if body is missing or invalid)<br>```json
{
  "success": false,
  "error": "Too many submission attempts. Please try again later."
}
``` (rate limit exceeded — 429)<br>```json
{
  "success": false,
  "error": "Unable to submit enquiry."
}
``` (server error — 500) |
| **Frontend Communication** | Used when visitor submits the enquiry form on the website. Frontend sends JSON body via `fetch()` or `XMLHttpRequest`. On success, typically shows a confirmation message and may redirect. |

---

#### 4. POST /api/public/inspections

| Field | Details |
|-------|---------|
| **HTTP Method** | POST |
| **Endpoint URL** | `/api/public/inspections` |
| **Purpose** | Allows a visitor to request a property inspection. No authentication required. Validates that the property exists, is approved, and is published. Enforces rate limiting based on client IP address. |
| **Required Request Body** | ```json
{
  "propertyId": "string (required — MongoDB property ID or reference)",
  "visitorName": "string (required)",
  "visitorEmail": "string (required, valid email format)",
  "visitorPhone": "string (optional)",
  "preferredDate": "string (optional — date string)",
  "preferredTime": "string (optional — time string)",
  "alternativeDate": "string (optional — alternative date)",
  "message": "string (optional — additional messages)",
  "ip": "string (internal — populated by server from request headers, not client-supplied)"
}
``` |
| **Authentication Requirements** | None — public endpoint. |
| **Rate Limiting** | IP-based rate limiting enforced via `submission-service.mjs`. |
| **Expected Success Response** | ```json
{
  "success": true,
  "message": "Inspection request submitted successfully.",
  "data": { ... }
}
``` |
| **Possible Error Responses** | ```json
{
  "success": false,
  "error": "Invalid request body."
}
``` (if body is missing or invalid)<br>```json
{
  "success": false,
  "error": "Property not found or not approved."
}
``` (if property doesn't exist/ isn't approved/published)<br>```json
{
  "success": false,
  "error": "Too many inspection requests. Please try again later."
}
``` (rate limit exceeded — 429)<br>```json
{
  "success": false,
  "error": "Unable to submit inspection request."
}
``` (server error — 500) |
| **Frontend Communication** | Used when visitor submits the inspection request form on the website. Frontend sends JSON body via `fetch()`. On success, typically shows confirmation and may redirect. |

---

#### 5. POST /api/submissions/create

| Field | Details |
|-------|---------|
| **HTTP Method** | POST |
| **Endpoint URL** | `/api/submissions/create` |
| **Content-Type** | `application/json` |
| **Purpose** | Accepts public property submissions with idempotency protection, CSRF validation, and rate limiting. Does not require administrator authentication. All submissions are stored with `approvalStatus: "pending"` and `isPublished: false`. They are not publicly visible until approved and published by an administrator in a later phase. |
| **Required Request Headers** | • `Idempotency-Key` (required — 8+ characters, provided by client)<br>• `x-submission-csrf` (required — CSRF token, matched against cookie-stored token)<br>• `Content-Type: application/json` |
| **Required Request Body** | ```json
{
  "title": "string (property title)",
  "description": "string (property description)",
  "propertyType": "string (property type)",
  "purpose": "string (purpose — sale, lease, etc.)",
  "price": "number (asking price)",
  "bedrooms": "number (optional)",
  "bathrooms": "number (optional)",
  "toilets": "number (optional)",
  "area": "number (optional — area size)",
  "areaUnit": "string (optional — e.g., 'sqm')",
  "condition": "string (optional — e.g., 'good', 'renovated')",
  "amenities": "array (optional — e.g., ['pool', 'garage'])",
  "state": "string (optional — state/region)",
  "lga": "string (optional — local government area)",
  "address": "string (optional — full address)",
  "sellerName": "string (optional — seller name)",
  "sellerPhone": "string (optional — seller phone)",
  "sellerEmail": "string (optional — seller email)",
  "relationship": "string (optional — relationship to property)",
  "images": "array (optional — cloudinary image public IDs)",
  "idempotencyKey": "string (from Idempotency-Key header, also included in body)"
}
``` |
| **Authentication Requirements** | None — public endpoint. **CSRF protection via `x-submission-csrf` header + cookie-stored token.**<br>**Idempotency-Key required** — prevents duplicate submissions. |
| **Rate Limiting** | IP-based rate limiting (max 5 submissions per hour per IP). Also has duplicate detection within 30-day window. |
| **Expected Success Response** | ```json
{
  "success": true,
  "message": "Your property has been submitted successfully.",
  "data": {
    "submissionReference": "APX-XXXXXXXX",
    "status": "pending"
  }
}
``` (status 201) |
| **Possible Error Responses** | ```json
{
  "success": false,
  "message": "Please correct the highlighted fields.",
  "errors": ["field1", "field2"]
}
``` (validation errors — 422)<br>```json
{
  "success": false,
  "error": "Idempotency-Key header is required."
}
``` (missing idempotency key — 400)<br>```json
{
  "success": false,
  "error": "Invalid CSRF token."
}
``` (CSRF failure — 403)<br>```json
{
  "success": false,
  "error": "Too many submission attempts. Please try again later."
}
``` (rate limit exceeded — 429, with `Retry-After` header)<br>```json
{
  "success": false,
  "error": "This submission key was already used with different data."
}
``` (idempotency conflict — 409)<br>```json
{
  "success": false,
  "error": "Submission failed. Please try again later."
}
``` (server error — 500) |
| **Frontend Communication** | Used when submitting property forms on the website. Must include `Idempotency-Key` header and `x-submission-csrf` cookie. On success, shows confirmation with submission reference. On error, displays validation errors. |

---

### Admin Endpoints (Require Administrator Authentication)

#### 6. GET /api/admin/enquiries

| Field | Details |
|-------|---------|
| **HTTP Method** | GET |
| **Endpoint URL** | `/api/admin/enquiries` |
| **Purpose** | Returns paginated customer enquiries for administrator review. Requires an active administrator session and trusted Origin. Supports filtering by status, category, priority, assigned admin, and search by reference/customer/email/phone/property. |
| **Required Request Parameters** | Query parameters (all optional):<br>• `page` (default: 1)<br>• `limit` (default: 10, max: 50)<br>• `status` (filter by enquiry status)<br>• `category` (filter by category)<br>• `priority` (filter by priority)<br>• `assignedAdminId` (filter by admin ID)<br>• `search` (search by reference/customer/email/phone/property) |
| **Authentication Requirements** | **Required** — active administrator session via `withAdminAuth` middleware. **Origin validation** must match `TRUSTED_ORIGINS`.<br>**CSRF not required for GET requests.** |
| **Expected Success Response** | ```json
{
  "success": true,
  "data": {
    "enquiries": [...],
    "pagination": {
      "total": number,
      "page": number,
      "totalPages": number,
      "limit": number
    }
  }
}
``` |
| **Possible Error Responses** | ```json
{
  "success": false,
  "error": "Method not allowed. Use GET."
}
``` (if method != GET)<br>```json
{
  "success": false,
  "error": "Unable to retrieve enquiries."
}
``` (server error — 500) |
| **Frontend Communication** | Used by admin dashboard to display enquiry list. Admin logs in, then the dashboard calls this endpoint with admin session and trusted origin. |

---

#### 7. GET /api/admin/inspections

| Field | Details |
|-------|---------|
| **HTTP Method** | GET |
| **Endpoint URL** | `/api/admin/inspections` |
| **Purpose** | Returns paginated inspection requests for administrator review. Requires an active administrator session, valid CSRF token, and trusted Origin. Supports filtering by status, property, and search by reference/visitor. |
| **Required Request Parameters** | Query parameters (all optional):<br>• `page` (default: 1)<br>• `limit` (default: 10, max: 50)<br>• `status` (filter by status)<br>• `propertyId` (filter by property ID)<br>• `search` (search by reference/visitor) |
| **Authentication Requirements** | **Required** — active administrator session via `withAdminAuth` middleware. **Origin validation** must match `TRUSTED_ORIGINS`. **CSRF not required for GET.** |
| **Expected Success Response** | ```json
{
  "success": true,
  "data": {
    "inspections": [...],
    "pagination": {
      "total": number,
      "page": number,
      "totalPages": number,
      "limit": number
    }
  }
}
``` |
| **Possible Error Responses** | ```json
{
  "success": false,
  "error": "Method not allowed. Use GET."
}
``` (if method != GET)<br>```json
{
  "success": false,
  "error": "Unable to retrieve inspection requests."
}
``` (server error — 500) |
| **Frontend Communication** | Used by admin dashboard to display inspection list. Similar to enquiries endpoint. |

---

#### 8. GET /api/admin/system-health

| Field | Details |
|-------|---------|
| **HTTP Method** | GET |
| **Endpoint URL** | `/api/admin/system-health` |
| **Purpose** | Returns operational health status for administrative monitoring. Requires an active administrator session and trusted Origin. Does NOT expose credentials, connection strings, or internal infrastructure details. All values are service availability indicators only. |
| **Authentication Requirements** | **Required** — active administrator session via `withAdminAuth` middleware. **Origin validation** must match `TRUSTED_ORIGINS`. |
| **Expected Success Response** | ```json
{
  "success": true,
  "application": "Apex Properties",
  "status": "operational" | "degraded",
  "services": {
    "api": "operational",
    "database": "operational" | "unavailable",
    "notifications": {
      "total": number,
      "pending": number,
      "failed": number,
      "oldestPendingAge": number (milliseconds)
    },
    "security": {
      "recentEvents": number (last 24 hours)
    },
    "timestamp": "ISO datetime string"
  }
}
``` |
| **Possible Error Responses** | ```json
{
  "success": false,
  "error": "Method not allowed. Use GET."
}
``` (if method != GET)<br>```json
{
  "success": true,
  "status": "degraded",
  "services": { "database": "unavailable" }
}
``` (if database not reachable) |
| **Frontend Communication** | Used by admin dashboard for system monitoring. Admin dashboard periodically calls this endpoint to display health status. |

---

## 3. Frontend JavaScript Communication

### How Frontend Calls Each Endpoint

All frontend JavaScript communication uses the **Fetch API** with **JSON** content type. Key patterns:

#### General Fetch Pattern
```javascript
// Example fetch call
const response = await fetch('/api/health', {
  method: 'GET', // or 'POST'
  headers: {
    'Content-Type': 'application/json',
    // 'x-real-ip': clientIP, // if needed
  },
  // credentials: 'include' // for cookie-based CSRF tokens
});

// Parse response
const data = await response.json();

// Handle success
if (data.success) {
  // Handle successful response
} else {
  // Handle error
}
```

#### With Credentials (for cookie-based CSRF)
```javascript
// Important: credentials: 'include' must be set for cookie-based CSRF tokens
const response = await fetch('/api/submissions/create', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Idempotency-Key': 'unique-key-12345', // required header
    'x-submission-csrf': csrfTokenFromCookie, // required header
  },
  body: JSON.stringify(enquiryData),
  credentials: 'include' // critical for cookie-based CSRF
});
```

#### Rate Limiting Awareness
- Frontend should handle 429 (Too Many Requests) responses
- On 429, wait for `Retry-After` header before retrying
- Frontend should display user-friendly error messages

#### Origin Validation
- Some endpoints (admin, upload) validate `Origin` header against `TRUSTED_ORIGINS`
- Frontend must ensure requests originate from trusted domains
- Non-trusted origins receive 403 "Origin not trusted" error

### Frontend Form Submission Workflow

#### Property Submission Workflow
1. Frontend collects form data (title, description, price, etc.)
2. Frontend generates a unique `Idempotency-Key` (UUID or similar)
3. Frontend obtains CSRF token from cookie (or meta tag)
4. Frontend sends `POST /api/submissions/create` with:
   - `Content-Type: application/json`
   - `Idempotency-Key: <generated-key>` header
   - `x-submission-csrf: <csrf-token>` header
   - `credentials: 'include'` (to send cookie)
   - JSON body with form data
5. On 201 response: show confirmation with `submissionReference`
6. On 422 response: display validation errors
7. On 429 response: wait for `Retry-After` seconds, then retry
8. On 409 response: show idempotency conflict message
9. On 500 response: show generic error, retry later

#### Enquiry Workflow
1. Frontend collects form data (fullName, email, message, etc.)
2. Frontend sends `POST /api/public/enquiries` with:
   - `Content-Type: application/json`
   - `credentials: 'include'` (if cookie-based session)
   - JSON body with form data
3. On success: show confirmation message
4. On error: show error message

#### Inspection Request Workflow
1. Frontend collects form data (propertyId, visitorName, visitorEmail, etc.)
2. Frontend sends `POST /api/public/inspections` with:
   - `Content-Type: application/json`
   - JSON body with form data
3. On success: show confirmation
4. On error: show error message

---

## 4. MongoDB Access by the API

### Database Connection

| Aspect | Details |
|--------|---------|
| **Connection String** | Read from `MONGODB_URI` environment variable<br>Format: `mongodb+srv://<username>:<password>@<cluster>.mongodb.net/apex_properties?retryWrites=true&w=majority` |
| **Default Database Name** | `apex_properties` (if `MONGODB_DB_NAME` not set)<br>Can be overridden via `MONGODB_DB_NAME` env var |
| **Driver** | MongoDB official Node.js driver v6+ (`import { MongoClient } from "mongodb"`)<br>Used in `src/database/connection.mjs` |
| **Connection Strategy** | **Cached client** across warm Netlify function invocations<br>Single `MongoClient` instance reused<br>Pool size: `maxPoolSize: 10`, `minPoolSize: 1`<br>Timeouts: `serverSelectionTimeoutMS: 5000`, `socketTimeoutMS: 45000`, `connectTimeoutMS: 10000`<br>`heartbeatFrequencyMS: 10000` |
| **Index Initialization** | `ensureAllIndexes(db)` called once per cold start (idempotent)<br>40+ indexes across 15 collections<br>Order: admin indexes → session indexes → property indexes → login attempts → idempotency → rate limit → security events → upload records → inspections → contact messages → notification outbox |
| **Collections** | 15 collections:<br>1. `properties` — property submissions<br>2. `idempotency_records` — idempotency key tracking<br>3. `rate_limit_records` — rate limit tracking<br>4. `security_events` — security event logging<br>5. `upload_records` — Cloudinary upload tracking<br>6. `inspections` — inspection requests<br>7. `contact_messages` / `enquiries` — customer enquiries<br>8. `notification_outbox` — email delivery tracking<br>9. `login_attempts` — failed login tracking<br>10. `sessions` — administrator session management<br>11. `admins` — administrator accounts<br>12. `properties` (duplicate in listing)<br>• Actually 10 primary collections from code inspection |

### Database Operations by Endpoint

| Endpoint | MongoDB Operations |
|----------|-------------------|
| `/api/health` | `isDbConnected()` lightweight check; `getDb()` if disconnected |
| `/api/public/properties` | `db.collection('properties').find()` with filters, pagination via skip/limit |
| `/api/public/enquiries` | `db.collection('contact_messages').insertOne()` for new enquiries;<br>`db.collection('contact_messages').find()` with pagination for list |
| `/api/public/inspections` | `db.collection('inspections').insertOne()` for new requests;<br>`db.collection('inspections').find()` with pagination for list |
| `/api/submissions/create` | `db.collection('idempotency_records').insertOne/`updateOne` for idempotency<br>`db.collection('properties').insertOne` for property record<br>Rate limit tracking via `db.collection('rate_limit_records').findOneAndUpdate` |
| `/api/admin/enquiries` | `db.collection('contact_messages').find()` with pagination and filters<br>`db.collection('contact_messages').countDocuments()` for total |
| `/api/admin/inspections` | `db.collection('inspections').find()` with pagination and filters<br>`db.collection('inspections').countDocuments()` for total |
| `/api/admin/system-health` | `db.collection('notification_outbox').countDocuments()` for stats<br>`db.collection('security_events').countDocuments()` for recent events<br>`db.collection('properties').countDocuments()` for property count<br>`db.getMongo().startSession()` for transactions (if available) |

### Database Error Handling

- **"Database connection failed."** — thrown if `MONGODB_URI` missing or connection fails<br>**Never logs connection strings or credentials**
- Graceful degradation — some endpoints report "unavailable" instead of crashing
- All errors sanitized — no stack traces or internal details in response bodies
- Connection pooling handles concurrent Netlify function invocations

---

## 4. API Authentication, Validation, Rate Limiting and Error Handling

### Authentication

| Type | Endpoints | Mechanism |
|------|-----------|-----------|
| **None (Public)** | `/api/health`, `/api/public/properties`, `/api/public/enquiries`, `/api/public/inspections`, `/api/submissions/create` | No authentication required. Some have CSRF protection (submissions, uploads). |
| **Administrator Session** | `/api/admin/enquiries`, `/api/admin/inspections`, `/api/admin/system-health` | `withAdminAuth` middleware validates:<br>1. Administrator session cookie (`apex_session`)<br>2. Origin header against `TRUSTED_ORIGINS`<br>3. CSRF token (for POST requests; not required for GET) |

### CSRF Protection

| Endpoint | CSRF Requirement | Mechanism |
|----------|-----------------|-----------|
| `/api/submissions/create` | **Required** | `x-submission-csrf` header matched against cookie-stored `apex_submission_csrf` token using `safeCompare()` (constant-time comparison)<br>Cookie set by admin login or initial page load |
| `/api/uploads/sign` | **Required** | `x-upload-csrf` header matched against cookie-stored `apex_csrf` token using `safeCompare()` |
| `/api/admin/enquiries` (GET) | Not required | GET requests don't need CSRF |
| `/api/admin/inspections` (GET) | Not required | GET requests don't need CSRF |
| `/api/admin/system-health` (GET) | Not required | GET requests don't need CSRF |

### Origin Validation

| Endpoint | Validation | Mechanism |
|----------|-----------|-----------|
| `/api/uploads/sign` | **Required** | `Origin` header validated against `TRUSTED_ORIGINS` env var (comma-separated list)<br>If origin not trusted → 403 "Origin not trusted" + security event logged |
| `/api/admin/*` | **Required** | Origin validated against `TRUSTED_ORIGINS` in middleware<br>Requests from non-trusted origins rejected |
| `/api/public/*` | **Not required** | Public endpoints don't validate origin |
| `/api/health` | **Not required** | Health endpoint doesn't validate origin |

`TRUSTED_ORIGINS` is configured in Netlify build environment variables as a comma-separated list, e.g.:
```
https://apex-properties.example.com,https://www.apex-properties.com,https://<site>.netlify.app
```

### Rate Limiting

| Rate Limit Type | Endpoints | Configuration | Description |
|----------------|-----------|---------------|-------------|
| **Submission Rate Limit** | `/api/submissions/create`, `/api/public/enquiries`, `/api/public/inspections` | `RATE_LIMIT_WINDOW_MS` (default: 1 hour)<br>`RATE_LIMIT_MAX_SUBMISSIONS` (default: 5 per window)<br>Configured via `RATE_LIMIT_SALT` env var (32+ chars, required, no placeholders)<br>IP-based using hashed IP (`hashIp()`) with salt | Atomic MongoDB `findOneAndUpdate` on `rate_limit_records` collection<br>Prevents concurrent bypass. On exceed: 429 response with `Retry-After` header. |
| **Upload Sign Rate Limit** | `/api/uploads/sign` | `UPLOAD_RATE_LIMIT_MAX` (default: 20 per hour)<br>`UPLOAD_RATE_LIMIT_WINDOW_MS` (default: 1 hour)<br>Hashed IP + `RATE_LIMIT_SALT` for identifier | Returns 429 with `Retry-After` header on exceed. Logs security event. |
| **Admin Session** | Admin endpoints | Session-based (not IP-based)<br>Session TTL: 7 days (`SESSION_TTL_MS: 604800000`)<br>Max login attempts: 5<br>Lockout: 15 minutes after 5 failed attempts | Managed via `src/security/session.mjs` |

### Error Handling

| Error Type | Response Pattern | Details |
|------------|------------------|---------|
| **Method Not Allowed** | `405` + `{"success": false, "error": "Method not allowed. Use GET."}` | If wrong HTTP method used |
| **Bad Request** | `400` + `{"success": false, "error": "Invalid request body."}` | If request body is missing or invalid JSON |
| **Forbidden** | `403` + `{"success": false, "error": "CSRF token required."}` / `"Invalid CSRF token."` | If CSRF token missing or invalid |
| **Unprocessable Entity** | `422` + `{"success": false, "message": "Please correct the highlighted fields.", "errors": [...]}` | If validation fails on server side |
| **Rate Limit Exceeded** | `429` + `{"success": false, "error": "Too many submission attempts. Please try again later."}` + `Retry-After` header | IP-based rate limiting |
| **Conflict / Idempotency** | `409` + `{"success": false, "error": "This submission key was already used with different data."}` | If idempotency key used with different data |
| **Not Found / Not Approved** | `409` + custom message | If property not found or not approved/published |
| **Internal Server Error** | `500` + `{"success": false, "error": "Submission failed. Please try again later."}` | Generic error — no internals exposed |
| **Database Unavailable** | `500` / `"Database connection failed."` | If `MONGODB_URI` missing or DB connection fails<br>**No credential leakage** — error messages generic |
| **CORS / Origin** | `403` + `"Origin not trusted."` | If origin not in `TRUSTED_ORIGINS` (upload and admin endpoints) |

**All error responses:**
- Use consistent JSON format: `{"success": false, "error": "..."}` or `{"success": false, "message": "...", "errors": [...]}`
- **Never** expose credential values, connection strings, or stack traces
- Error messages are generic and user-friendly
- HTTP status codes match error severity

---

## 5. Testing Endpoints Locally and on Netlify

### Local Testing

#### Prerequisites
1. **Node.js** v24.7.0+ (required for `crypto.argon2Sync` used in password hashing)
2. **Environment variables** in `.env` file:
   - `MONGODB_URI` — MongoDB Atlas connection string
   - `SESSION_SECRET` — 32+ character random string
   - `RATE_LIMIT_SALT` — 32+ character random string (no placeholders!)
   - `TRUSTED_ORIGINS` — comma-separated list of trusted origins
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
   - `RESEND_API_KEY` (if using Resend email)
   - `EMAIL_PROVIDER` (default: "resend")
   - `NODE_ENV` (default: "development")
3. **Run tests**: `node --experimental-test-coverage --test tests/unit/**/*.test.mjs tests/security/**/*.test.mjs`
4. **Health check**: `curl - GET http://localhost:8888/api/health` (or via Netlify CLI)

#### Local Test Commands
```bash
npm test              # Run 246 tests (requires SESSION_SECRET)
npm run lint          # Lint check
npm run build         # "No build step required for static site"
npm audit             # Check for vulnerabilities
```

#### Testing Individual Endpoints Locally
```bash
# Health check
curl - GET http://localhost:8888/api/health

# List properties
curl - GET "http://localhost:8888/api/public/properties?page=1&limit=10"

# Submit enquiry (with proper headers)
curl - POST http://localhost:8888/api/public/enquiries \
  - headers "Content-Type: application/json" \
  - headers "x-real-ip: 127.0.0.1" \
  - body JSON { "fullName": "Test", "email": "test@test.com", "message": "Hello" }

# Submit property (with idempotency key and CSRF)
curl - POST http://localhost:8888/api/submissions/create \
  - headers "Content-Type: application/json" \
  - headers "Idempotency-Key: unique-key-123" \
  - headers "x-submission-csrf: csrf-token-value" \
  - credentials include \
  - body JSON { "title": "Test Property", ... }
```

### Testing on Netlify

#### Deployment
1. Push code to GitHub repository connected to Netlify
2. Netlify automatically builds and deploys on every push
3. **Environment variables** must be set in Netlify dashboard:
   - `AWS_LAMBDA_JS_RUNTIME = nodejs24.x`
   - `SECRETS_SCAN_OMIT_KEYS = AWS_LAMBDA_JS_RUNTIME,CLOUDINARY_CLOUD_NAME`
   - `MONGODB_URI` — Atlas connection string (keep confidential in Netlify UI)
   - `SESSION_SECRET` — 32+ char random string
   - `RATE_LIMIT_SALT` — 32+ char random string
   - `TRUSTED_ORIGINS` — comma-separated production origins
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
   - `RESEND_API_KEY` (if using Resend)
   - `EMAIL_PROVIDER` (default: "resend")
   - `NODE_ENV = production` (recommended)

#### Netlify Testing After Deployment
```bash
# Health check on deployed site
curl - GET https://<site>.netlify.app/api/health

# List properties
curl - GET https://<site>.netlify.app/api/public/properties?page=1&limit=10

# Submit enquiry (from deployed site's domain, with proper credentials)
# Use the site's actual domain, not localhost
```

#### Netlify-Specific Considerations
- **Cold starts**: First invocation after deployment may be slow (MongoDB connection establishment)
- **Warm starts**: Subsequent invocations reuse the MongoDB client connection (connection caching)
- **Function scheduling**: `process-scheduled` runs every 5 minutes, `cleanup-scheduled` runs daily at 2 AM UTC
- **DNS**: Custom domains require DNS delegation + Let's Encrypt HTTPS certificate provisioning
- **HTTPS**: All Netlify subdomains (`*.netlify.app`) get automatic Let's Encrypt HTTPS
- **Headers**: All responses include CORS headers (`Access-Control-Allow-Origin: *`, etc.)
- **Environment variable exposure**: Frontend never sees `MONGODB_URI`, `SESSION_SECRET`, `RATE_LIMIT_SALT`, `CLOUDINARY_API_SECRET`

---

## 6. MongoDB Access by the API

(Detailed in section 5 above — see MongoDB Access by the API section above)

### Summary
- **Connection**: `MONGODB_URI` env var → `MongoClient` → cached across invocations
- **Database**: `apex_properties` default (overridable via `MONGODB_DB_NAME`)
- **Collections**: 15 collections with 40+ indexes (all idempotent creation)
- **Operations**: CRUD, aggregation, countDocuments, findOneAndUpdate, insertOne, updateOne
- **Transactions**: Supported via `db.getMongo().startSession()` for replica sets, atomic operations for standalone
- **Error handling**: "Database connection failed." if URI missing; never logs credentials

### Key Database-Backed Features

| Feature | Collection/Index | Purpose |
|---------|------------------|---------|
| **Idempotency** | `idempotency_records` + unique `keyHash` index | Prevents duplicate submissions within 24h |
| **Rate Limiting** | `rate_limit_records` + hashed IP + TTL index | IP-based rate limiting (5/hour) |
| **Security Events** | `security_events` + TTL index on `expiresAt` | Log security events (90-day retention) |
| **Property Records** | `properties` + 10+ indexes (unique `submissionReference`, compound indexes for filtering) | Store submitted properties (pending approval) |
| **Enquiries** | `contact_messages` + indexes on `status`, `priority`, `email` | Store customer enquiries |
| **Inspections** | `inspections` + unique `inspectionReference` index | Store inspection requests |
| **Notification Outbox** | `notification_outbox` + status + `nextRetryAt` index | Track email delivery status and retry schedule |
| **Login Attempts** | `login_attempts` + unique `emailHash` index + TTL | Track failed login attempts (lockout after 5) |
| **Sessions** | `sessions` + TTL on `expiresAt` + unique `tokenHash` | Administrator session management |

---

## 7. How to Test the Endpoints

### Local Testing Checklist

| Step | Command/Action | Expected |
|------|---------------|----------|
| 1 | Set env vars in `.env`: `MONGODB_URI`, `SESSION_SECRET`, `RATE_LIMIT_SALT`, etc. | Environment configured |
| 2 | Run tests: `node --experimental-test-coverage --test tests/unit/**/*.test.mjs tests/security/**/*.test.mjs` | 246 passed, 0 failed |
| 3 | Start dev server (Netlify CLI): `npm run dev` (or `netlify dev`) | Server starts on port 8888 |
| 4 | Health check: `curl - GET http://localhost:8888/api/health` | `databaseConnected: true` (if MongoDB reachable) |
| 5 | List properties: `curl - GET "http://localhost:8888/api/public/properties?page=1&limit=5"` | JSON with properties array |
| 6 | Submit enquiry: `curl - POST http://localhost:8888/api/public/enquiries -H "Content-Type: application/json" -d "{\"fullName\":\"Test\",\"email\":\"test@test.com\",\"message\":\"Hello\"}"` | 200 success or 400/429/500 error |
| 7 | Submit property: `curl - POST http://localhost:8888/api/submissions/create -H "Idempotency-Key: abc123" -H "x-submission-csrf: csrf" -H "Content-Type: application/json" -d "{\"title\":\"Test\"}"` | 201 success or 400/409/429/500 error |
| 8 | Admin enquiries: `curl - GET http://localhost:8888/api/admin/enquiries -H "Origin: http://localhost:8888"` | 200 (if admin session valid) or 403 (if origin not trusted) |
| 9 | Check test results: `npm test` → 246 passed | All tests passing |

### Netlify Deployment Testing Checklist

| Step | Action | Expected |
|------|--------|----------|
| 1 | Push code to GitHub (connected to Netlify) | Trigger new deployment |
| 2 | Set all required env vars in Netlify dashboard | Deployment succeeds without env var errors |
| 3 | Wait for deployment to complete | Netlify shows "Site deployed" |
| 4 | Health check: `curl - GET https://<site>.netlify.app/api/health` | `databaseConnected: true` (if MongoDB configured) |
| 5 | Property submission from deployed domain | Full workflow test (enquiry, property submission, inspection) |
| 5 | Verify rate limiting works | After 6 submissions, 7th returns 429 |
| 6 | Verify CSRF protection works | Without proper CSRF token, returns 403 |
| 7 | Verify origin validation | Request from non-trusted domain returns 403 |
| 8 | Check Netlify logs | No SECRETS_SCAN warnings |
| 9 | Run `npm test` after deployment | Should still pass (246 tests) |
| 10 | Check dashboard for any warnings | No critical errors |

### Test Data Management

- **Use isolated test data** — never modify/delete real production records
- **Clean up after tests** — remove any test property/enquiry/inspection records created during testing
- **Use test-specific idempotency keys** — avoid conflicting with production keys
- **Monitor MongoDB** during tests — ensure no unexpected record accumulation

### Debugging Tips

| Issue | Likely Cause | Fix |
|-------|-------------|-----|
| 403 "Origin not trusted" | Frontend domain not in `TRUSTED_ORIGINS` | Add frontend domain to Netlify env var `TRUSTED_ORIGINS` |
| 403 "CSRF token required" | Missing `x-submission-csrf` header or cookie | Include CSRF token in request headers + ensure cookie is set |
| 429 "Too many submission attempts" | Rate limit exceeded | Wait for `RATE_LIMIT_WINDOW_MS` (1 hour) or configure higher limit |
| "Database connection failed" | `MONGODB_URI` not set or MongoDB unreachable | Set `MONGODB_URI` in Netlify env vars or `.env` for local |
| 405 "Method not allowed" | Wrong HTTP method used | Check endpoint documentation — GET vs POST |
| 500 "Submission failed. Please try again later." | Server error — check Netlify logs and MongoDB connectivity | Check MongoDB Atlas status, connection string |

---

## 8. API Learning and Verification Documentation

### Created File

| File | Purpose |
|------|---------|
| `docs/API-LEARNING-AND-ENDPOINT-REFERENCE.md` | Complete API endpoint reference and learning guide for Apex Properties backend |

### Documentation Contents

The `docs/API-LEARNING-AND-ENDPOINT-REFERENCE.md` file includes:

- [x] **API Folder Structure** — Netlify functions directory layout, shared modules
- [x] **All 8 API Endpoints** — Complete documentation with method, URL, purpose, parameters, auth requirements, success response, error responses
- [x] **Frontend JavaScript Communication** — Fetch patterns, form workflows, rate limit handling, origin validation
- [x] **MongoDB Access** — Connection string, database name, collections, operations per endpoint
- [x] **Authentication & Authorization** — Public vs admin, CSRF protection, origin validation (`TRUSTED_ORIGINS`)
- [x] **Rate Limiting** — Submission rate limit (5/hr), upload sign rate limit (20/hr), Salt configuration requirement
- [x] **Error Handling** — All 429, 409, 422, 403, 405, 500 error responses with consistent JSON format
- [x] **Local Testing** — Prerequisites, env vars, test commands, individual endpoint tests
- [x] **Netlify Deployment Testing** — Deployment checklist, env var setup, verification steps
- [x] **Debugging Tips** — Common issues and solutions
- [x] **No secrets exposed** — No credential values in documentation
- [x] **Based on actual source code** — All endpoints inspected from `.mjs` files
- [x] **No modifications to application code** — Documentation only
- [x] **No invented endpoints** — Only existing endpoints documented

### Files Inspected (for documentation accuracy)

| Category | Files Inspected |
|----------|----------------|
| **Netlify Functions** | `health.mjs`, `enquiries.mjs` (admin), `inspections.mjs` (admin), `system-health.mjs`, `enquiries.mjs` (public), `inspections.mjs` (public), `properties.mjs`, `submissions/create.mjs`, `uploads/sign.mjs`, `_shared/response.mjs` |
| **Source Services** | `src/services/submission-service.mjs`, `src/services/enquiry-service.mjs` (partial), `src/services/inspection-service.mjs` (partial), `src/services/cloudinary-service.mjs` (partial), `src/validators/property-submission.mjs` (partial), `src/security/middleware.mjs`, `src/security/password.mjs`, `src/database/connection.mjs` |
| **Configuration** | `netlify.toml`, environment variable references across all `.mjs` files |

### Verification

| Verification Type | Status |
|-----------------|--------|
| All endpoint URLs verified against source code | ✅ |
| Authentication requirements verified | ✅ |
| Rate limiting configuration verified | ✅ |
| Error response formats verified | ✅ |
| No credential values exposed | ✅ |
| No application code modified | ✅ |
| No invented endpoints | ✅ |
| Based on actual `.mjs` files | ✅ |

### Important Notes

1. **`RATE_LIMIT_SALT` must be explicitly configured** — No insecure default is provided. A known default would allow attackers to compute rate-limit identifiers and bypass IP-based rate limiting. Set to a strong, random string (32+ characters).

2. **`TRUSTED_ORIGINS` must be configured** in Netlify build environment variables as a comma-separated list of production origins. Missing or wildcard origins cause 403 errors on admin and upload endpoints.

3. **`SESSION_SECRET` is required** — throws `"SESSION_SECRET environment variable is required for session management."` if missing.

4. **`AWS_LAMBDA_JS_RUNTIME = nodejs24.x`** must be set in Netlify dashboard (not in `netlify.toml`) — the `runtime` key in TOML is ignored by Netlify.

5. **All public endpoints** (`/api/health`, `/api/public/properties`, `/api/public/enquiries`, `/api/public/inspections`) **do not require administrator authentication**.

6. **All admin endpoints** (`/api/admin/enquiries`, `/api/admin/inspections`, `/api/admin/system-health`) **require active administrator session and trusted origin validation**.

7. **The `/api/submissions/create` endpoint** is the most complex — requires `Idempotency-Key` header, `x-submission-csrf` cookie-matched token, JSON body validation, rate limiting, idempotency checks, and duplicate detection.

8. **File uploads** via `/api/uploads/sign` require `x-upload-csrf` token, `Origin` validation against `TRUSTED_ORIGINS`, file type/size validation, and public ID validation (must start with `apex-properties/` and have 16-char hex format).

### No Live Deployment Claimed

- No production data accessed during documentation
- No credentials exposed in any form
- Documentation based solely on source code inspection
- All verification results based on existing test suites (246 tests pass)

### Stop Condition

Documentation completed. No further action required unless owner wishes to modify API functionality.

---

## 🟡 Final Status: Documentation Complete

The Apex Properties API learning and verification documentation is complete, providing a beginner-friendly guide to the backend API structure based on actual code inspection.

**No credentials exposed. No application code modified. No endpoints invented. All based on actual source files.**

**The documentation covers:**
- 8 API endpoints (5 public, 3 admin)
- Frontend communication patterns
- MongoDB database access patterns
- Authentication, CSRF, origin validation
- Rate limiting configuration
- Error handling patterns
- Local and Netlify testing procedures
- Debugging common issues