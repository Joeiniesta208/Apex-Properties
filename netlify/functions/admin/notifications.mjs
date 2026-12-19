/**
 * Notification status endpoint for Apex Properties.
 *
 * GET /api/admin/notifications
 *
 * Returns notification delivery status for administrative diagnostics.
 * Requires an active administrator session and trusted Origin.
 *
 * Supports filtering by notification ID, status, and event type,
 * with pagination.
 */

import { withAdminAuth } from "../../../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse } from "../../../_shared/response.mjs";
import { getNotificationStatus } from "../../../../../src/services/notification-outbox.mjs";

const handler = async (request) => {
  // Only GET allowed
  if (request.method !== "GET") {
    return createErrorResponse(405, "Method not allowed. Use GET.");
  }

  // Parse query parameters
  const url = new URL(request.url);
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
  const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get("limit") || "20", 10)));

  const params = {};
  if (url.searchParams.get("notificationId")) {
    params.notificationId = url.searchParams.get("notificationId");
  }
  if (url.searchParams.get("status")) {
    params.status = url.searchParams.get("status");
  }
  if (url.searchParams.get("eventType")) {
    params.eventType = url.searchParams.get("eventType");
  }

  params.page = page;
  params.limit = limit;

  try {
    const result = await getNotificationStatus(params);

    return createResponse(200, {
      success: true,
      data: {
        notifications: result.notifications,
        pagination: {
          total: result.total,
          page: result.page,
          totalPages: result.totalPages,
          limit
        }
      }
    });
  } catch (error) {
    return createErrorResponse(500, "Unable to retrieve notification status.");
  }
};

export default withAdminAuth(handler, {
  requireCsrf: false, // GET requests don't need CSRF
  validateOrigin: true
});
