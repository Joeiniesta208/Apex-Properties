# Phase 08: Property Publishing and Public Listings

## Overview

Phase 08 implements administrator-controlled property publishing/unpublishing and a public properties listing API. This is separate from the approval workflow (Phase 05): a property must be **approved** by an admin before it can be **published** by an admin. Only approved + published properties are visible to the public.

## Scope

**In scope:**
- `publishProperty()` / `unpublishProperty()` service methods with atomic MongoDB conditional updates
- Admin publish/unpublish API endpoints (CSRF-protected, admin-session-authenticated)
- Public properties listing API (no authentication required)
- Public property detail API (no authentication required)
- Database indexes for publish queries (idempotent creation)
- Admin dashboard UI: publish/unpublish buttons with status-based visibility
- Public properties page: server-side filtering, pagination, search
- Tests for publishing service, admin APIs, public API
- Documentation

**Out of scope (explicitly not implemented):**
- Seller accounts
- Payments or commission collection
- Inspections
- Contact forms
- Analytics
- Image deletion
- Auto-publish on approval

## Architecture

### Publishing Service (`src/services/property-moderation.service.mjs`)

Four new exported functions:

| Function | Description |
|---|---|
| `publishProperty(propertyId, adminId, options)` | Atomically publishes an approved, unpublished property |
| `unpublishProperty(propertyId, adminId, options)` | Atomically unpublishes an approved, published property |
| `getPublishedProperties({ page, limit, filters, sort })` | Returns published properties with pagination, filtering, sorting |
| `getPublishedPropertyById(propertyId)` | Returns a single published property by ID |

#### Atomic Conditional Updates

Both `publishProperty` and `unpublishProperty` use MongoDB `findOneAndUpdate` with a filter that matches the required current state:

- **Publish**: `{ approvalStatus: "approved", isPublished: false }` → sets `isPublished: true`, `publishedAt`, `publishedBy`
- **Unpublish**: `{ approvalStatus: "approved", isPublished: true }` → sets `isPublished: false`, `unpublishedAt`, `unpublishedBy`

If no document matches the filter, the update returns `value: null`, and the service distinguishes between "not found" (404) and "wrong state" (409) by checking the document's current state. This prevents race conditions where two concurrent requests could both succeed.

#### Moderation History

Every publish/unpublish action appends a `moderationHistory` entry with action type (`"published"` or `"unpublished"`), admin ID, previous status, new status, and optional note.

#### Public Field Filtering

`getPublishedProperties` projects only safe public fields:
`submissionReference, title, description, propertyType, purpose, askingPrice, currency, bedrooms, bathrooms, areaSize, areaUnit, condition, amenities, state, lga, city, neighbourhood, fullAddress, submittedAt, images`

Internal fields (`_id`, `_fingerprint`, moderation history, submitter contact info) are excluded.

### Netlify Functions

| Endpoint | Method | Auth | Description |
|---|---|---|---|
| `/api/admin/properties/:id/publish` | POST | Admin session + CSRF + Origin | Publish an approved property |
| `/api/admin/properties/:id/unpublish` | POST | Admin session + CSRF + Origin | Unpublish an approved property |
| `/api/public/properties` | GET | None | List approved + published properties |
| `/api/public/properties/:id` | GET | None | Get a single published property |

All admin endpoints use `withAdminAuth(handler, { requireCsrf: true, validateOrigin: true })`.

### Database Indexes (`src/database/indexes.mjs`)

New index (idempotent):

```js
{ isPublished: 1, approvalStatus: 1, submittedAt: -1 }
```

Name: `properties_published_status_submitted_index`

Supports the public listing query pattern: filter by `isPublished + approvalStatus`, sort by `submittedAt`.

### Frontend

#### Admin Dashboard (`site/admin/assets/js/admin.js`)

- Publish and unpublish buttons added to the property review modal
- Button visibility is status-driven:
  - **Publish** shown when `approvalStatus === "approved"` AND `isPublished === false`
  - **Unpublish** shown when `approvalStatus === "approved"` AND `isPublished === true`
- Unpublish action shows a confirmation dialog
- Both actions show toast notifications and refresh the listings on success

#### Public Properties Page (`site/assets/js/properties.js`)

