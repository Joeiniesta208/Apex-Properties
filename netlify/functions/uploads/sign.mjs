/**
 * Cloudinary upload signature endpoint for Apex Properties.
 *
 * POST /api/uploads/sign
 *
 * Generates signed upload parameters for direct browser-to-Cloudinary uploads.
 * Does NOT require administrator authentication - public submission endpoint,
 * but requires CSRF protection and Origin validation.
 *
 * Security:
 * - Validates Origin header against TRUSTED_ORIGINS
 * - Requires CSRF token (x-upload-csrf header)
 * - Applies IP-based rate limiting
 * - Validates requested file type and size
 * - Generates unique, unpredictable public ID server-side
 * - Restricts uploads to Apex Properties Cloudinary folder
 * - Restricts allowed upload formats
 * - Never exposes Cloudinary API secret
 * - Never accepts client-generated signatures
 * - Never trusts client-supplied Cloudinary folder
 */

import { createResponse, createErrorResponse, parseJsonBody } from "../_shared/response.mjs";
import {
  configureCloudinary,
  generatePublicId,
  generateSignedUploadParams,
  trackUploadRecord,
  MAX_IMAGE_SIZE_BYTES,
  ALLOWED_IMAGE_FORMATS,
  CLOUDINARY_FOLDER
} from "../../../src/services/cloudinary-service.mjs";
import { getDb } from "../../../src/database/connection.mjs";
import { checkRateLimit, hashIp, logSecurityEvent } from "../../../src/services/submission-service.mjs";
import { safeCompare } from "../../../src/security/password.mjs";

// Upload rate limiting
const UPLOAD_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const UPLOAD_RATE_LIMIT_MAX = 20; // 20 upload sign requests per hour per IP

// Allowed file extensions for upload signing
const ALLOWED_UPLOAD_EXTENSIONS = ["jpg", "jpeg", "png", "webp"];

// Maximum file size for upload signing (8 MB)
const MAX_UPLOAD_SIZE_BYTES = 8 * 1024 * 1024;

