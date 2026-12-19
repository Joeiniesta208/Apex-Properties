/**
 * Administrator inspection detail endpoint for Apex Properties.
 *
 * GET /api/admin/inspections/:id
 *
 * Returns the full details of a single inspection request.
 * Requires an active administrator session and trusted Origin.
 */

import { withAdminAuth } from "../../../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse } from "../../../_shared/response.mjs";
import { getInspectionById } from "../../../../../src/services/inspection-service.mjs";

const handler = async (request) => {
  // Only GET allowed
  if (request.method !== "GET") {
    return createErrorResponse(405, "Method not allowed. Use GET.");
  }

  // Extract inspection ID from URL path
  const url = new URL(request.url);
  const pathSegments = url.pathname.split("/");
  // Expected: [ "", "api", "admin", "inspections", "<id>" ]
  const inspectionId = pathSegments[pathSegments.length - 1];

  if (!inspectionId || inspectionId.length === 0) {
    return createErrorResponse(400, "Inspection ID is required.");
  }

  try {
    const result = await getInspectionById(inspectionId);

    if (!result.success) {
      return createErrorResponse(result.status || 500, result.error);
    }

    return createResponse(200, {
      success: true,
      data: {
        inspection: result.data
      }
    });
  } catch (error) {
    return createErrorResponse(500, "Unable to retrieve inspection details.");
  }
};

export default withAdminAuth(handler, {
  requireCsrf: false, // GET requests don't need CSRF
  validateOrigin: true
});
