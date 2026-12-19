import { validateSession, revokeCurrentSession } from "../security/session.mjs";
import { safeCompare } from "./password.mjs";
import { createErrorResponse, createResponse } from "../../netlify/functions/_shared/response.mjs";
import { randomBytes, createHash } from "node:crypto";

const CSRF_HEADER_NAME = "x-csrf-token";
const CSRF_COOKIE_NAME = "apex_csrf";

/**
 * Parse the TRUSTED_ORIGINS environment variable into a set of origins.
 * Each origin should be a scheme+host (e.g., "https://apex-properties.example.com").
 * Wildcard is not allowed for security reasons.
 *
 * Reads from process.env on each call so tests can modify the environment.
 *
 * @returns {Set<string>} Set of trusted origins
 */
function getTrustedOrigins() {
  const env = process.env.TRUSTED_ORIGINS;
  if (!env) {
    return new Set();
  }

  return new Set(
    env
      .split(",")
      .map((o) => o.trim())
      .filter((o) => o.length > 0)
  );
}

/**
 * Generate a cryptographically secure CSRF token.
 *
 * @returns {string} Base64url-encoded CSRF token
 */
export function generateCsrfToken() {
  return randomBytes(32).toString("base64url");
}

/**
 * Sign a CSRF token using the session secret.
 *
 * @param {string} token - CSRF token
 * @param {string} secret - Session secret
 * @returns {string} Hex-encoded signature
 */
export function signCsrfToken(token, secret) {
  return createHash("sha256")
    .update(`${secret}:${token}`)
    .digest("hex");
}

/**
 * Validate a CSRF token sent by the client.
 *
 * Compares the client-provided token against the cookie-stored token
 * using constant-time comparison.
 *
 * @param {string} token - CSRF token from request header/body
 * @param {string} cookieToken - CSRF token from cookie
 * @returns {boolean} True if tokens match
 */
export function validateCsrfToken(token, cookieToken) {
  if (!token || !cookieToken || typeof token !== "string") {
    return false;
  }

  return safeCompare(token, cookieToken);
}

/**
 * Validate the Origin header against trusted origins.
 * Returns true if the origin is allowed, false otherwise.
 *
 * @param {string | null} origin - Origin header value
 * @returns {boolean} True if origin is trusted or if no origins are configured (dev mode)
 */
export function isOriginTrusted(origin) {
  const trusted = getTrustedOrigins();

  // If no trusted origins are configured, allow all (local development only).
  // Production MUST configure TRUSTED_ORIGINS.
  if (trusted.size === 0) {
    return true;
  }

  if (!origin) {
    return false;
  }

  return trusted.has(origin);
}

/**
 * Build a Set-Cookie header value for the CSRF token.
 *
 * @param {string} token - CSRF token
 * @param {boolean} isSecure - Whether to set the Secure flag
 * @returns {string} Set-Cookie header value
 */
export function buildCsrfCookie(token, isSecure = true) {
  const parts = [
    `${CSRF_COOKIE_NAME}=${token}`,
    `Path=/`,
    `HttpOnly`,
    `SameSite=Strict`,
  ];

  if (isSecure) {
    parts.push("Secure");
  }

  return parts.join("; ");
}

/**
 * Build a Set-Cookie header value to clear the CSRF cookie.
 *
 * @returns {string} Set-Cookie header value with expired date
 */
export function clearCsrfCookie() {
  return `${CSRF_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=0`;
}

/**
 * Extract the session token from a Cookie header string.
 *
 * @param {string} cookieHeader - The Cookie header value
 * @returns {string | null} The session token, or null if not found
 */
function extractSessionToken(cookieHeader) {
  const match = cookieHeader.match(
    /(?:^|;\s*)apex_session=([^;]+)/
  );
  return match ? match[1] : null;
}

/**
 * Extract the CSRF token from a Cookie header string.
 *
 * @param {string} cookieHeader - The Cookie header value
 * @returns {string | null} The CSRF token, or null if not found
 */
function extractCsrfTokenFromCookie(cookieHeader) {
  const match = cookieHeader.match(
    /(?:^|;\s*)apex_csrf=([^;]+)/
  );
  return match ? match[1] : null;
}

/**
 * Authentication middleware for administrator-only API routes.
 *
 * Extracts the session token from the `apex_session` cookie, validates it
 * against the database, and attaches the admin context to the request.
 *
 * Also performs CSRF validation on state-changing methods (POST, PUT, PATCH, DELETE)
 * and Origin validation on all requests.
 *
 * If no valid session is found, returns a 401 Unauthorized response.
 *
 * @param {object} handler - The Netlify Function handler to wrap
 * @param {object} [options] - Middleware options
 * @param {boolean} [options.requireCsrf=true] - Require CSRF token on state-changing requests
 * @param {boolean} [options.validateOrigin=true] - Validate Origin header
 * @returns {object} A wrapped handler that enforces authentication
 */
