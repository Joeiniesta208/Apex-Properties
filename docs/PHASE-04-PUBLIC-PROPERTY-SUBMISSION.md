# Phase 04: Public Property Submission Backend

## Overview

Phase 04 implements a secure public property submission backend for Apex Properties. This includes the property submission API, MongoDB property schema, validation logic, idempotency protection, duplicate detection, IP-based rate limiting, and an admin read-only endpoint for pending submissions.

No property approval, rejection, publication, Cloudinary upload, or seller account functionality was implemented in this phase. Those are deferred to Phase 05 and later.

## New Files Created

| File | Purpose |
|------|---------|
| `src/validators/property-submission.mjs` | Server-side property submission validation |
| `src/database/indexes.mjs` | Database index initialization module |
| `src/services/submission-service.mjs` | Property submission business logic |
| `netlify/functions/submissions/create.mjs` | POST `/api/submissions/create` endpoint |
| `netlify/functions/admin/pending.mjs` | GET `/api/admin/properties/pending` endpoint |
| `tests/unit/submission-validation.test.mjs` | Validation unit tests |
| `tests/unit/submission-service.test.mjs` | Submission service unit tests |
| `tests/security/submission-security.test.mjs` | Rate limiting, idempotency, duplicate detection security tests |
| `docs/PHASE-04-PUBLIC-PROPERTY-SUBMISSION.md` | This document |

## Files Modified

| File | Change |
|------|---------|
| `site/assets/js/list.js` | Connected form to `/api/submissions/create` with idempotency key, CSRF token, field-specific error display |
| `netlify.toml` | Added redirects for `/api/submissions/create` and `/api/admin/properties/pending` |
| `package.json` | Confirmed `mongodb` dependency already present |
| `.env.example` | Added `RATE_LIMIT_MAX_SUBMISSIONS` and `RATE_LIMIT_WINDOW_MS` variables |
| `README.md` | Updated with property submission functionality |
| `docs/PHASE-03-ADMINISTRATOR-AUTHENTICATION.md` | Added note referencing Phase 04 |

## Submission Workflow

```
PUBLIC VISITOR
    ↓
OPENS LIST YOUR PROPERTY PAGE (site/list.html)
    ↓
COMPLETES PROPERTY INFORMATION + SUBMITTER CONTACT DETAILS
    ↓
CLICKS SUBMIT
    ↓
CLIENT-SIDE VALIDATION (usability only)
    ↓
SERVER VALIDATION (authoritative)
    ↓
RATE LIMITING (IP-based)
    ↓
IDEMPOTENCY CHECK
    ↓
DUPLICATE DETECTION
    ↓
SAVE PROPERTY IN MONGODB (approvalStatus: "pending", isPublished: false)
    ↓
RETURN SUBMISSION REFERENCE (APX-XXXXXXXX)
    ↓
ADMINISTRATOR REVIEWS IN A LATER PHASE
```

