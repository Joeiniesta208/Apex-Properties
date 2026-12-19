/**
 * Admin pending properties endpoint for Apex Properties.
 *
 * GET /api/admin/properties/pending
 *
 * Returns pending property submissions for administrator review.
 * Requires administrator authentication (session cookie).
 *
 * Supports pagination and sorts newest submissions first.
 * Does NOT expose sensitive submitter metadata beyond what's needed
 * for review.
 */

import { withAdminAuth } from "../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse } from "../_shared/response.mjs";
import { getPendingProperties } from "../../../src/services/submission-service.mjs";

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

  try {
    const result = await getPendingProperties({ page, limit });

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
    return createErrorResponse(500, "Unable to retrieve pending properties.");
  }
};

export default withAdminAuth(handler, {
  requireCsrf: false, // GET requests don't need CSRF
  validateOrigin: true
});
