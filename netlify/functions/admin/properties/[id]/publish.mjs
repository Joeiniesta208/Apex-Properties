/**
 * Administrator property approval endpoint for Apex Properties.
 *
 * POST /api/admin/properties/:id/publish
 *
 * Publishes an approved property submission. Requires an active
 * administrator session, valid CSRF token, and trusted Origin.
 *
 * Publishing does NOT change approvalStatus - it only sets
 * isPublished to true. An already-published property cannot be
 * published again (returns 409).
 */

import { withAdminAuth } from "../../../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse, parseJsonBody } from "../../../_shared/response.mjs";
import { publishProperty } from "../../../../../src/services/property-moderation.service.mjs";

const handler = async (request) => {
  // Only POST allowed
  if (request.method !== "POST") {
    return createErrorResponse(405, "Method not allowed. Use POST.");
  }

  // Extract property ID from URL path
  const url = new URL(request.url);
  const pathSegments = url.pathname.split("/");
  const propertyId = pathSegments[pathSegments.length - 2];

  if (!propertyId || propertyId.length === 0) {
    return createErrorResponse(400, "Property ID is required.");
  }

  try {
    const result = await publishProperty(propertyId, request.adminId);

    if (!result.success) {
      return createErrorResponse(result.status || 500, result.error);
    }

    return createResponse(200, {
      success: true,
      message: result.message,
      data: result.data
    });
  } catch (error) {
    return createErrorResponse(500, "Property publication failed.");
  }
};

export default withAdminAuth(handler, {
  requireCsrf: true,
  validateOrigin: true
});