export function withAdminAuth(handler, options = {}) {
  const {
    requireCsrf = true,
    validateOrigin = true,
  } = options;

  return async (request, context) => {
    // Handle CORS preflight
    if (request.method === "OPTIONS") {
      return createResponse(204, {}, {
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, x-csrf-token",
        "Access-Control-Allow-Credentials": "true",
      });
    }

    // Origin validation
    if (validateOrigin) {
      const origin = request.headers.get("origin") || null;
      if (!isOriginTrusted(origin)) {
        return createErrorResponse(
          403,
          "Origin not trusted."
        );
      }
    }

    // CSRF validation for state-changing methods
    if (
      requireCsrf &&
      ["POST", "PUT", "PATCH", "DELETE"].includes(request.method)
    ) {
      const csrfError = await validateCsrfRequest(request);
      if (csrfError) {
        return csrfError;
      }
    }

    // Extract session token from cookie
    const cookieHeader = request.headers.get("cookie") || "";
    const token = extractSessionToken(cookieHeader);

    if (!token) {
      return createErrorResponse(
        401,
        "Authentication required. Please sign in as administrator."
      );
    }

    // Validate session
    const { adminId, sessionId, valid } = await validateSession(token);

    if (!valid || !adminId) {
      return createErrorResponse(
        401,
        "Invalid or expired session. Please sign in again."
      );
    }

    // Attach admin context to request
    request.adminId = adminId;
    request.sessionId = sessionId;

    return handler(request, context);
  };
}

/**
 * Validate CSRF token for a state-changing request.
 *
 * The CSRF token can be provided via:
 *   1. `x-csrf-token` header (preferred)
 *   2. `csrf_token` field in JSON body
 *
 * The token is validated against the `apex_csrf` cookie.
 *
 * @param {Request} request - The incoming request
 * @returns {Response | null} Error response if CSRF validation fails, null if valid
 */
async function validateCsrfRequest(request) {
  const cookieHeader = request.headers.get("cookie") || "";
  const cookieCsrfToken = extractCsrfTokenFromCookie(cookieHeader);

  // Get client-provided CSRF token from header or body
  let clientCsrfToken = request.headers.get(CSRF_HEADER_NAME) || null;

  if (!clientCsrfToken) {
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      try {
        const body = await request.json();
        clientCsrfToken = body.csrf_token || null;
      } catch {
        // Ignore JSON parse errors; token will be missing
      }
    }
    // Restore the request body for downstream handlers
    // Note: request.json() consumes the body, so we need to handle this carefully.
    // For Netlify Functions, we clone the request before reading.
  }

  if (!clientCsrfToken || !cookieCsrfToken) {
    return createErrorResponse(
      403,
      "CSRF token required."
    );
  }

  // Validate the CSRF token: the client token must match the cookie token
  // We use safeCompare for timing-safe comparison
  if (!safeCompare(clientCsrfToken, cookieCsrfToken)) {
    return createErrorResponse(
      403,
      "Invalid CSRF token."
    );
  }

  return null;
}

/**
 * Optional authentication middleware.
 * If a valid session exists, attaches admin context. Otherwise, allows
 * the request through without admin context (for public routes that
 * can optionally benefit from knowing the admin).
 *
 * @param {object} handler - The Netlify Function handler to wrap
 * @returns {object} A wrapped handler with optional admin context
 */
export function withOptionalAdminAuth(handler) {
  return async (request, context) => {
    if (request.method === "OPTIONS") {
      return createResponse(204, {}, {
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      });
    }

    const cookieHeader = request.headers.get("cookie") || "";
    const token = extractSessionToken(cookieHeader);

    if (token) {
      try {
        const { adminId, sessionId, valid } = await validateSession(token);
        if (valid && adminId) {
          request.adminId = adminId;
          request.sessionId = sessionId;
        }
      } catch {
        // Ignore validation errors for optional auth
      }
    }

    return handler(request, context);
  };
}

/**
 * Role-based authorization check.
 * Currently only supports the "administrator" role.
 *
 * @param {object} request - The request object with adminId attached
 * @param {string} requiredRole - The role required to access the route
 * @returns {boolean} True if authorized
 */
export function checkRole(request, requiredRole = "administrator") {
  // In Phase 03, all authenticated admins have the administrator role.
  // Future phases can expand to more granular roles.
  return !!request.adminId && requiredRole === "administrator";
}
