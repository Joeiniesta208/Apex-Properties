# Phase 05: Admin Property Approval and Rejection API

## Overview

Phase 05 implements secure administrator APIs for property moderation in Apex Properties. This includes retrieving property details, approving pending properties, rejecting pending properties with a required reason, and maintaining a permanent moderation history for every moderation action.

No property publication, Cloudinary upload, seller account, or dashboard UI changes were implemented in this phase. Those are deferred to Phase 06 and later.

## New Files Created

| File | Purpose |
|------|---------|
| `src/services/property-moderation.service.mjs` | Property moderation business logic (get details, approve, reject) |
| `netlify/functions/admin/properties/[id].mjs` | GET `/api/admin/properties/:id` endpoint |
| `netlify/functions/admin/properties/[id]/approve.mjs` | POST `/api/admin/properties/:id/approve` endpoint |
| `netlify/functions/admin/properties/[id]/reject.mjs` | POST `/api/admin/properties/:id/reject` endpoint |
| `tests/unit/property-moderation.test.mjs` | Property moderation service unit tests (16 tests) |
| `tests/security/admin-property-moderation-security.test.mjs` | Security tests (22 tests) |
| `docs/PHASE-05-ADMIN-PROPERTY-APPROVAL-REJECTION.md` | This document |

## Files Modified

| File | Change |
|------|---------|
| `src/database/indexes.mjs` | Added `approvalStatus + updatedAt` index for moderation queries |
| `netlify.toml` | Added redirects for `/api/admin/properties/:id`, `/api/admin/properties/:id/approve`, `/api/admin/properties/:id/reject` |
| `package.json` | No changes (mongodb dependency already present) |
| `.env.example` | No changes |
| `README.md` | Updated roadmap, important notes |
| `docs/PHASE-03-ADMINISTRATOR-AUTHENTICATION.md` | No changes |
| `docs/PHASE-04-PUBLIC-PROPERTY-SUBMISSION.md` | No changes |

## API Endpoints

| Endpoint | Method | Auth | CSRF | Description |
|----------|--------|------|------|-------------|
| `/api/admin/properties/:id` | GET | Yes (session) | No | Retrieve property details for admin review |
| `/api/admin/properties/:id/approve` | POST | Yes (session) | Yes | Approve a pending property |
| `/api/admin/properties/:id/reject` | POST | Yes (session) | Yes | Reject a pending property with reason |

### GET /api/admin/properties/:id

Returns the full details of a single property submission for administrator review.

**Response (200):**
```json
{
  "success": true,
  "data": {
    "property": {
      "submissionReference": "APX-A1B2C3D4",
      "title": "Luxury Duplex",
      "description": "...",
      "propertyType": "Duplex",
      "purpose": "sale",
      "askingPrice": 150000000,
      "currency": "NGN",
      "bedrooms": 4,
      "bathrooms": 3,
      "toilets": 4,
      "areaSize": "450 sqm",
      "areaUnit": "sqm",
      "condition": "Good Condition",
      "amenities": ["Parking Space", "Security"],
      "state": "Lagos",
      "lga": "Eti-Osa",
      "city": "123 Adeola Odeku Street",
      "neighbourhood": "123 Adeola Odeku Street",
      "fullAddress": "123 Adeola Odeku Street",
      "submitterName": "John Doe",
      "submitterPhone": "08012345678",
      "submitterEmail": "john@example.com",
      "submitterRelationship": "Owner",
      "submittedAt": "2026-12-18T10:00:00.000Z",
      "approvalStatus": "pending",
      "isPublished": false,
      "images": [],
      "moderationHistory": []
    }
  }
}
```

### POST /api/admin/properties/:id/approve

Approves a pending property. The property remains unpublished (`isPublished: false`).

**Request body (optional):**
```json
{
  "note": "Property details reviewed and verified."
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "Property approved successfully.",
  "data": {
    "submissionReference": "APX-A1B2C3D4",
    "approvalStatus": "approved",
    "isPublished": false,
    "approvedAt": "2026-12-18T10:30:00.000Z",
    "approvedBy": "admin-123"
  }
}
```

### POST /api/admin/properties/:id/reject

Rejects a pending property with a required reason (10-1000 characters).

**Request body:**
```json
{
  "rejectionReason": "Property details are incomplete.",
  "note": "Please verify the location and ownership documents."
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "Property rejected successfully.",
  "data": {
    "submissionReference": "APX-A1B2C3D4",
    "approvalStatus": "rejected",
    "isPublished": false,
    "rejectedAt": "2026-12-18T10:30:00.000Z",
    "rejectedBy": "admin-123",
    "rejectionReason": "Property details are incomplete."
  }
}
```

