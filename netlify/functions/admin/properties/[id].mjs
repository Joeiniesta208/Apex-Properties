/**
 * Administrator property details endpoint for Apex Properties.
 *
 * GET /api/admin/properties/:id
 *
 * Returns the full details of a single property submission for
 * administrator review. Requires an active administrator session.
 *
 * Does NOT expose internal security fields (_fingerprint, etc.).
 */

import { withAdminAuth } from "../../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse } from "../../../_shared/response.mjs";
import { getPropertyById } from "../../../../src/services/property-moderation.service.mjs";

const handler = async (request) => {
  // Only GET allowed
  if (request.method !== "GET") {
    return createErrorResponse(405, "Method not allowed. Use GET.");
  }

  // Extract property ID from URL path
  // Netlify Functions bracketed route: /api/admin/properties/[id]
  const url = new URL(request.url);
  const pathSegments = url.pathname.split("/");
  // Expected: [ "", "api", "admin", "properties", "<id>" ]
  const propertyId = pathSegments[pathSegments.length - 1];

  if (!propertyId || propertyId.length === 0) {
    return createErrorResponse(400, "Property ID is required.");
  }

  try {
    const result = await getPropertyById(propertyId);

    if (!result.success) {
      return createErrorResponse(result.status || 500, result.error);
    }

    return createResponse(200, {
      success: true,
      data: {
        property: result.property
      }
    });
  } catch (error) {
    return createErrorResponse(500, "Unable to retrieve property details.");
  }
};

export default withAdminAuth(handler, {
  requireCsrf: false, // GET requests don't need CSRF
  validateOrigin: true
});