- Fetches from `/api/public/properties` with server-side pagination and filtering
- Sends filter query parameters: `state`, `city`, `purpose`, `propertyType`, `minBedrooms`, `minPrice`, `maxPrice`, `sort`
- Page size: 9 per page
- Maps backend response fields to UI expectations:
  - `askingPrice` → price display
  - `submissionReference` → property detail link ID
  - `images[0].secureUrl` → card image
  - `fullAddress` / `neighbourhood` / `city` / `state` → location display
- Defence-in-depth: filters out any non-approved or non-published records on the client too

## API Reference

### POST /api/admin/properties/:id/publish

**Headers:** `Cookie: apex_session=...`, `x-csrf-token: ...`, `Origin: ...`

**Response (200):**
```json
{
  "success": true,
  "message": "Property published successfully.",
  "data": {
    "submissionReference": "APX-A1B2C3D4",
    "approvalStatus": "approved",
    "isPublished": true,
    "publishedAt": "2026-12-18T10:00:00.000Z",
    "publishedBy": "admin-123"
  }
}
```

**Error responses:**
- `400` - Invalid property ID
- `401` - Unauthorized (no valid admin session)
- `403` - CSRF token invalid or Origin untrusted
- `404` - Property not found
- `409` - Property not in approvable/unpublished state

### POST /api/admin/properties/:id/unpublish

**Headers:** `Cookie: apex_session=...`, `x-csrf-token: ...`, `Origin: ...`

**Body (optional):** `{ "note": "administrative note" }`

**Response (200):**
```json
{
  "success": true,
  "message": "Property unpublished successfully.",
  "data": {
    "submissionReference": "APX-A1B2C3D4",
    "approvalStatus": "approved",
    "isPublished": false,
    "unpublishedAt": "2026-12-18T10:00:00.000Z",
    "unpublishedBy": "admin-123"
  }
}
```

### GET /api/public/properties

**Query parameters:**
- `page` (default: 1) - Page number
- `limit` (default: 10, max: 50) - Items per page
- `state` - Filter by state
- `city` - Filter by city
- `neighbourhood` - Filter by neighbourhood
- `purpose` - Filter by purpose (sale/rent/lease)
- `propertyType` - Filter by property type
- `minPrice` / `maxPrice` - Price range filter
- `minBedrooms` - Minimum bedrooms filter
- `sort` - `newest` (default), `price_asc`, `price_desc`

**Response (200):**
```json
{
  "success": true,
  "data": {
    "properties": [...],
    "pagination": {
      "total": 42,
      "page": 1,
      "totalPages": 5,
      "limit": 10
    }
  }
}
```

### GET /api/public/properties/:id

**Response (200):**
```json
{
  "success": true,
  "data": {
    "property": {
      "submissionReference": "APX-A1B2C3D4",
      "title": "...",
      "description": "...",
      "propertyType": "...",
      "purpose": "...",
      "askingPrice": 100000000,
      "currency": "NGN",
      "bedrooms": 3,
      "bathrooms": 2,
      "state": "Lagos",
      "city": "...",
      "neighbourhood": "...",
      "fullAddress": "...",
      "submittedAt": "...",
      "images": [...]
    }
  }
}
```

## Testing

Run all tests:

```bash
npm test
```

Test coverage for Phase 08 is in `tests/unit/property-moderation.test.mjs` (40 tests total, including 24 new publishing tests).

New test categories:
- `publishProperty`: success, note, non-approved, already published, 404, 400
- `unpublishProperty`: success, note, non-published, unapproved, 404, 400
- `getPublishedProperties`: filter by approval+published, pagination, state, purpose, price range, minBedrooms, internal field exclusion
- `getPublishedPropertyById`: published, unpublished (404), non-approved (404), non-existent (404), invalid ID (400)

## Security

- Publish/unpublish require a valid administrator session (verified via HTTP-only cookie)
- CSRF token validation required for all state-changing admin endpoints
- Origin header validated against trusted origins list
- Admin identity derived from session only (never from request body)
- Atomic conditional MongoDB updates prevent publish/unpublish race conditions
- Public API exposes only approved + published properties
- No internal fields (`_fingerprint`, moderation history, submitter contact) exposed in public responses
- Whitelist-based sort field validation prevents NoSQL injection via sort parameter
