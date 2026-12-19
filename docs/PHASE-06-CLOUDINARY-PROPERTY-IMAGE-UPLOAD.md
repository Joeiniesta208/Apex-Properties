# Phase 06: Cloudinary Property Image Upload and Management

## Overview

Phase 06 implements secure Cloudinary image upload and property image management for Apex Properties. This includes Cloudinary configuration, signed upload URL generation, direct browser-to-Cloudinary uploads, server-side image verification, and property submission integration with image metadata.

No property publication, Cloudinary deletion, or admin dashboard UI changes were implemented in this phase. Those are deferred to Phase 07 and later.

## New Files Created

| File | Purpose |
|------|---------|
| `src/services/cloudinary-service.mjs` | Cloudinary service module (signed upload, asset verification, upload tracking) |
| `src/validators/image-upload.mjs` | Image upload validation (file type, size, count, metadata) |
| `netlify/functions/uploads/sign.mjs` | POST `/api/uploads/sign` - Signed upload signature endpoint |
| `tests/unit/cloudinary-upload.test.mjs` | Cloudinary service unit tests (5 tests) |
| `tests/security/cloudinary-upload-security.test.mjs` | Cloudinary security tests (7 tests) |
| `docs/PHASE-06-CLOUDINARY-PROPERTY-IMAGE-UPLOAD.md` | This document |

## Files Modified

| File | Change |
|------|---------|
| `site/assets/js/list.js` | Connected form to Cloudinary upload workflow with preview, progress, retry, and verification |
| `site/list.html` | Updated max images text (8 images, 8MB each) |
| `netlify.toml` | Added redirect for `/api/uploads/sign` |
| `.env.example` | Added `CLOUDINARY_UPLOAD_FOLDER` variable |
| `src/services/submission-service.mjs` | Added image verification, idempotency key fingerprinting includes image public IDs |
| `src/validators/property-submission.mjs` | Added image validation (max 8 images, 8MB each, allowed formats) |
| `src/database/indexes.mjs` | Added `upload_records` collection indexes (publicId unique, expiresAt TTL, attached+expires) |
| `package.json` | Added `cloudinary` dependency |
| `README.md` | Updated with Cloudinary upload functionality |
| `docs/PHASE-04-PUBLIC-PROPERTY-SUBMISSION.md` | Updated to reference image upload |

## API Endpoints

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `POST /api/uploads/sign` | POST | CSRF only | Generate signed upload parameters for direct browser-to-Cloudinary upload |

### POST /api/uploads/sign

**Headers:**
- `Content-Type: application/json` (required)
- `x-upload-csrf` (required, CSRF token)
- `Origin` (validated against TRUSTED_ORIGINS in production)

**Body:** JSON with upload request parameters

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "cloudName": "...",
    "apiKey": "...",
    "timestamp": 1234567890,
    "publicId": "apex-properties/...",
    "folder": "apex-properties",
    "resourceType": "image",
    "signature": "...",
    "fileSize": 12345,
    "expiresIn": 3600
  },
  "message": "Upload signature generated successfully."
}
```

## Cloudinary Upload Workflow

The direct browser-to-Cloudinary upload workflow:

1. **User selects images** via the property submission form (max 8 images, 8 MB each, JPG/PNG/WEBP)
2. **Browser validates** file type, size, and count locally
3. **Browser requests signed upload parameters** via `POST /api/uploads/sign` with CSRF token
4. **Server generates signed parameters** including timestamp, signature, public ID, folder, etc.
5. **Browser uploads image directly to Cloudinary** via `POST https://api.cloudinary.com/v1_1/{cloudName}/image/upload`
6. **Cloudinary returns upload result** with public ID, secure URL, format, dimensions, size
7. **User submits property form** with verified image metadata
8. **Server verifies each image** against Cloudinary (public ID, format, size, resource type)
9. **Property is stored** with verified image metadata and `approvalStatus: "pending"`

## Image Validation Rules

| Rule | Limit |
|------|-------|
| Maximum images per property | 8 |
| Maximum file size per image | 8 MB |
| Allowed formats | JPG, JPEG, PNG, WEBP |
| Rejected formats | SVG, GIF, BMP, TIFF, and all others |
| Zero-byte files | Rejected |
| Misleading extensions | Rejected (actual format verified) |

## Server-Side Image Verification

When `/api/submissions/create` receives image references:

1. **Verify each asset against Cloudinary** using server-side credentials
2. **Confirm the asset exists** in Cloudinary
3. **Confirm it belongs to the `apex-properties` folder**
4. **Confirm resource type is `image`**
5. **Confirm format is allowed** (jpg, jpeg, png, webp)
6. **Confirm size is within limit** (8 MB)
7. **Confirm public ID matches server-generated ID**
8. **Reject arbitrary external URLs**
9. **Reject assets belonging to another folder or Cloudinary account**
10. **Reject duplicate image references** in one property submission

