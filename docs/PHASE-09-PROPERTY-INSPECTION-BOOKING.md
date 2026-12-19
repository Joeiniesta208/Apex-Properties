# Phase 09: Property Inspection Booking System

## Overview

Phase 09 implements a complete property inspection request system. Prospective buyers and tenants can request inspections for published properties, and administrators can manage, confirm, reschedule, cancel, and complete inspection requests through the admin dashboard.

An inspection request is NOT automatically a confirmed appointment. The visitor submits a preferred date and time. The administrator reviews the request and confirms or proposes a new appointment.

## Scope

**In scope:**
- `inspections` MongoDB collection with dedicated data model
- Public inspection request API (`POST /api/public/inspections`)
- Admin inspection management APIs (list, detail, confirm, reschedule, cancel, complete)
- Public property details page with inspection request form
- Admin dashboard inspection management integration
- Database indexes for inspection queries
- Rate limiting for public inspection requests
- Status transition enforcement with atomic MongoDB updates
- WAT (UTC+1) timezone handling
- Tests for service, integration, and security

**Out of scope (explicitly not implemented):**
- Payment processing or inspection fees
- Automatic calendar integrations
- Email or SMS notifications (prepared for future integration)
- Seller accounts or dashboards
- Advertising packages
- Website redesign

## Data Model

### Inspections Collection

Each inspection record contains:

| Field | Type | Description |
|-------|------|-------------|
| `_id` | ObjectId | MongoDB document ID |
| `inspectionReference` | string | Unique reference (APX-INS-XXXXXXXX) |
| `propertyId` | ObjectId | Reference to properties collection |
| `propertyTitle` | string | Snapshot of property title |
| `propertyLocation` | string | Snapshot of property location |
| `propertyState` | string | Property state |
| `propertyCity` | string | Property city |
| `propertyNeighbourhood` | string | Property neighbourhood |
| `visitorName` | string | Visitor's full name |
| `visitorEmail` | string | Visitor's email (lowercase) |
| `visitorPhone` | string | Normalized Nigerian phone (+234XXXXXXXXXX) |
| `preferredDateUtc` | Date | Preferred date/time in UTC |
| `preferredTimeWat` | string | Preferred time in WAT (HH:MM) |
| `alternativeDateUtc` | Date|null | Optional alternative date |
| `visitorMessage` | string|null | Optional visitor message |
| `status` | string | pending, confirmed, rescheduled, completed, cancelled |
| `adminNotes` | string|null | Administrator notes |
| `confirmedDateUtc` | Date|null | Confirmed appointment date (UTC) |
| `confirmedTimeWat` | string|null | Confirmed appointment time (WAT) |
| `rescheduleHistory` | array | History of status changes and reschedules |
| `createdAt` | Date | Request creation timestamp |
| `updatedAt` | Date | Last update timestamp |
| `cancelledAt` | Date|null | Cancellation timestamp |
| `completedAt` | Date|null | Completion timestamp |
| `adminId` | ObjectId|null | Administrator who last acted |

## API Reference

### POST /api/public/inspections

Request an inspection for a property. No authentication required.

**Headers:** `Content-Type: application/json`

**Body:**
```json
{
  "propertyId": "string (required)",
  "visitorName": "string (required, 2-100 chars)",
  "visitorEmail": "string (required, valid email)",
  "visitorPhone": "string (required, Nigerian format)",
  "preferredDate": "string (required, YYYY-MM-DD, WAT)",
  "preferredTime": "string (required, HH:MM, WAT)",
  "alternativeDate": "string (optional, YYYY-MM-DD, WAT)",
  "message": "string (optional, max 1000 chars)"
}
```

**Validation:**
1. Property must exist, have `approvalStatus: "approved"`, and `isPublished: true`
2. Preferred date must be in the future
3. Minimum 2 hours advance notice
4. Maximum 90 days advance notice
5. Valid email and Nigerian phone number
6. Message max 1000 characters
7. Rate limited by IP (10 requests per hour by default)
8. No MongoDB operator injection

**Response (201):**
```json
{
  "success": true,
  "message": "Inspection request submitted successfully. It is awaiting administrator confirmation.",
  "data": {
    "inspectionReference": "APX-INS-A1B2C3D4",
    "status": "pending",
    "propertyTitle": "Test Property",
    "propertyLocation": "GRA, Ikeja, Lagos",
    "preferredDate": "2026-12-25",
    "preferredTime": "10:00"
  }
}
```

**Error responses:** 400 (validation), 404 (property not found), 409 (property not approved/published), 429 (rate limited)

### GET /api/admin/inspections

List inspection requests. Requires administrator session.

**Query parameters:**
- `page` (default: 1), `limit` (default: 10, max: 50)
- `status` - Filter by inspection status
- `propertyId` - Filter by property ID
- `search` - Search by reference, visitor name, or email
- `sort` - Sort field (createdAt, preferredDateUtc, confirmedDateUtc, updatedAt)
- `sortDir` - Sort direction (asc, desc)

### GET /api/admin/inspections/:id

Get a single inspection request by ID. Requires administrator session.

### POST /api/admin/inspections/:id/confirm

Confirm a pending inspection. Requires confirmed date and time.

