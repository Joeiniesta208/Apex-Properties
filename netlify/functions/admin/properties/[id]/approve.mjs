/**
 * Administrator property approval endpoint for Apex Properties.
 *
 * POST /api/admin/properties/:id/approve
 *
 * Approves a pending property submission. Requires an active
 * administrator session, valid CSRF token, and trusted Origin.
 *
 * Approval does NOT publish the property. The property's
 * approvalStatus becomes "approved" but isPublished remains false.
 * A separate publication workflow will be implemented later.
 */

import { withAdminAuth } from "../../../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse, parseJsonBody } from "../../../_shared/response.mjs";
import { rejectProperty, approveProperty } from "../../../../../src/services/property-moderation.service.mjs";

const handler = async (request) => {
  // Only POST allowed
  if (request.method !== "POST") {
    return createErrorResponse(405, "Method not allowed. Use POST.");
  }

  // Extract property ID from URL path
  // Netlify Functions bracketed route: /api/admin/properties/[id]/approve
  const url = new URL(request.url);
  const pathSegments = url.pathname.split("/");
  // Expected: [ "", "api", "admin", "properties", "<id>", "approve" ]
  const propertyId = pathSegments[pathSegments.length - 2];

  if (!propertyId || propertyId.length === 0) {
    return createErrorResponse(400, "Property ID is required.");
  }

  // Parse optional JSON body for administrative note
  const body = await parseJsonBody(request);
  const note = body && body.note ? body.note : undefined;

  try {
    const result = await approveProperty(propertyId, request.adminId, { note });

    if (!result.success) {
      return createErrorResponse(result.status || 500, result.error);
    }

    return createResponse(200, {
      success: true,
      message: result.message,
      data: result.data
    });
  } catch (error) {
    return createErrorResponse(500, "Property approval failed.");
  }
};

export default withAdminAuth(handler, {
  requireCsrf: true,
  validateOrigin: true
});
