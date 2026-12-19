/**
 * Notification retry endpoint for Apex Properties admin dashboard.
 *
 * POST /api/admin/notifications/:id/retry
 *
 * Retries a failed or permanently failed notification by resetting its
 * status to queued for delivery. Requires an active administrator
 * session, valid CSRF token, and trusted Origin.
 *
 * Only notifications in "failed" or "permanently_failed" status can be
 * retried. Delivered notifications cannot be retried.
 */

import { withAdminAuth } from "../../../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse, parseJsonBody } from "../../../_shared/response.mjs";
import { retryNotification } from "../../../../../src/services/notification-outbox.mjs";

const handler = async (request) => {
  // Only POST allowed
  if (request.method !== "POST") {
    return createErrorResponse(405, "Method not allowed. Use POST.");
  }

  // Extract notification ID from URL path
  const url = new URL(request.url);
  const pathSegments = url.pathname.split("/");
  // Expected: [ "", "api", "admin", "notifications", "<id>", "retry" ]
  const notificationId = pathSegments[pathSegments.length - 2];

  if (!notificationId || notificationId.length === 0) {
    return createErrorResponse(400, "Notification ID is required.");
  }

  // Parse JSON body (may be empty)
  try {
    await parseJsonBody(request);
  } catch {
    // Ignore parse errors; body is optional
  }

  try {
    const result = await retryNotification(notificationId, request.adminId);

    if (!result.success) {
      return createErrorResponse(result.status || 500, result.error);
    }

    return createResponse(200, {
      success: true,
      message: result.message,
      data: result.data
    });
  } catch (error) {
    return createErrorResponse(500, "Unable to retry notification.");
  }
};

export default withAdminAuth(handler, {
  requireCsrf: true,
  validateOrigin: true
});
