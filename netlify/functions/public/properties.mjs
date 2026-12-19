/**
 * Public property listing endpoint for Apex Properties.
 *
 * GET /api/public/properties
 *
 * Returns only properties with approvalStatus: "approved" and
 * isPublished: true. Supports pagination, filtering, and sorting.
 *
 * Does NOT require authentication. Public endpoint.
 */

import { createResponse, createErrorResponse } from "../../_shared/response.mjs";
import { getPublishedProperties } from "../../../../src/services/property-moderation.service.mjs";

const handler = async (request) => {
  // Only GET allowed
  if (request.method !== "GET") {
    return createErrorResponse(405, "Method not allowed. Use GET.");
  }

  // Parse pagination parameters
  const url = new URL(request.url);
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
  const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get("limit") || "10", 10)));

  // Build filters from query parameters
  const filters = {};
  if (url.searchParams.get("state")) {
    filters.state = url.searchParams.get("state");
  }
  if (url.searchParams.get("purpose")) {
    filters.purpose = url.searchParams.get("purpose");
  }
  if (url.searchParams.get("propertyType")) {
    filters.propertyType = url.searchParams.get("propertyType");
  }
  if (url.searchParams.get("minPrice")) {
    filters.minPrice = parseFloat(url.searchParams.get("minPrice"));
  }
  if (url.searchParams.get("maxPrice")) {
    filters.maxPrice = parseFloat(url.searchParams.get("maxPrice"));
  }
  if (url.searchParams.get("minBedrooms")) {
    filters.minBedrooms = parseInt(url.searchParams.get("minBedrooms"), 10);
  }

  try {
    const result = await getPublishedProperties({ page, limit, filters });

    return createResponse(200, {
      success: true,
      data: {
        properties: result.properties,
        pagination: {
          total: result.total,
          page: result.page,
          totalPages: result.totalPages,
          limit
        }
      }
    });
  } catch (error) {
    return createErrorResponse(500, "Unable to retrieve properties.");
  }
};

export default handler;
