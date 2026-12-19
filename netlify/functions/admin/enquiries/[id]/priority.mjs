/**
 * Administrator enquiry priority update endpoint for Apex Properties.
 *
 * POST /api/admin/enquiries/:id/priority
 *
 * Updates the priority of a customer enquiry.
 * Requires an active administrator session, valid CSRF token, and trusted Origin.
 */

import { withAdminAuth } from "../../../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse, parseJsonBody } from "../../../_shared/response.mjs";
import { updateEnquiryPriority } from "../../../../../src/services/enquiry-service.mjs";

const handler = async (request) => {
  // Only POST allowed
  if (request.method !== "POST") {
    return createErrorResponse(405, "Method not allowed. Use POST.");
  }

  // Extract enquiry ID from URL path
  const url = new URL(request.url);
  const pathSegments = url.pathname.split("/");
  // Expected: [ "", "api", "admin", "enquiries", "<id>", "priority" ]
  const enquiryId = pathSegments[pathSegments.length - 2];

  if (!enquiryId || enquiryId.length === 0) {
    return createErrorResponse(400, "Enquiry ID is required.");
  }

  // Parse JSON body
  const body = await parseJsonBody(request);
  if (!body) {
    return createErrorResponse(400, "Invalid request body.");
  }

  try {
    const result = await updateEnquiryPriority(enquiryId, request.adminId, {
      newPriority: body.newPriority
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
    return createErrorResponse(500, "Unable to update enquiry priority.");
  }
};

export default withAdminAuth(handler, {
  requireCsrf: true,
  validateOrigin: true
});
