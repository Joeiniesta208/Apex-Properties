import { logoutCurrentSession } from "../../../src/services/admin-auth.mjs";
import { clearSessionCookie, clearCsrfCookie } from "../../../src/security/session.mjs";
import { clearCsrfCookie as clearCsrfCookieMiddleware } from "../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse } from "../_shared/response.mjs";

/**
 * Administrator logout endpoint.
 *
 * POST /api/admin/logout
 * Cookie: apex_session=<token>, apex_csrf=<token>
 * Headers: x-csrf-token (required)
 *
 * Revokes only the current session (the one associated with the provided
 * token) and clears both session and CSRF cookies. Other legitimate sessions
 * for the same administrator are NOT affected.
 */
export default async function handler(request) {
  if (request.method !== "POST") {
    return createErrorResponse(405, "Method not allowed. Use POST.");
  }

  // CSRF validation
  const csrfHeader = request.headers.get("x-csrf-token") || "";
  const cookieHeader = request.headers.get("cookie") || "";
  const csrfCookieMatch = cookieHeader.match(/(?:^|;\s*)apex_csrf=([^;]+)/);
  const cookieCsrfToken = csrfCookieMatch ? csrfCookieMatch[1] : null;

  if (!csrfHeader || !cookieCsrfToken) {
    return createErrorResponse(403, "CSRF token required.");
  }

  const { safeCompare } = await import("../../../src/security/password.mjs");
  if (!safeCompare(csrfHeader, cookieCsrfToken)) {
    return createErrorResponse(403, "Invalid CSRF token.");
  }

  // Extract session token from cookie
  const sessionTokenMatch = cookieHeader.match(/(?:^|;\s*)apex_session=([^;]+)/);
  const sessionToken = sessionTokenMatch ? sessionTokenMatch[1] : null;

  if (sessionToken) {
    try {
      await logoutCurrentSession(sessionToken);
    } catch {
      // Ignore errors during logout cleanup
    }
  }

  // Clear both session and CSRF cookies
  return createResponse(200, {
    success: true,
    message: "Signed out successfully.",
  }, {
    "Set-Cookie": [clearSessionCookie(), clearCsrfCookieMiddleware()],
  });
}
