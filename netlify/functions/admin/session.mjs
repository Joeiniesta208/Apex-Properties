import { validateSession } from "../../../src/security/session.mjs";
import { getAdminProfile } from "../../../src/services/admin-auth.mjs";
import {
  generateCsrfToken,
  buildCsrfCookie,
} from "../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse } from "../_shared/response.mjs";

/**
 * Session validation endpoint.
 *
 * GET /api/admin/session
 * Cookie: apex_session=<token>, apex_csrf=<token>
 *
 * Returns whether the current session is valid and the associated admin profile.
 * Includes a CSRF token for subsequent state-changing requests.
 * Used by the frontend to check authentication status on page load.
 */
export default async function handler(request) {
  if (request.method !== "GET") {
    return createErrorResponse(405, "Method not allowed. Use GET.");
  }

  const cookieHeader = request.headers.get("cookie") || "";
  const tokenMatch = cookieHeader.match(/(?:^|;\s*)apex_session=([^;]+)/);
  const token = tokenMatch ? tokenMatch[1] : null;

  if (!token) {
    // No session; still provide a CSRF token so the login page can use it
    const csrfToken = generateCsrfToken();
    return createResponse(200, {
      authenticated: false,
      admin: null,
      csrfToken,
    }, {
      "Set-Cookie": buildCsrfCookie(csrfToken, true),
    });
  }

  const { adminId, valid } = await validateSession(token);

  if (!valid || !adminId) {
    const csrfToken = generateCsrfToken();
    return createResponse(200, {
      authenticated: false,
      admin: null,
      csrfToken,
    }, {
      "Set-Cookie": buildCsrfCookie(csrfToken, true),
    });
  }

  const admin = await getAdminProfile(adminId);

  if (!admin) {
    const csrfToken = generateCsrfToken();
    return createResponse(200, {
      authenticated: false,
      admin: null,
      csrfToken,
    }, {
      "Set-Cookie": buildCsrfCookie(csrfToken, true),
    });
  }

  // Provide a fresh CSRF token with each session check
  const csrfToken = generateCsrfToken();
  return createResponse(200, {
    authenticated: true,
    admin: {
      id: admin.id,
      email: admin.email,
      role: admin.role,
    },
    csrfToken,
  }, {
    "Set-Cookie": buildCsrfCookie(csrfToken, true),
  });
}
