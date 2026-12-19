/**
 * Public property detail endpoint for Apex Properties.
 *
 * GET /api/public/properties/:id
 *
 * Returns a single property only if it is approved and published.
 * Does NOT require authentication.
 */

import { createResponse, createErrorResponse } from "../../_shared/response.mjs";
import { getPublishedPropertyById } from "../../../../src/services/property-moderation.service.mjs";

const handler = async (request) => {
  // Only GET allowed
  if (request.method !== "GET") {
    return createErrorResponse(405, "Method not allowed. Use GET.");
  }

  // Extract property ID from URL path
  const url = new URL(request.url);
  const pathSegments = url.pathname.split("/");
  const propertyId = pathSegments[pathSegments.length - 1];

  if (!propertyId || propertyId.length === 0) {
    return createErrorResponse(400, "Property ID is required.");
  }

  try {
    const result = await getPublishedPropertyById(propertyId);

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

export default handler;