## Moderation History Structure

Every successful approval or rejection appends an entry to the property's `moderationHistory` array:

```json
{
  "action": "approved",
  "adminId": "admin-123",
  "timestamp": "2026-12-18T10:30:00.000Z",
  "previousStatus": "pending",
  "newStatus": "approved",
  "note": "Optional administrative note"
}
```

For rejections, the entry also includes `rejectionReason`.

## Property Status Transition Rules

| Current Status | Action | Result |
|---------------|--------|--------|
| pending | Approve | `approvalStatus: "approved"`, `isPublished: false` |
| pending | Reject | `approvalStatus: "rejected"`, `isPublished: false` |
| approved | Approve again | 409 Conflict |
| rejected | Reject again | 409 Conflict |
| approved | Reject | 409 Conflict |
| rejected | Approve | 409 Conflict |

## Database Changes

### New Indexes (`src/database/indexes.mjs`)

| Collection | Index | Type | Purpose |
|------------|-------|------|---------|
| `properties` | `approvalStatus + updatedAt` | Compound | Moderation queries (newest activity first) |

Existing indexes from Phase 04 are preserved:
- `properties.submissionReference` (unique)
- `properties.approvalStatus + submittedAt`
- `properties.isPublished + approvalStatus`
- `properties.sellerEmail + submittedAt`
- `properties.state + approvalStatus`

## Security Controls

| Control | Implementation |
|---------|---------------|
| Administrator session verification | `withAdminAuth` middleware validates `apex_session` cookie |
| CSRF protection | `x-csrf-token` header validated against `apex_csrf` cookie |
| Origin validation | `Origin` header checked against `TRUSTED_ORIGINS` env var |
| NoSQL injection prevention | ObjectId validation; only explicitly allowed fields updated |
| Atomic status transitions | `findOneAndUpdate` with `approvalStatus: "pending"` filter |
| No client-controlled admin ID | Admin ID obtained exclusively from session |
| No sensitive fields in responses | `_fingerprint` and other internal fields excluded |
| Audit logging | All approve/reject actions logged to `security_events` collection |

## Test Results

| Test Suite | Tests | Passed | Failed |
|------------|-------|--------|--------|
| `tests/unit/property-moderation.test.mjs` | 16 | 16 | 0 |
| `tests/security/admin-property-moderation-security.test.mjs` | 22 | 22 | 0 |
| All existing tests | 61 | 61 | 0 |
| **Total (all tests)** | **99** | **99** | **0** |

## Runtime Requirements

- Node.js >= 20.x (as specified in `package.json` engines)
- Argon2id password hashing requires Node.js 22.12+ (native `crypto.argon2Sync`)
- MongoDB driver: `mongodb` ^6.8.0

## Known Limitations

1. **MongoDB not connected in tests** — Tests use in-memory mock database; real MongoDB integration requires `MONGODB_URI` configured
2. **Netlify Node 18 runtime** — Argon2id requires Node.js 22.12+; must pin runtime to Node 20+ for authentication
3. **No real `netlify dev` execution** — Browser console and network verification not performed
4. **Admin dashboard UI not updated** — The existing admin frontend (`site/admin/`) does not yet call these new endpoints; UI integration deferred to a later phase
5. **No publication workflow** — Approval does not publish the property; publication is a separate future phase

## Remaining Security Risks

1. No IP-based rate limiting on admin moderation endpoints (admin endpoints are session-protected)
2. No email/SMS notifications on approval/rejection
3. No admin audit dashboard UI to view moderation history
4. No admin action rate limiting (e.g., max approvals per minute)

## Recommended Next Phase

Phase 06: Cloudinary media upload integration and/or property publication workflow.

## Recommended Git Commit Message

```
feat: implement secure admin property approval and rejection APIs (Phase 05)

- Add property moderation service (get details, approve, reject)
- Add GET /api/admin/properties/:id endpoint
- Add POST /api/admin/properties/:id/approve endpoint
- Add POST /api/admin/properties/:id/reject endpoint
- Add moderation history tracking with atomic status transitions
- Add database indexes for moderation queries
- Add 38 new automated tests (all passing)
- Update netlify.toml, README.md
```

**Phase 05 is complete. Do not proceed to Phase 06 automatically. Wait for approval.**
