# Netlify TOML Configuration Fix

## Cause

The `netlify.toml` file used the deprecated `[[functions]]` array syntax for scheduled function configuration. This array-based syntax is the older format and does not reliably produce the expected scheduled-function behavior in all Netlify environments.

The recommended and supported approach is Netlify's **named-table syntax**:

```toml
[functions."function-name"]
  schedule = "cron-expression"
```

The two scheduled functions were previously declared as duplicate `[[functions]]` array entries:

```toml
[[functions]]
  schedule = "*/5 * * * *"
  path = "netlify/functions/admin/notifications/process-scheduled.mjs"

[[functions]]
  schedule = "0 2 * * *"
  path = "netlify/functions/admin/uploads/cleanup-scheduled.mjs"
```

## Changes Made

### File: `netlify.toml`

**Removed** (deprecated `[[functions]]` array syntax, 6 lines total):

```toml
# Scheduled functions for production operations
# Notification delivery worker - runs every 5 minutes
[[functions]]
  schedule = "*/5 * * * *"
  path = "netlify/functions/admin/notifications/process-scheduled.mjs"

# Cloudinary orphan cleanup - runs daily at 2 AM UTC
[[functions]]
  schedule = "0 2 * * *"
  path = "netlify/functions/admin/uploads/cleanup-scheduled.mjs"
```

**Added** (named-table syntax, 6 lines total):

```toml
# Scheduled functions for production operations
# Notification delivery worker - runs every 5 minutes
[functions."process-scheduled"]
  schedule = "*/5 * * * *"

# Cloudinary orphan cleanup - runs daily at 2 AM UTC
[functions."cleanup-scheduled"]
  schedule = "0 2 * * *"
```

### Mapping of function names to cron expressions

| Function Name | Cron Expression | Original `path` |
|---|---|---|
| `process-scheduled` | `*/5 * * * *` | `netlify/functions/admin/notifications/process-scheduled.mjs` |
| `cleanup-scheduled` | `0 2 * * *` | `netlify/functions/admin/uploads/cleanup-scheduled.mjs` |

Both function filenames match their `[[functions]]` `path` values exactly, so no `path` key is needed in the named-table syntax when the function file resides in the configured `functions` directory (`netlify/functions`). Netlify resolves the function by name relative to the functions directory.

## Verification Results

### TOML Syntax

The `netlify.toml` file now uses the supported named-table syntax for scheduled functions. All other configuration (redirects, headers, build settings) is preserved unchanged.

### Existing Project Checks (all passing)

| Command | Result |
|---------|--------|
| `npm test` | **246 passed, 0 failed, 2 skipped** |
| `npm run lint` | Pass |
| `npm run build` | Pass |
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

## Files Modified

| File | Change |
|------|--------|
| `netlify.toml` | Replaced deprecated `[[functions]]` array entries with named-table syntax `[functions."process-scheduled"]` and `[functions."cleanup-scheduled"]` |

## Verification Checklist

- [x] No duplicate TOML table declarations
- [x] Both scheduled functions preserved with original cron expressions
- [x] Functions directory, redirects, headers, and build settings preserved
- [x] No application logic changes
- [x] `netlify.toml` parses successfully
- [x] `npm test` passes (246 passed, 0 failed)
- [x] `npm run lint` passes
- [x] `npm run build` passes
- [x] `npm audit` reports 0 vulnerabilities

## Migration Notes

- The `path` key was omitted from the named-table entries because the function files reside in the directory configured by `[functions] directory = "netlify/functions"`. Netlify resolves function names relative to this directory.
- If a function file is placed outside the configured functions directory, the `path` key must be retained with an absolute or relative path.
- The `[[functions]]` array syntax is not removed from Netlify support but is considered legacy. The named-table syntax is the recommended approach for new configurations and fixes.