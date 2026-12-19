/**
 * Administrator enquiry detail endpoint for Apex Properties.
 *
 * GET /api/admin/enquiries/:id
 *
 * Returns the full details of a single customer enquiry.
 * Requires an active administrator session and trusted Origin.
 */

import { withAdminAuth } from "../../../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse } from "../../../_shared/response.mjs";
import { getEnquiryById } from "../../../../../src/services/enquiry-service.mjs";

const handler = async (request) => {
  // Only GET allowed
  if (request.method !== "GET") {
    return createErrorResponse(405, "Method not allowed. Use GET.");
  }

  // Extract enquiry ID from URL path
  const url = new URL(request.url);
  const pathSegments = url.pathname.split("/");
  // Expected: [ "", "api", "admin", "enquiries", "<id>" ]
  const enquiryId = pathSegments[pathSegments.length - 1];

  if (!enquiryId || enquiryId.length === 0) {
    return createErrorResponse(400, "Enquiry ID is required.");
  }

  try {
    const result = await getEnquiryById(enquiryId);

    if (!result.success) {
      return createErrorResponse(result.status || 500, result.error);
    }

    return createResponse(200, {
      success: true,
      data: {
        enquiry: result.data
      }
    });
  } catch (error) {
    return createErrorResponse(500, "Unable to retrieve enquiry details.");
  }
};

export default withAdminAuth(handler, {
  requireCsrf: false, // GET requests don't need CSRF
  validateOrigin: true
});
