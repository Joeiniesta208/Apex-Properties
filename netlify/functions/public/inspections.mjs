/**
 * Public inspection request endpoint for Apex Properties.
 *
 * POST /api/public/inspections
 *
 * Allows a visitor to request a property inspection.
 * No authentication required.
 *
 * Validates that the property exists, is approved, and is published.
 * Enforces rate limiting based on client IP address.
 */

import { createResponse, createErrorResponse, parseJsonBody } from "../../_shared/response.mjs";
import { createInspectionRequest } from "../../../../src/services/inspection-service.mjs";

const handler = async (request) => {
  // Only POST allowed
  if (request.method !== "POST") {
    return createErrorResponse(405, "Method not allowed. Use POST.");
  }

  // Parse JSON body
  const body = await parseJsonBody(request);
  if (!body) {
    return createErrorResponse(400, "Invalid request body.");
  }

  // Extract client IP for rate limiting (do not trust client-supplied IP)
  // Netlify provides the client IP via x-forwarded-for or x-real-ip headers
  const forwardedFor = request.headers.get("x-forwarded-for") || "";
  const clientIp = forwardedFor.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for") ||
    "unknown";

  const userAgent = request.headers.get("user-agent") || null;

  try {
    const result = await createInspectionRequest({
      propertyId: body.propertyId,
      visitorName: body.visitorName,
      visitorEmail: body.visitorEmail,
      visitorPhone: body.visitorPhone,
      preferredDate: body.preferredDate,
      preferredTime: body.preferredTime,
      alternativeDate: body.alternativeDate,
      message: body.message,
      ip: clientIp,
      userAgent
    });

    if (!result.success) {
      return createErrorResponse(result.status || 500, result.error);
    }

    return createResponse(result.status, {
      success: true,
      message: result.message,
      data: result.data
    });
  } catch (error) {
    return createErrorResponse(500, "Unable to submit inspection request.");
  }
};

export default handler;
