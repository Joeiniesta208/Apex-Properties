# Phase 10: Customer Enquiries and Contact Management

## Overview

Phase 10 implements a complete customer enquiry and contact management system. Visitors can submit general enquiries through the contact page and property-specific enquiries through property detail pages. Administrators can view, search, filter, assign, update status/priority, and add internal notes to enquiries through the admin dashboard.

Every enquiry is stored securely in MongoDB in the `contact_messages` collection.

## Scope

**In scope:**
- `contact_messages` MongoDB collection with dedicated data model
- Public enquiry submission API (`POST /api/public/enquiries`)
- Admin enquiry management APIs (list, detail, status, priority, assign, notes)
- Public contact form integration
- Public property enquiry integration (on property detail page)
- Admin dashboard enquiry management section
- Database indexes for enquiry queries
- Rate limiting for public enquiry submissions
- Status transition enforcement with atomic MongoDB updates
- Tests for service, integration, and security

**Out of scope (explicitly not implemented):**
- Email or SMS delivery
- Payment processing
- Customer accounts or login
- Customer follow-up campaigns
- WhatsApp automation
- Advertising packages
- Website redesign

## Data Model

### contact_messages Collection

Each enquiry record contains:

| Field | Type | Description |
|-------|------|-------------|
| `_id` | ObjectId | MongoDB document ID |
| `enquiryReference` | string | Unique reference (APX-ENQ-XXXXXXXX) |
| `customerName` | string | Customer's full name |
| `customerEmail` | string | Customer's email (lowercase) |
| `customerPhone` | string | Normalized Nigerian phone (+234XXXXXXXXXX) |
| `category` | string | Enquiry category |
| `message` | string | Customer's message |
| `propertyId` | ObjectId\|null | Reference to properties collection |
| `propertyTitle` | string\|null | Snapshot of property title |
| `propertyReference` | string\|null | Snapshot of property submission reference |
| `source` | string\|null | Source of enquiry (e.g., "Website contact form") |
| `status` | string | new, in_progress, awaiting_customer, resolved, closed, spam |
| `priority` | string | low, normal, high, urgent |
| `assignedAdminId` | ObjectId\|null | Assigned administrator ID |
| `assignedAdminName` | string\|null | Assigned administrator email |
| `internalNotes` | array | Array of { note, adminId, timestamp } |
| `responseHistory` | array | Array of status/priority/assignment history entries |
| `createdAt` | Date | Request creation timestamp |
| `updatedAt` | Date | Last update timestamp |
| `resolvedAt` | Date\|null | Resolution timestamp |
| `closedAt` | Date\|null | Closure timestamp |

### Enquiry Categories

- General enquiry
- Buying a property
- Renting a property
- Selling a property
- Listing a property
- Property management
- Partnership
- Other

### Statuses

- `new` — New enquiry, not yet reviewed
- `in_progress` — Being actively handled
- `awaiting_customer` — Waiting for customer response
- `resolved` — Issue resolved
- `closed` — Enquiry closed
- `spam` — Marked as spam

### Priorities

- `low`
- `normal` (default)
- `high`
- `urgent`

## API Reference

### POST /api/public/enquiries

Submit a customer enquiry. No authentication required.

**Headers:** `Content-Type: application/json`

**Body:**
```json
{
  "fullName": "string (required, 2-100 chars)",
  "email": "string (required, valid email)",
  "phone": "string (required, Nigerian format)",
  "category": "string (required, valid category)",
  "message": "string (required, 5-2000 chars)",
  "propertyId": "string (optional, MongoDB ObjectId)",
  "source": "string (optional)"
}
```

**Validation:**
1. All required fields present and valid
2. Valid email address format
3. Valid Nigerian phone number
4. Message between 5 and 2000 characters
5. Valid category from whitelist
6. If propertyId supplied, property must exist, be approved, and be published
7. Rate limited by IP (20 requests per hour by default)
8. No MongoDB operator injection

**Response (201):**
```json
{
  "success": true,
  "message": "Enquiry submitted successfully.",
  "data": {
    "enquiryReference": "APX-ENQ-A1B2C3D4",
    "status": "new",
    "priority": "normal",
    "category": "General enquiry",
    "message": "Your enquiry has been received and will be reviewed by our team."
  }
}
```

**Error responses:** 400 (validation), 404 (property not found), 409 (property not approved/published), 429 (rate limited)

### GET /api/admin/enquiries

List enquiries. Requires administrator session.

**Query parameters:**
- `page` (default: 1), `limit` (default: 10, max: 50)
- `status`, `category`, `priority`, `assignedAdminId` - Filters
- `search` - Search by reference, customer name, email, phone, property reference
- `sort` - Sort field (createdAt, updatedAt)
- `sortDir` - Sort direction (asc, desc)

### GET /api/admin/enquiries/:id

Get enquiry details. Requires administrator session.

### POST /api/admin/enquiries/:id/status

Update enquiry status. Requires CSRF + Origin.

