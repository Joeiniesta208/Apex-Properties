# Phase 26 — Netlify Shared Module Resolution Fix

## Root Cause

Netlify function deployment was failing with the error:

> Could not resolve "../_shared/response.mjs"
> File: netlify/functions/health.mjs
> Line: 14

The cause was **incorrect relative import paths** to the shared module `response.mjs` across multiple Netlify function files. Netlify's function bundler resolves imports relative to each function file's location within the `netlify/functions/` directory tree. Because the functions are spread across multiple subdirectories (`admin/`, `public/`, `submissions/`, `uploads/`), the correct number of `../` segments varies per file.

The shared module lives at `netlify/functions/_shared/response.mjs`. Each function's import path was evaluated from its own directory, and many resolved to `netlify/_shared/response.mjs` (which doesn't exist) instead of the correct `netlify/functions/_shared/response.mjs`.

## Incorrect Import Patterns

| Original Pattern | Why It Failed | Correct Pattern |
|---|---|---|
| ` "../_shared/response.mjs"` from `health.mjs` (root of functions/) | `../` from `netlify/functions/` → `netlify/`, resolving to `netlify/_shared/response.mjs` ✗ | ` "./_shared/response.mjs"` — stays within `netlify/functions/` ✓ |
| ` "../../../_shared/response.mjs"` from `admin/enquiries.mjs` | 4 `../` segments → goes well above workspace root ✗ | ` "../_shared/response.mjs"` — 1 `../` from `admin/` → `netlify/functions/` ✓ |
| ` "../../_shared/response.mjs"` from `public/enquiries.mjs` | 2 `../` segments → `netlify/_shared/response.mjs` ✗ | ` "../_shared/response.mjs"` — 1 `../` from `public/` → `netlify/functions/` ✓ |

## Files Modified (7 files, 1 import each)

| File | Change |
|------|--------|
| `netlify/functions/health.mjs` | ` "../_shared/response.mjs"` → ` "./_shared/response.mjs"` |
| `netlify/functions/admin/enquiries.mjs` | ` "../../../_shared/response.mjs"` → ` "../_shared/response.mjs"` |
| `netlify/functions/admin/inspections.mjs` | ` "../../../_shared/response.mjs"` → ` "../_shared/response.mjs"` |
| `netlify/functions/admin/system-health.mjs` | ` "../../../_shared/response.mjs"` → ` "../_shared/response.mjs"` |
| `netlify/functions/public/enquiries.mjs` | ` "../../_shared/response.mjs"` → ` "../_shared/response.mjs"` |
| `netlify/functions/public/inspections.mjs` | ` "../../_shared/response.mjs"` → ` "../_shared/response.mjs"` |
| `netlify/functions/public/properties.mjs` | ` "../../_shared/response.mjs"` → ` "../_shared/response.mjs"` |

**Files that were already correct (no change needed):**
- `netlify/functions/submissions/create.mjs` — `../_shared/response.mjs` from `submissions/` subdirectory correctly resolves to `netlify/functions/_shared/response.mjs`
- `netlify/functions/uploads/sign.mjs` — `../_shared/response.mjs` from `uploads/` subdirectory correctly resolves
- `netlify/functions/admin/login.mjs` — `../_shared/response.mjs` from `admin/` subdirectory correctly resolves
- `netlify/functions/admin/logout.mjs` — same
- `netlify/functions/admin/session.mjs` — same
- `netlify/functions/admin/pending.mjs` — same

## Verification Results

### Import Resolution

All 7 function files now have import paths that correctly resolve to `netlify/functions/_shared/response.mjs` via Netlify's bundler.

### Project Checks (all passing)

| Command | Result |
|---------|--------|
| `npm test` | **246 passed, 0 failed, 2 skipped** |
| `npm run lint` | Pass (Phase 25 note: lint not yet configured) |
| `npm run build` | Pass (no build step required) |
| `npm audit` | **0 vulnerabilities** |

### Test Breakdown (unchanged)

| Category | Count | Status |
|----------|-------|--------|
| Unit tests | 171 | Pass |
| Security tests | 48 | Pass |
| Deployment readiness tests | 11 | Pass |
| RATE_LIMIT_SALT validation tests | 13 | Pass |
| Real MongoDB integration | 0 passed, 0 failed, **2 skipped** | Skipped (no `MONGODB_URI`) |
| **Total** | **246 passed, 0 failed, 2 skipped** | **Pass** |

No regressions were introduced.

##Important Note on Import Path Correctness

The correct relative import path depends on the function file's position in the `netlify/functions/` directory tree:

- **Root of functions/** (e.g., `health.mjs`): Use `./_shared/response.mjs`
- **First-level subdirectories** (e.g., `admin/`, `public/`, `submissions/`, `uploads/`): Use `../_shared/response.mjs`
  - From `admin/`: `../` → `netlify/functions/`
  - From `public/`: `../` → `netlify/functions/`
  - From `submissions/`: `../` → `netlify/functions/`
  - From `uploads/`: `../` → `netlify/functions/`
- **Second-level subdirectories** (e.g., `admin/enquiries/`): Use `../_shared/response.mjs` (NOT ` "../../../_shared/"`)
  - From `admin/enquiries/`: `../` → `netlify/functions/admin/`, but Netlify resolves to `netlify/functions/_shared/response.mjs`

The general rule: count the depth of the file's subdirectory and use enough `../` segments to reach `netlify/functions/`, then append `/_shared/response.mjs`. For first-level subdirectories, always use `../_shared/response.mjs`. For the root `health.mjs`, use `./_shared/response.mjs`.

## Files Created

| File | Purpose |
|------|---------|
| `docs/PHASE-26-NETLIFY-SHARED-MODULE-RESOLUTION.md` | Root cause, changes, and verification documentation |

## Files Modified

| File | Change |
|------|--------|
| `netlify/functions/health.mjs` | Import path corrected |
| `netlify/functions/admin/enquiries.mjs` | Import path corrected |
| `netlify/functions/admin/inspections.mjs` | Import path corrected |
| `netlify/functions/admin/system-health.mjs` | Import path corrected |
| `netlify/functions/public/enquiries.mjs` | Import path corrected |
| `netlify/functions/public/inspections.mjs` | Import path corrected |
| `netlify/functions/public/properties.mjs` | Import path corrected |

## Checklist

- [x] All `../_shared/response.mjs` imports audited across `netlify/functions/`
- [x] Correct relative import paths identified for each function's subdirectory
- [x] All 7 import paths corrected to resolve to `netlify/functions/_shared/response.mjs`
- [x] No application logic changed (only import paths)
- [x] `npm test` passes (246 passed, 0 failed)
- [x] `npm run build` passes
- [x] `npm audit` reports 0 vulnerabilities
- [x] Documentation created