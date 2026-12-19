/**
 * Property submission endpoint for Apex Properties.
 *
 * POST /api/submissions/create
 * Content-Type: application/json
 *
 * Accepts public property submissions with:
 * - Idempotency-Key header (required)
 * - x-submission-csrf header (CSRF protection)
 * - Validated JSON body
 *
 * Does NOT require administrator authentication.
 * All submissions are stored with approvalStatus: "pending" and
 * isPublished: false. They are not publicly visible until approved
 * and published by an administrator in a later phase.
 */

import { createResponse, createErrorResponse, parseJsonBody } from "../_shared/response.mjs";
import { processSubmission } from "../../../src/services/submission-service.mjs";
import { validateSubmission } from "../../../src/validators/property-submission.mjs";
import { safeCompare } from "../../../src/security/password.mjs";

// Maximum request body size (1 MB)
const MAX_BODY_SIZE = 1024 * 1024;

/**
 * Extract client IP from request headers.
 * Netlify provides the client IP via x-nf-client-ip header.
 * Falls back to x-forwarded-for, then "unknown".
 *
 * @param {Request} request - Fetch Request object
 * @returns {string} Client IP address
 */
function getClientIp(request) {
  const nfIp = request.headers.get("x-nf-client-ip");
  if (nfIp) {
    return nfIp.split(",")[0].trim();
  }

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }

  return "unknown";
}

/**
 * Validate CSRF token for public submission.
 * Compares the header token against the cookie-stored token using
 * constant-time comparison.
 *
 * @param {Request} request - Fetch Request object
 * @returns {Response | null} Error response if validation fails, null if valid
 */
function validateSubmissionCsrf(request) {
  const csrfHeader = request.headers.get("x-submission-csrf") || "";
  const cookieHeader = request.headers.get("cookie") || "";

  const csrfCookieMatch = cookieHeader.match(
    /(?:^|;\s*)apex_submission_csrf=([^;]+)/
  );
  const cookieCsrfToken = csrfCookieMatch ? csrfCookieMatch[1] : null;

  if (!csrfHeader || !cookieCsrfToken) {
    return createErrorResponse(403, "CSRF token required.");
  }

  if (!safeCompare(csrfHeader, cookieCsrfToken)) {
    return createErrorResponse(403, "Invalid CSRF token.");
  }

  return null;
}

export default async function handler(request) {
  // Only POST allowed
  if (request.method !== "POST") {
    return createErrorResponse(405, "Method not allowed. Use POST.");
  }

  // Handle CORS preflight
  if (request.method === "OPTIONS") {
    return createResponse(204, {}, {
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Idempotency-Key, x-submission-csrf",
      "Access-Control-Allow-Credentials": "true"
    });
  }

  // Extract client IP
  const clientIp = getClientIp(request);
  const userAgent = request.headers.get("user-agent") || "unknown";

  // Validate content type
  const contentType = request.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    return createErrorResponse(415, "Unsupported content type. Use application/json.");
  }

  // Validate CSRF token
  const csrfError = validateSubmissionCsrf(request);
  if (csrfError) {
    return csrfError;
  }

  // Validate idempotency key header
  const idempotencyKey = request.headers.get("idempotency-key") || "";
  if (!idempotencyKey || idempotencyKey.length < 8) {
    return createErrorResponse(400, "Idempotency-Key header is required.");
  }

  // Parse JSON body safely
  const body = await parseJsonBody(request);
  if (!body) {
    return createErrorResponse(400, "Invalid request body.");
  }

  // Validate the submission data
  const validation = validateSubmission(body);
  if (!validation.valid) {
    return createResponse(422, {
      success: false,
      message: "Please correct the highlighted fields.",
      errors: validation.errors
    });
  }

  // Process the submission (idempotency, rate limiting, duplicate detection, DB insert)
  try {
    const result = await processSubmission({
      data: validation.data,
      idempotencyKey,
      ip: clientIp,
      userAgent
    });

    if (!result.success) {
      // Rate limit exceeded
      if (result.status === 429) {
        return createResponse(429, {
          success: false,
          message: result.error,
          retryAfter: result.retryAfter
        }, {
          "Retry-After": String(result.retryAfter || 60)
        });
      }

      // Conflict (idempotency conflict or duplicate)
      if (result.status === 409) {
        return createResponse(409, {
          success: false,
          message: result.error,
          duplicate: result.duplicate || false
        });
      }

      // Generic error
      return createResponse(result.status || 500, {
        success: false,
        message: result.error || "Submission failed."
      });
    }

    // Success - return submission reference
    return createResponse(201, {
      success: true,
      message: result.message || "Your property has been submitted successfully.",
      data: {
        submissionReference: result.data.submissionReference,
        status: result.data.status
      }
    });
  } catch (error) {
    // Database or unexpected error - do not expose internals
    return createErrorResponse(500, "Submission failed. Please try again later.");
  }
}