## Database Changes

### New Collection: `upload_records`

| Collection | Index | Type | Purpose |
|------------|-------|------|---------|
| `upload_records` | `publicId` | Unique | Prevent duplicate upload records |
| `upload_records` | `expiresAt` | TTL | Automatically remove expired upload records (24 hours) |
| `upload_records` | `attached + expiresAt` | Compound | Find unattached uploads past expiration |

### Modified Collection: `properties`

| Field | Type | Description |
|-------|------|-------------|
| `images` | Array | Array of verified Cloudinary image metadata objects |

Each image object contains:
- `publicId` - Cloudinary public ID
- `secureUrl` - Cloudinary secure URL
- `format` - Image format (jpg, jpeg, png, webp)
- `width` - Image width in pixels
- `height` - Image height in pixels
- `bytes` - Image file size in bytes
- `resourceType` - Cloudinary resource type ("image")
- `uploadedAt` - ISO timestamp when uploaded

### Orphaned Upload Strategy

Uploaded images that are not attached to a property submission within 24 hours are considered orphaned:

1. Upload records are created when signed upload signatures are generated
2. Upload records are marked as attached when a property submission succeeds
3. A scheduled cleanup process identifies unattached uploads past their 24-hour expiration
4. Orphaned Cloudinary assets are deleted using server-side credentials
5. Orphaned upload records are removed from MongoDB
6. Cleanup operations are logged (without exposing credentials)
7. Cleanup is idempotent - safe to run multiple times

> **Important:** MongoDB TTL indexes delete documents from MongoDB, NOT from Cloudinary. Cloudinary cleanup must be handled explicitly via the Cloudinary API.

## Security Controls

| Control | Implementation |
|---------|---------------|
| Cloudinary API secret | Never exposed to frontend; server-side only |
| Upload signatures | Generated server-side; never client-generated |
| Public folder restriction | Uploads restricted to `apex-properties/` folder |
| Public ID validation | Must match `apex-properties/<32-hex-chars>` format |
| File type validation | Both client-side and server-side validation |
| File size validation | Both client-side and server-side (8 MB max) |
| Image count validation | Maximum 8 images per property |
| Server-side asset verification | Every image verified against Cloudinary before property creation |
| No client-supplied URLs | Arbitrary external URLs rejected |
| Image metadata validation | Width, height, bytes, resource type all validated |
| Rate limiting | Upload signing requests rate-limited per IP |

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `CLOUDINARY_CLOUD_NAME` | Yes | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Yes | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Yes | Cloudinary API secret |
| `CLOUDINARY_UPLOAD_FOLDER` | No | Cloudinary folder for property images (default: `apex-properties`) |

**Production:** Configure all Cloudinary environment variables in Netlify environment variable settings. Never commit real credentials.

## Test Results

| Test Suite | Tests | Passed | Failed |
|------------|-------|--------|--------|
| `tests/unit/cloudinary-upload.test.mjs` | 5 | 5 | 0 |
| `tests/security/cloudinary-upload-security.test.mjs` | 7 | 7 | 0 |
| **All Phase 06 tests** | **12** | **12** | **0** |
| **All project tests** | **102** | **102** | **0** |

## Remaining Limitations

1. **Real Cloudinary integration not tested** - Tests use mocked Cloudinary SDK; no real Cloudinary account was configured for testing
2. **Real MongoDB integration not tested** - Tests use in-memory mock database; real MongoDB integration requires `MONGODB_URI` configured
3. **No `netlify dev` execution** - Browser console and network verification not performed
4. **Orphaned upload cleanup not automated** - The cleanup function exists but no scheduled mechanism exists to run it automatically
5. **Admin dashboard UI not updated** - The admin property details page returns image metadata but the admin UI doesn't yet display images

## Recommended Next Phase

Phase 07: Property publication API (making approved properties publicly visible).

## Recommended Git Commit Message

```
feat: implement Cloudinary property image upload (Phase 06)

- Add Cloudinary service module (signed upload, asset verification, upload tracking)
- Add image upload validation (file type, size, count, metadata)
- Add POST /api/uploads/sign Netlify Function
- Connect site/list.html frontend to Cloudinary upload workflow
- Update submission service to verify Cloudinary assets server-side
- Add upload records collection and indexes for orphaned cleanup
- Add 12 new automated tests (all passing)
- Add CLOUDINARY_UPLOAD_FOLDER env var
- Update netlify.toml, package.json, .env.example, README.md
```

**Phase 06 is complete. Do not proceed to Phase 07 automatically. Wait for approval.**
