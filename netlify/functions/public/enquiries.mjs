/**
 * Public enquiry submission endpoint for Apex Properties.
 *
 * POST /api/public/enquiries
 *
 * Allows a visitor to submit a customer enquiry.
 * No authentication required.
 *
 * Validates all required fields, verifies associated property (if any),
 * and enforces rate limiting based on client IP address.
 */

import { createResponse, createErrorResponse, parseJsonBody } from "../../_shared/response.mjs";
import { createEnquiry } from "../../../../src/services/enquiry-service.mjs";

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
  const forwardedFor = request.headers.get("x-forwarded-for") || "";
  const clientIp = forwardedFor.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";

  const userAgent = request.headers.get("user-agent") || null;

  try {
    const result = await createEnquiry({
      fullName: body.fullName,
      email: body.email,
      phone: body.phone,
      category: body.category,
      message: body.message,
      propertyId: body.propertyId,
      source: body.source,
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
    return createErrorResponse(500, "Unable to submit enquiry.");
  }
};

export default handler;
