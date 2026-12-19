# Phase 02: Project Restructuring and Backend Foundation

## Overview

Phase 02 established the new project architecture for Apex Properties while preserving the existing website. No authentication, property submission, or Cloudinary upload APIs were implemented in this phase. Those are deferred to Phase 03 and later.

## Previous Folder Structure (Phase 01)

All 29 files were flat in the project root with no folder structure:

```
REAL ESTATE/
├── About.html, About.js, about.css
├── admin.html, admin.css
├── contact.html, contact.css, contact.js
├── create.html, create.css, create.js
├── forgotten.html, forgotten.css
├── index.html
├── list.html, list.css
├── login.html, login.css, login.js
├── pending.html, pending.css, pending.js
├── properties.html, properties.css, properties.js
├── script.js, scriptA.js
├── style.css
├── terms.html, terms.css, terms.js
```

**Problems identified in Phase 01:**
- No `package.json`, no `netlify.toml`, no backend, no database
- No folder structure; all files in root
- Broken script references (5 missing scripts, ~12 missing pages/assets)
- `About.html` (capital A) referenced as `about.html` (case-sensitivity risk)
- Legacy seller auth pages mixed with public pages
- Admin dashboard (`scriptA.js`) used localStorage and was not linked by `admin.html`

## New Folder Structure

```
apex-properties/
├── site/                         # 1. Public frontend (isolated)
│   ├── index.html                # Homepage
│   ├── about.html                # About Us (renamed from About.html)
│   ├── properties.html           # Properties listing
│   ├── list.html                 # List Your Property
│   ├── contact.html              # Contact
│   ├── terms.html                # Terms & Conditions
│   ├── assets/
│   │   ├── css/                  # Public stylesheets
│   │   ├── js/                   # Public JavaScript
│   │   └── images/               # Public images (empty; local assets missing)
│   └── admin/                    # 2. Administrator frontend (isolated)
│       ├── index.html            # Admin dashboard
│       ├── login.html            # NEW: Admin login (stub; real auth in Phase 03)
│       ├── pending.html          # Pending properties review
│       └── assets/
│           ├── css/              # Admin stylesheets
│           └── js/               # Admin JavaScript
├── archive/                      # Preserved legacy files (not exposed publicly)
│   └── legacy-seller-auth/
│       ├── create.html, create.css, create.js
│       ├── login.html, login.css, login.js
│       ├── forgotten.html, forgotten.css
├── netlify/
│   └── functions/                # 3. Netlify serverless functions
│       ├── health.mjs            # Health-check endpoint (GET /api/health)
│       └── _shared/
│           └── response.mjs      # Shared JSON response helper
├── src/                          # 4-9. Backend business logic
│   ├── config/
│   ├── database/                 # MongoDB connection module
│   │   └── connection.mjs        # Reusable MongoDB client (warm instance reuse)
│   ├── models/
│   ├── repositories/
│   ├── services/
│   ├── security/
│   ├── validators/
│   └── utils/
├── scripts/                      # 12. Deployment scripts
├── tests/                        # 10. Automated tests
│   ├── unit/
│   ├── integration/
│   └── security/
├── docs/                         # 11. Documentation
├── package.json                  # 5. Dependencies and scripts
├── netlify.toml                  # 6. Netlify configuration
├── .env.example                  # 7. Environment variable templates
├── .gitignore                    # 11. Git ignore rules
└── README.md                     # 11. Project documentation
```

## Files Moved

| Source | Destination | Reason |
|--------|-------------|--------|
| `index.html` | `site/index.html` | Public frontend |
| `About.html` | `site/about.html` | Renamed for case-safety; public frontend |
| `about.css` | `site/assets/css/about.css` | Public stylesheet |
| `About.js` | `site/assets/js/about.js` | Public JavaScript |
| `properties.html` | `site/properties.html` | Public frontend |
| `properties.css` | `site/assets/css/properties.css` | Public stylesheet |
| `properties.js` | `site/assets/js/properties.js` | Public JavaScript |
| `list.html` | `site/list.html` | Public frontend |
| `list.css` | `site/assets/css/list.css` | Public stylesheet |
| `contact.html` | `site/contact.html` | Public frontend |
| `contact.css` | `site/assets/css/contact.css` | Public stylesheet |
| `contact.js` | `site/assets/js/contact.js` | Public JavaScript |
| `terms.html` | `site/terms.html` | Public frontend |
| `terms.css` | `site/assets/css/terms.css` | Public stylesheet |
| `terms.js` | `site/assets/js/terms.js` | Public JavaScript |
| `style.css` | `site/assets/css/style.css` | Public stylesheet (homepage) |
| `script.js` | `site/assets/js/script.js` | Public JavaScript (homepage menu) |
| `admin.html` | `site/admin/index.html` | Admin dashboard |
| `admin.css` | `site/admin/assets/css/admin.css` | Admin stylesheet |
| `scriptA.js` | `site/admin/assets/js/admin.js` | Admin dashboard logic |
| `pending.html` | `site/admin/pending.html` | Admin pending properties |
| `pending.css` | `site/admin/assets/css/pending.css` | Admin stylesheet |
| `pending.js` | `site/admin/assets/js/pending.js` | Admin pending logic |