**Body:**
```json
{
  "confirmedDate": "YYYY-MM-DD (WAT)",
  "confirmedTime": "HH:MM (WAT)",
  "notes": "optional administrator notes"
}
```

### POST /api/admin/inspections/:id/reschedule

Reschedule a confirmed or rescheduled inspection.

**Body:**
```json
{
  "newDate": "YYYY-MM-DD (WAT)",
  "newTime": "HH:MM (WAT)",
  "notes": "optional administrator notes"
}
```

### POST /api/admin/inspections/:id/cancel

Cancel a pending, confirmed, or rescheduled inspection. Requires a reason.

**Body:**
```json
{
  "reason": "cancellation reason (required)",
  "notes": "optional administrator notes"
}
```

### POST /api/admin/inspections/:id/complete

Mark a confirmed inspection as completed.

**Body:**
```json
{
  "notes": "optional administrator notes"
}
```

## Status Transition Rules

| Current Status | Action | Result |
|---------------|--------|--------|
| pending | confirm | confirmed |
| pending | cancel | cancelled |
| confirmed | reschedule | rescheduled |
| confirmed | complete | completed |
| confirmed | cancel | cancelled |
| rescheduled | confirm | confirmed |
| rescheduled | reschedule | rescheduled |
| rescheduled | cancel | cancelled |
| completed | cancel | Rejected (409) |
| cancelled | confirm | Rejected (409) |
| completed | complete again | Rejected (409) |

All transitions use atomic MongoDB conditional updates to prevent race conditions.

## Timezone Handling

- All dates are stored in **UTC** in MongoDB
- Visitor-facing times are in **WAT (UTC+1, West Africa Time)**
- The API converts WAT input to UTC for storage
- The API converts UTC stored times to WAT for display
- Date input format: `YYYY-MM-DD` (interpreted as WAT)
- Time input format: `HH:MM` (24-hour, interpreted as WAT)

## Security Controls

All administrator inspection endpoints:
- Require authenticated administrator session (HTTP-only cookie)
- Require CSRF validation for state-changing requests (POST)
- Enforce trusted Origin validation
- Obtain administrator identity from session only (never from request body)
- Validate MongoDB ObjectIds
- Apply rate limiting
- Prevent NoSQL injection via whitelisted fields
- Avoid exposing database errors and internal metadata

Public inspection submission:
- Does NOT require administrator authentication
- Rate limited by client IP address (hashed, not stored raw)
- Validates all inputs server-side
- Does not expose visitor information through public property endpoints

## Rate Limiting

Public inspection requests are rate limited by IP address:
- Default: 10 requests per hour per IP
- Configurable via `RATE_LIMIT_MAX_INSPECTIONS` and `RATE_LIMIT_WINDOW_MS` environment variables
- Uses the existing rate-limiting architecture from submission-service.mjs
- IP addresses are hashed before storage (privacy protection)

## Database Indexes

Created in `src/database/indexes.mjs` for the `inspections` collection:

| Index | Name | Purpose |
|-------|------|---------|
| `{ inspectionReference: 1 }` (unique) | `inspections_reference_unique` | Prevent duplicate references |
| `{ propertyId: 1, createdAt: -1 }` | `inspections_property_created_index` | Property-specific queries |
| `{ status: 1, createdAt: -1 }` | `inspections_status_created_index` | Status-based admin queries |
| `{ preferredDateUtc: 1 }` | `inspections_preferred_date_index` | Scheduling queries |
| `{ confirmedDateUtc: 1 }` | `inspections_confirmed_date_index` | Confirmed appointment queries |

Index creation is idempotent (safe to run multiple times).

## Email Notifications (Preparation Only)

The inspection service is structured for future email notification integration:
- After a request is submitted (pending notification)
- After an inspection is confirmed
- After an inspection is rescheduled
- After an inspection is cancelled

No emails or SMS are sent in this phase. No email dependencies are added.

## Testing

Run all tests:

```bash
npm test
```

Test files:
- `tests/unit/inspection-service.test.mjs` - Pure functions and validation (15 tests)
- `tests/integration/inspection-integration.test.mjs` - Database-dependent tests (requires MONGODB_URI)

Test coverage includes:
- Valid inspection request creation
- Missing/invalid required fields rejection
- Invalid email and phone rejection
- Past date rejection
- Unpublished/pending/rejected/nonexistent property rejection
- Rate limiting
- Unique inspection reference generation
- Status transition rules (valid and invalid)
- Concurrent action safety (atomic updates)
- Public response field filtering (no internal data exposure)

## Deployment

1. Add new environment variables to Netlify:
   - `RATE_LIMIT_MAX_INSPECTIONS` (optional, default: 10)
2. Deploy the new Netlify functions
3. Run `ensurePropertyIndexes()` to create inspection indexes (idempotent)
4. The public property details page (`property-details.html`) is automatically served

## Known Limitations

1. Real MongoDB integration testing requires MONGODB_URI to be configured
2. Email notifications are not implemented (prepared for future phase)
3. No calendar integration or .ics file generation
4. No automatic reminders for upcoming inspections
5. Frontend integration tests require a browser (not automated in this phase)