## API Endpoints

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/submissions/create` | POST | No | Public property submission with idempotency, CSRF, rate limiting |
| `/api/admin/properties/pending` | GET | Yes (admin session) | Read-only pending submissions for admin review |

### POST /api/submissions/create

**Headers:**
- `Content-Type: application/json` (required)
- `Idempotency-Key` (required, min 8 chars)
- `x-submission-csrf` (required, CSRF token)
- `Origin` (validated against TRUSTED_ORIGINS in production)

**Body:** JSON with property submission fields.

**Success Response (201):**
```json
{
  "success": true,
  "message": "Your property has been submitted successfully.",
  "data": {
    "submissionReference": "APX-A1B2C3D4",
    "status": "pending"
  }
}
```

**Validation Failure (422):**
```json
{
  "success": false,
  "message": "Please correct the highlighted fields.",
  "errors": {
    "title": "Property title is required.",
    "email": "Enter a valid email address."
  }
}
```

**Rate Limit Exceeded (429):**
```json
{
  "success": false,
  "message": "Too many submission attempts. Please try again later.",
  "retryAfter": 3600
}
```

**Conflict (409):** Idempotency key conflict or duplicate property detection.

## Property Schema (`properties` collection)

| Field | Type | Description |
|-------|------|-------------|
| `_id` | ObjectId | MongoDB document ID |
| `submissionReference` | String | Unique reference (APX-XXXXXXXX) |
| `title` | String | Property title |
| `description` | String | Property description |
| `propertyType` | String | Apartment, Duplex, etc. |
| `purpose` | String | sale, rent, or lease |
| `askingPrice` | Number | Asking price in NGN |
| `currency` | String | "NGN" |
| `bedrooms` | Number | Number of bedrooms |
| `bathrooms` | Number | Number of bathrooms |
| `toilets` | Number | Number of toilets |
| `areaSize` | String | Property size |
| `areaUnit` | String | "sqm" |
| `condition` | String | Property condition |
| `amenities` | Array | List of amenities |
| `state` | String | Nigerian state or FCT |
| `lga` | String | Local Government Area |
| `city` | String | City |
| `neighbourhood` | String | Neighbourhood |
| `fullAddress` | String | Full address |
| `submitterName` | String | Submitter full name |
| `submitterPhone` | String | Submitter phone |
| `submitterEmail` | String | Submitter email (lowercase) |
| `submitterRelationship` | String | Owner, Agent, or Representative |
| `submittedAt` | Date | Submission timestamp |
| `updatedAt` | Date | Last update timestamp |
| `approvalStatus` | String | "pending" (default) |
| `isPublished` | Boolean | false (default) |
| `commissionRate` | Number | 10 (10% entitlement) |
| `images` | Array | Empty (Phase 05 - Cloudinary) |
| `_fingerprint` | String | Internal duplicate detection hash |

## Validation Rules

| Field | Rule |
|-------|------|
| title | Required, 1-120 chars, no NoSQL injection patterns |
| purpose | Required, must be sale/rent/lease |
| propertyType | Required, must be from supported list |
| description | Required, 1-5000 chars, no injection patterns |
| state | Required, must be Nigerian state or "Federal Capital Territory" |
| lga | Required, 1-100 chars |
| address | Required, 1-200 chars |
| price | Required, 1-100,000,000,000 NGN |
| bedrooms | Optional, 0-100 |
| bathrooms | Optional, 0-100 |
| toilets | Optional, 0-100 |
| area | Optional, 1-50 chars |
| condition | Optional, must be from supported list |
| amenities | Optional array of strings |
| sellerName | Required, 1-100 chars |
| sellerPhone | Required, valid Nigerian format |
| sellerEmail | Required, valid email, lowercase |
| relationship | Required, Owner/Agent/Representative |
| agreement | Required, must be true |

## Idempotency Design

- Client sends `Idempotency-Key` header (cryptographically random key)
- Key is hashed (SHA-256) before storage in `idempotency_records`
- Unique index on `keyHash` prevents duplicates
- Same key + same payload = returns cached result (200, replayed)
- Same key + different payload = 409 conflict
- Failed attempts are cleaned up (safe recovery)
- TTL index on `expiresAt` (24 hours) removes expired records

## Duplicate Detection

- Separate from idempotency
- Fingerprint based on: address, state, LGA, purpose, propertyType, sellerEmail
- 30-day detection window
- Returns 409 with generic message (does not reveal other person's details)
- Legitimate different properties in same building are NOT automatically rejected

## Rate Limiting

- IP-based, MongoDB-backed, works across Netlify Function instances
- Configurable via `RATE_LIMIT_MAX_SUBMISSIONS` (default: 5) and `RATE_LIMIT_WINDOW_MS` (default: 3600000 / 1 hour)
- Atomic MongoDB operations prevent concurrent bypass
- Hashed IP storage (privacy)
- Does not permanently block IPs (shared Wi-Fi/NAT considered)
- Returns 429 with `Retry-After` header

## Security Controls

- No administrator authentication required for public submission
- CSRF protection via `x-submission-csrf` header + `apex_submission_csrf` cookie
- Origin validation against `TRUSTED_ORIGINS` env var
- NoSQL injection prevention (only explicitly allowed fields accepted)
- Client-supplied `approvalStatus`, `isPublished`, `commissionRate` ignored
- All submissions stored as `pending`, `isPublished: false`
- IP addresses hashed before storage
- Security events logged (rate limiting, idempotency conflicts, duplicates)
- No raw contact details logged unnecessarily

## Image Upload (Phase 05 - Deferred)

- Cloudinary integration is NOT implemented in this phase
- Frontend image selection/preview preserved in `site/list.html`
- Property schema includes empty `images: []` array ready for Phase 05
- No fake image URLs returned
- Visitors are not told images were saved

## Database Indexes (`src/database/indexes.mjs`)

| Collection | Index | Type |
|------------|-------|------|
| properties | `submissionReference` | unique |
| properties | `approvalStatus + submittedAt` | compound |
| properties | `isPublished + approvalStatus` | compound |
| properties | `sellerEmail + submittedAt` | compound |
| properties | `state + approvalStatus` | compound |
| idempotency_records | `keyHash` | unique |
| idempotency_records | `expiresAt` | TTL |
| rate_limit_records | `identifier + windowStart` | unique |
| rate_limit_records | `expiresAt` | TTL |
| security_events | `ip + createdAt` | compound |
| security_events | `expiresAt` | TTL |

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `MONGODB_URI` | Yes | MongoDB Atlas connection string |
| `SESSION_SECRET` | Yes | Session signing secret |
| `TRUSTED_ORIGINS` | No* | Comma-separated allowed origins (*required in production) |
| `RATE_LIMIT_MAX_SUBMISSIONS` | No | Max submissions per window (default: 5) |
| `RATE_LIMIT_WINDOW_MS` | No | Window in ms (default: 3600000) |
| `RATE_LIMIT_SALT` | No | Rate limiting hash salt |
| `NODE_ENV` | No | Environment |

*Production must configure TRUSTED_ORIGINS.

## Automated Test Results

| Test Suite | Tests | Passed | Failed |
|------------|-------|--------|--------|
| `tests/unit/submission-validation.test.mjs` | 13 | 13 | 0 |
| `tests/unit/submission-service.test.mjs` | 16 | 16 | 0 |
| `tests/security/submission-security.test.mjs` | 10 | 10 | 0 |
| `tests/unit/password.test.mjs` | 15 | 15 | 0 |
| `tests/unit/session.test.mjs` | 14 | 14 | 0 |
| `tests/security/auth.test.mjs` | 9 | 9 | 0 |
| **Total** | **77** | **77** | **0** |

Commands:
- `npm test` — All 77 tests pass
- `npm run test:unit` — Unit tests
- `npm run test:security` — Security tests
- `npm run lint` — Passed
- `npm run build` — Passed

## Remaining Risks and Limitations

1. **MongoDB not connected in tests** — Tests use in-memory mock database; real MongoDB integration testing requires `MONGODB_URI` configured
2. **Netlify Node 18 runtime** — Argon2id requires Node 22.12+; must pin runtime to Node 20+ for authentication
3. **No real `netlify dev` execution** — Browser console and network verification not performed
4. **Rate limiting is IP-based only** — Shared Wi-Fi/NAT considered but IP is not treated as unique identity
5. **Image upload deferred** — Cloudinary integration in Phase 05
6. **No contact-based rate limiting** — IP-based only (by design per requirements)

## Recommended Git Commit Message

```
feat: implement public property submission backend (Phase 04)

- Add property submission validation (src/validators/property-submission.mjs)
- Add submission service with idempotency, rate limiting, duplicate detection (src/services/submission-service.mjs)
- Add database index initialization module (src/database/indexes.mjs)
- Add POST /api/submissions/create Netlify Function
- Add GET /api/admin/properties/pending Netlify Function (admin-auth protected)
- Connect site/list.html frontend to submission API with idempotency + CSRF
- Add 27 new automated tests (all passing)
- Add RATE_LIMIT_MAX_SUBMISSIONS and RATE_LIMIT_WINDOW_MS env vars
- Update netlify.toml, package.json, .env.example, README
```

**Phase 04 is complete. Do not proceed to Phase 05 automatically. Wait for approval.**