const handler = async (request) => {
  // Only POST allowed
  if (request.method !== "POST") {
    return createErrorResponse(405, "Method not allowed. Use POST.");
  }

  // Handle CORS preflight
  if (request.method === "OPTIONS") {
    return createResponse(204, {}, {
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, x-upload-csrf",
      "Access-Control-Allow-Credentials": "true"
    });
  }

  // Extract client IP
  const clientIp = getClientIp(request);
  const userAgent = request.headers.get("user-agent") || "unknown";

  // Get database connection early so security events can be logged
  const db = await getDb();

  // Validate Origin
  const origin = request.headers.get("origin") || null;
  const trustedOrigins = process.env.TRUSTED_ORIGINS
    ? new Set(process.env.TRUSTED_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean))
    : new Set();

  if (trustedOrigins.size > 0 && origin && !trustedOrigins.has(origin)) {
    await logSecurityEvent(db, {
      eventType: "untrusted_origin",
      ip: hashIp(clientIp),
      userAgent,
      action: "upload_sign",
      details: { origin }
    });
    return createErrorResponse(403, "Origin not trusted.");
  }

  // Validate CSRF token
  const csrfHeader = request.headers.get("x-upload-csrf") || "";
  const cookieHeader = request.headers.get("cookie") || "";
  const csrfCookieMatch = cookieHeader.match(
    /(?:^|;\s*)apex_csrf=([^;]+)/
  );
  const cookieCsrfToken = csrfCookieMatch ? csrfCookieMatch[1] : null;

  if (!csrfHeader || !cookieCsrfToken) {
    return createErrorResponse(403, "CSRF token required.");
  }

  if (!safeCompare(csrfHeader, cookieCsrfToken)) {
    return createErrorResponse(403, "Invalid CSRF token.");
  }

  // Rate limiting
  const rateLimitResult = await checkRateLimit(db, hashIp(clientIp), "upload_sign");
  if (!rateLimitResult.allowed) {
    await logSecurityEvent(db, {
      eventType: "upload_rate_limit_exceeded",
      ip: hashIp(clientIp),
      userAgent,
      action: "upload_sign",
      details: { count: rateLimitResult.count, limit: UPLOAD_RATE_LIMIT_MAX }
    });
    return createResponse(429, {
      success: false,
      error: "Too many upload signing requests. Please try again later.",
      retryAfter: Math.ceil((rateLimitResult.resetAt.getTime() - Date.now()) / 1000)
    }, {
      "Retry-After": String(Math.ceil((rateLimitResult.resetAt.getTime() - Date.now()) / 1000))
    });
  }

  // Parse JSON body
  const body = await parseJsonBody(request);
  if (!body) {
    return createErrorResponse(400, "Invalid request body.");
  }

  const { publicId, fileName, fileSize, fileType } = body;

  // Validate public ID - must be server-generated
  if (!publicId || typeof publicId !== "string") {
    return createErrorResponse(400, "Public ID is required.");
  }

  // Verify public ID belongs to Apex Properties folder
  if (!publicId.startsWith(`${CLOUDINARY_FOLDER}/`)) {
    await logSecurityEvent(db, {
      eventType: "unauthorized_public_id",
      ip: hashIp(clientIp),
      userAgent,
      action: "upload_sign",
      details: { publicId }
    });
    return createErrorResponse(400, "Invalid public ID. Must belong to Apex Properties folder.");
  }

  // Validate public ID format
  const publicIdParts = publicId.split("/");
  if (publicIdParts.length !== 2 || !/^[0-9a-f]{16}$/.test(publicIdParts[1])) {
    return createErrorResponse(400, "Invalid public ID format.");
  }

  // Validate file name extension
  if (!fileName || typeof fileName !== "string") {
    return createErrorResponse(400, "File name is required.");
  }
  const fileExt = fileName.split(".").pop().toLowerCase();
  if (!ALLOWED_UPLOAD_EXTENSIONS.includes(fileExt)) {
    return createErrorResponse(400, `File type "${fileExt}" is not allowed. Allowed: ${ALLOWED_UPLOAD_EXTENSIONS.join(", ")}.`);
  }

  // Validate file size
  if (!fileSize || typeof fileSize !== "number" || fileSize <= 0) {
    return createErrorResponse(400, "Valid file size is required.");
  }
  if (fileSize > MAX_UPLOAD_SIZE_BYTES) {
    return createErrorResponse(400, `File size exceeds maximum (8 MB).`);
  }

  // Validate file type from extension
  const format = fileExt.toLowerCase();
  if (!ALLOWED_IMAGE_FORMATS.includes(format)) {
    return createErrorResponse(400, `Format "${format}" is not allowed. Allowed: ${ALLOWED_IMAGE_FORMATS.join(", ")}.`);
  }

  try {
    // Configure Cloudinary
    configureCloudinary();

    // Generate signed upload parameters
    const uploadParams = generateSignedUploadParams(publicId, {
      resource_type: "image"
    });

    // Track upload record
    await trackUploadRecord({
      publicId,
      secureUrl: "", // Will be filled when upload completes
      resourceType: "image",
      format,
      bytes: fileSize
    });

    return createResponse(200, {
      success: true,
      data: {
        ...uploadParams,
        publicId,
        format,
        fileSize,
        expiresIn: 3600 // Signature expires in 1 hour
      },
      message: "Upload signature generated successfully."
    });
  } catch (error) {
    await logSecurityEvent(db, {
      eventType: "upload_sign_error",
      ip: hashIp(clientIp),
      userAgent,
      action: "upload_sign",
      details: { error: error.message }
    });
    return createErrorResponse(500, "Upload signature generation failed.");
  }
};

export default handler;

/**
 * Extract client IP from request headers.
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