**Body:**
```json
{
  "newStatus": "in_progress"
}
```

### POST /api/admin/enquiries/:id/priority

Update enquiry priority. Requires CSRF + Origin.

**Body:**
```json
{
  "newPriority": "high"
}
```

### POST /api/admin/enquiries/:id/assign

Assign enquiry to administrator. Requires CSRF + Origin.

**Body:**
```json
{
  "assignedAdminId": "admin-object-id"
}
```

### POST /api/admin/enquiries/:id/notes

Add internal note. Requires CSRF + Origin.

**Body:**
```json
{
  "note": "Customer called back, interested in viewing."
}
```

## Status Transition Rules

| Current Status | Action | Result |
|---------------|--------|--------|
| new | set_in_progress | in_progress |
| new | set_spam | spam |
| in_progress | set_awaiting_customer | awaiting_customer |
| in_progress | set_resolved | resolved |
| awaiting_customer | set_in_progress | in_progress |
| awaiting_customer | set_resolved | resolved |
| resolved | set_closed | closed |
| resolved | set_in_progress | in_progress |
| closed | any | Rejected (409) |
| spam | any | Rejected (409) |

All transitions use atomic MongoDB conditional updates to prevent race conditions.

## Security Controls

All administrator enquiry endpoints:
- Require authenticated administrator session (HTTP-only cookie)
- Require CSRF validation for state-changing requests (POST)
- Enforce trusted Origin validation
- Obtain administrator identity from session only (never from request body)
- Validate MongoDB ObjectIds
- Whitelist filter and updateable fields
- Prevent NoSQL injection
- Apply rate limiting
- Avoid exposing database errors and internal metadata

Public enquiry submission:
- Does NOT require administrator authentication
- Rate limited by client IP address (hashed, not stored raw)
- Validates all inputs server-side
- Does not expose internal notes, administrator information, or security metadata

Internal notes are stored in the `internalNotes` array and are never included in public API responses.

## Rate Limiting

Public enquiry submissions are rate limited by IP address:
- Default: 20 requests per hour per IP
- Configurable via `RATE_LIMIT_MAX_ENQUIRIES` and `RATE_LIMIT_WINDOW_MS` environment variables
- Uses the existing rate-limiting architecture from submission-service.mjs
- IP addresses are hashed before storage (privacy protection)

## Database Indexes

Created in `src/database/indexes.mjs` for the `contact_messages` collection:

| Index | Name | Purpose |
|-------|------|---------|
| `{ enquiryReference: 1 }` (unique) | `enquiries_reference_unique` | Prevent duplicate references |
| `{ status: 1, createdAt: -1 }` | `enquiries_status_created_index` | Status-based admin queries |
| `{ priority: 1, createdAt: -1 }` | `enquiries_priority_created_index` | Priority-based admin queries |
| `{ customerEmail: 1, createdAt: -1 }` | `enquiries_email_created_index` | Customer-specific queries |
| `{ assignedAdminId: 1, status: 1 }` | `enquiries_assigned_status_index` | Admin workload queries |
| `{ propertyId: 1, createdAt: -1 }` | `enquiries_property_created_index` | Property-specific enquiry queries |

Index creation is idempotent (safe to run multiple times).

## Notification Preparation (No Delivery)

The enquiry service is structured for future notification integration:
- After new enquiry submission
- After enquiry assignment
- After status changes
- After customer follow-up

No emails or SMS are sent in this phase. No notification dependencies are installed.

## Testing

Run all tests:

```bash
npm test
```

Test files:
- `tests/unit/enquiry-service.test.mjs` - Pure functions and validation (16 tests)
- `tests/integration/enquiry-integration.test.mjs` - Database-dependent tests (requires MONGODB_URI)

Test coverage includes:
- Valid enquiry creation
- Missing/invalid required fields rejection
- Invalid email and phone rejection
- Empty and short message rejection
- Invalid property ID rejection
- Unpublished/pending property rejection
- Published property acceptance
- Rate limiting
- Unique enquiry reference generation
- Public response field filtering (no internal data exposure)
- Status transition rules (valid and invalid)
- Priority updates
- Admin assignment (valid and invalid admin)
- Internal notes (valid and empty)
- Concurrent action safety (atomic updates)

## Deployment

1. Add new environment variables to Netlify (optional):
   - `RATE_LIMIT_MAX_ENQUIRIES` (default: 20)
2. Deploy the new Netlify functions
3. Run `ensurePropertyIndexes()` to create enquiry indexes (idempotent)
4. The contact page (`contact.html`) automatically connects to `/api/public/enquiries`

## Known Limitations

1. Real MongoDB integration testing requires MONGODB_URI to be configured
2. Email notifications are not implemented (prepared for future phase)
3. No automatic customer follow-up mechanism
4. Frontend integration tests require a browser (not automated in this phase)
5. Admin assignment validates against the admins collection but does not provide an admin selection UI (administrator ID must be entered manually)
