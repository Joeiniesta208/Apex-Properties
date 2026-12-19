import { authenticateAdmin } from "../../../src/services/admin-auth.mjs";
import { buildSessionCookie } from "../../../src/security/session.mjs";
import {
  generateCsrfToken,
  buildCsrfCookie,
} from "../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse, parseJsonBody } from "../_shared/response.mjs";

/**
 * Administrator login endpoint.
 *
 * POST /api/admin/login
 * Content-Type: application/json
 * Body: { email, password }
 * Headers: x-csrf-token (required), Origin (required in production)
 *
 * On success, sets HTTP-only, Secure, SameSite session cookie and CSRF cookie.
 * Does NOT expose credentials, tokens, or internal paths in the response.
 *
 * Bootstrap admin provisioning is NOT triggered here. Admins must be provisioned
 * separately via the CLI provisioning script or a protected provisioning endpoint.
 */
export default async function handler(request) {
  if (request.method !== "POST") {
    return createErrorResponse(405, "Method not allowed. Use POST.");
  }

  // Origin validation
  const origin = request.headers.get("origin") || null;
  const trustedOrigins = process.env.TRUSTED_ORIGINS
    ? new Set(process.env.TRUSTED_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean))
    : new Set();

  if (trustedOrigins.size > 0 && origin && !trustedOrigins.has(origin)) {
    return createErrorResponse(403, "Origin not trusted.");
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

  const body = await parseJsonBody(request);
  if (!body) {
    return createErrorResponse(400, "Invalid request body.");
  }

  const { email, password } = body;

  if (!email || !password) {
    return createErrorResponse(400, "Email and password are required.");
  }

  // Extract client metadata for session tracking
  const meta = {
    ip: request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || null,
    userAgent: request.headers.get("user-agent") || null,
  };

  const result = await authenticateAdmin(email, password, meta);

  if (!result.success) {
    // Generic error to prevent email enumeration
    return createErrorResponse(401, result.error || "Invalid email or password.");
  }

  // Generate CSRF token for subsequent requests
  const csrfToken = generateCsrfToken();

  // Build Set-Cookie headers
  const sessionCookie = buildSessionCookie(result.session.token, true);
  const csrfCookie = buildCsrfCookie(csrfToken, true);

  return createResponse(200, {
    success: true,
    message: "Signed in successfully.",
    admin: {
      id: result.adminId,
      email: result.email,
    },
    csrfToken,
  }, {
    "Set-Cookie": [sessionCookie, csrfCookie],
  });
}
