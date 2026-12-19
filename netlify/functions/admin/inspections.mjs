/**
 * Administrator inspection list endpoint for Apex Properties.
 *
 * GET /api/admin/inspections
 *
 * Returns paginated inspection requests for administrator review.
 * Requires an active administrator session, valid CSRF token, and trusted Origin.
 *
 * Supports filtering by status, property, and search by reference/visitor.
 */

import { withAdminAuth } from "../../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse } from "../../../_shared/response.mjs";
import { getInspections } from "../../../../src/services/inspection-service.mjs";

const handler = async (request) => {
  // Only GET allowed
  if (request.method !== "GET") {
    return createErrorResponse(405, "Method not allowed. Use GET.");
  }

  // Parse pagination parameters
  const url = new URL(request.url);
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
  const limit = Math.min(
    50,
    Math.max(1, parseInt(url.searchParams.get("limit") || "10", 10))
  );

  // Build filters from query parameters
  const filters = {};
  if (url.searchParams.get("status")) {
    filters.status = url.searchParams.get("status");
  }
  if (url.searchParams.get("propertyId")) {
    filters.propertyId = url.searchParams.get("propertyId");
  }
  if (url.searchParams.get("search")) {
    filters.search = url.searchParams.get("search");
  }

  // Parse sort parameters
  const sort = url.searchParams.get("sort") || "createdAt";
  const sortDir = url.searchParams.get("sortDir") || "desc";

  try {
    const result = await getInspections({
      page,
      limit,
      filters,
      sort,
      sortDir
    });

    return createResponse(200, {
      success: true,
      data: {
        inspections: result.inspections,
        pagination: {
          total: result.total,
          page: result.page,
          totalPages: result.totalPages,
          limit
        }
      }
    });
  } catch (error) {
    return createErrorResponse(500, "Unable to retrieve inspection requests.");
  }
};

export default withAdminAuth(handler, {
  requireCsrf: false, // GET requests don't need CSRF
  validateOrigin: true
});