## Files Renamed

| Old Name | New Name | Reason |
|----------|----------|--------|
| `About.html` | `site/about.html` | Linux/Netlify case-sensitivity; consistent lowercase naming |

## Files Archived

| Source | Destination | Reason |
|--------|-------------|--------|
| `create.html` | `archive/legacy-seller-auth/create.html` | Seller auth superseded by admin-only auth |
| `create.css` | `archive/legacy-seller-auth/create.css` | Seller auth superseded |
| `create.js` | `archive/legacy-seller-auth/create.js` | Seller auth superseded |
| `login.html` | `archive/legacy-seller-auth/login.html` | Seller auth superseded |
| `login.css` | `archive/legacy-seller-auth/login.css` | Seller auth superseded |
| `login.js` | `archive/legacy-seller-auth/login.js` | Seller auth superseded |
| `forgotten.html` | `archive/legacy-seller-auth/forgotten.html` | Seller auth superseded |
| `forgotten.css` | `archive/legacy-seller-auth/forgotten.css` | Seller auth superseded |

Archived seller authentication pages are NOT exposed through the public website.

## Files Created

| File | Purpose |
|------|---------|
| `site/admin/login.html` | New administrator login page (stub) |
| `site/admin/assets/js/admin-login.js` | Admin login form handler (stub; real auth in Phase 03) |
| `site/assets/js/list.js` | Property submission form handler (stub; real API in later phase) |
| `package.json` | Project manifest with `mongodb` dependency |
| `netlify.toml` | Netlify build, functions, redirects, headers configuration |
| `.env.example` | Environment variable templates (no real credentials) |
| `.gitignore` | Git ignore rules |
| `README.md` | Project documentation |
| `netlify/functions/health.mjs` | Health-check function (GET /api/health) |
| `netlify/functions/_shared/response.mjs` | Shared JSON response helper |
| `src/database/connection.mjs` | MongoDB connection module (warm instance reuse) |
| `docs/PHASE-02-PROJECT-RESTRUCTURING.md` | This document |

## References Repaired

### CSS References
- `site/index.html`: `/style.css` → `../assets/css/style.css`
- `site/about.html`: `/about.css` → `../assets/css/about.css`
- `site/properties.html`: `/properties.css` → `../assets/css/properties.css`
- `site/list.html`: `/list.css` → `../assets/css/list.css`
- `site/contact.html`: `/contact.css` → `../assets/css/contact.css`
- `site/terms.html`: `terms.css` → `../assets/css/terms.css`
- `site/admin/index.html`: `admin.css` → `assets/css/admin.css`
- `site/admin/pending.html`: `/pending.css` → `assets/css/pending.css`

### JavaScript References
- `site/index.html`: `script.js` → `../assets/js/script.js`
- `site/about.html`: `js/about.js` → `../assets/js/about.js`
- `site/properties.html`: `js/properties.js` → `../assets/js/properties.js`
- `site/list.html`: `js/list-property.js` → `../assets/js/list.js` (new stub)
- `site/contact.html`: `js/contact.js` → `../assets/js/contact.js`
- `site/terms.html`: `terms.js` → `../assets/js/terms.js`
- `site/admin/index.html`: `admin.js` → `assets/js/admin.js`
- `site/admin/pending.html`: `../js/pending.js` → `assets/js/pending.js`

### Navigation Links
- `site/about.html`: `seller.html` → `list.html` (2 occurrences)
- `site/properties.html`: `seller.html` → `list.html` (2 occurrences); removed stray text node
- `site/list.html`: Removed `login.html` link (archived)
- `site/contact.html`: `seller.html` → `list.html`
- `site/terms.html`: `login.html` → `../admin/login.html` (2 occurrences); `seller-register.html` → `list.html`

### Admin Sidebar (site/admin/pending.html)
- `dashboard.html` → `index.html`
- Removed links to `properties.html`, `approved.html`, `rejected.html`, `sellers.html` (do not exist)

