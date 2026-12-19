/**
 * Administrator enquiry list endpoint for Apex Properties.
 *
 * GET /api/admin/enquiries
 *
 * Returns paginated customer enquiries for administrator review.
 * Requires an active administrator session and trusted Origin.
 *
 * Supports filtering by status, category, priority, assigned admin,
 * and search by reference/customer/email/phone/property.
 */

import { withAdminAuth } from "../../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse } from "../../../_shared/response.mjs";
import { getEnquiries } from "../../../../src/services/enquiry-service.mjs";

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
  if (url.searchParams.get("category")) {
    filters.category = url.searchParams.get("category");
  }
  if (url.searchParams.get("priority")) {
    filters.priority = url.searchParams.get("priority");
  }
  if (url.searchParams.get("assignedAdminId")) {
    filters.assignedAdminId = url.searchParams.get("assignedAdminId");
  }
  if (url.searchParams.get("search")) {
    filters.search = url.searchParams.get("search");
  }

  // Parse sort parameters
  const sort = url.searchParams.get("sort") || "createdAt";
  const sortDir = url.searchParams.get("sortDir") || "desc";

  try {
    const result = await getEnquiries({
      page,
      limit,
      filters,
      sort,
      sortDir
    });

    return createResponse(200, {
      success: true,
      data: {
        enquiries: result.enquiries,
        pagination: {
          total: result.total,
          page: result.page,
          totalPages: result.totalPages,
          limit
        }
      }
    });
  } catch (error) {
    return createErrorResponse(500, "Unable to retrieve enquiries.");
  }
};

export default withAdminAuth(handler, {
  requireCsrf: false, // GET requests don't need CSRF
  validateOrigin: true
});
