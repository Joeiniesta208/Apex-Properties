/**
 * Administrator property rejection endpoint for Apex Properties.
 *
 * POST /api/admin/properties/:id/reject
 *
 * Rejects a pending property submission with a required reason.
 * Requires an active administrator session, valid CSRF token,
 * and trusted Origin.
 *
 * Rejection does NOT publish the property. The property's
 * approvalStatus becomes "rejected" and isPublished remains false.
 */

import { withAdminAuth } from "../../../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse, parseJsonBody } from "../../../_shared/response.mjs";
import { rejectProperty } from "../../../../../src/services/property-moderation.service.mjs";

const handler = async (request) => {
  // Only POST allowed
  if (request.method !== "POST") {
    return createErrorResponse(405, "Method not allowed. Use POST.");
  }

  // Extract property ID from URL path
  // Netlify Functions bracketed route: /api/admin/properties/[id]/reject
  const url = new URL(request.url);
  const pathSegments = url.pathname.split("/");
  // Expected: [ "", "api", "admin", "properties", "<id>", "reject" ]
  const propertyId = pathSegments[pathSegments.length - 2];

  if (!propertyId || propertyId.length === 0) {
    return createErrorResponse(400, "Property ID is required.");
  }

  // Parse JSON body for rejection reason and optional note
  const body = await parseJsonBody(request);
  if (!body) {
    return createErrorResponse(400, "Invalid request body.");
  }

  const { rejectionReason, note } = body;

  try {
    const result = await rejectProperty(propertyId, request.adminId, {
      rejectionReason,
      note
    });

    if (!result.success) {
      return createErrorResponse(result.status || 500, result.error);
    }

    return createResponse(200, {
      success: true,
      message: result.message,
      data: result.data
    });
  } catch (error) {
    return createErrorResponse(500, "Property rejection failed.");
  }
};

export default withAdminAuth(handler, {
  requireCsrf: true,
  validateOrigin: true
});