## Dependencies Installed

| Package | Version | Purpose |
|---------|---------|---------|
| `mongodb` | ^6.8.0 | Official MongoDB Node.js driver |

No authentication, payment, or Cloudinary packages were installed prematurely.

## Netlify Configuration

### netlify.toml

- **Publish directory**: `site`
- **Functions directory**: `netlify/functions`
- **Node.js runtime**: Default (Netlify managed)
- **Redirects**:
  - `/api/health` → `/.netlify/functions/health` (200)
  - `/admin/*` → `/admin/index.html` (200)
  - `/*` → `/index.html` (200) - SPA fallback
- **Security headers**:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`

### Health-Check Endpoint

- **URL**: `GET /api/health`
- **Function**: `netlify/functions/health.mjs`
- **Response**:
  ```json
  {
    "success": true,
    "application": "Apex Properties",
    "status": "operational"
  }
  ```
- **Does NOT expose**: Database credentials, environment variable values, internal server paths, secret configuration, sensitive debugging information.
- **Does NOT connect to a database** at this stage.

## Environment Variables

Defined in `.env.example` (placeholders only, no real credentials):

| Variable | Purpose |
|----------|---------|
| `MONGODB_URI` | MongoDB Atlas connection string |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name (future phase) |
| `CLOUDINARY_API_KEY` | Cloudinary API key (future phase) |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret (future phase) |
| `ADMIN_BOOTSTRAP_EMAIL` | Initial administrator email |
| `ADMIN_BOOTSTRAP_PASSWORD` | Initial administrator password |
| `SESSION_SECRET` | Session cookie signing secret |
| `RATE_LIMIT_SALT` | Rate limiting hash salt |
| `NODE_ENV` | Environment (development/production) |

Production secrets must be configured in Netlify environment variable settings. Never commit `.env` files.

## MongoDB Connection Preparation

`src/database/connection.mjs` provides:

- Reads `MONGODB_URI` from environment variables
- Reuses a single `MongoClient` across warm Netlify function instances
- Avoids opening a new connection for every request
- Handles connection failures safely (no credential logging)
- Graceful error handling with `closeDbConnection()` and `isDbConnected()`

No production collections or business models were created in this phase. The future collection architecture is documented in the Phase 01 audit report.

## Administrator Isolation

- All administrator frontend files are inside `site/admin/`
- Administrator login is at `site/admin/login.html` (separate from legacy seller login)
- Public routes (browse, submit, contact, inspect) are structurally separated from admin routes
- No frontend-only security (hidden buttons/redirects) is relied upon
- All administrative API operations will require server-side authorization in Phase 03+

## Testing Results

| Check | Status | Notes |
|-------|--------|-------|
| HTML pages exist | Verified | 6 public pages + 3 admin pages |
| CSS references | Repaired | All stylesheets correctly linked |
| JavaScript references | Repaired | All scripts correctly linked |
| Stubs created | Verified | `list.js`, `admin-login.js` |
| Health-check function | Created | `netlify/functions/health.mjs` |
| package.json | Created | With `mongodb` dependency |
| netlify.toml | Created | With redirects and headers |
| .env.example | Created | Placeholder descriptions only |
| .gitignore | Created | Excludes node_modules, .env, .netlify, coverage |
| MongoDB connection | Created | `src/database/connection.mjs` |

**Note**: Browser console errors and runtime execution were not tested in this phase because no local server was started and no tests were executed. Tests will need to be run with `npm test` after dependencies are installed.

## Remaining Issues

1. **Missing local images**: `images/login-property.jpg`, `images/register-property.jpg`, `assets/property-placeholder.jpg` are referenced in CSS/JS but do not exist. External Unsplash images are used as fallback.
2. **Missing `privacy.html`**: Referenced in `terms.html` but does not exist. Documented; not created to avoid misleading links.
3. **Missing `seller.html`**: Was referenced from multiple pages; replaced with `list.html`.
4. **Health-check endpoint not runtime-tested**: Requires `netlify dev` or deployment to verify.
5. **MongoDB connection not connected**: No `MONGODB_URI` configured; connection module is ready but not tested against a real database.
6. **Admin login is a stub**: Real authentication (bcrypt, cookies, sessions) is Phase 03.

## Known Limitations

- No build step (static site served directly)
- No test files exist yet (`tests/` directories are empty)
- No linting configured
- No CI/CD pipeline
- Administrator authentication not yet implemented
- Property submission API not yet implemented
- Cloudinary integration not yet implemented
- Rate limiting and idempotency not yet implemented
