/**
 * Administrator inspection reschedule endpoint for Apex Properties.
 *
 * POST /api/admin/inspections/:id/reschedule
 *
 * Reschedules a confirmed or rescheduled inspection request.
 * Requires an active administrator session, valid CSRF token, and trusted Origin.
 */

import { withAdminAuth } from "../../../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse, parseJsonBody } from "../../../_shared/response.mjs";
import { rescheduleInspection } from "../../../../../src/services/inspection-service.mjs";

const handler = async (request) => {
  // Only POST allowed
  if (request.method !== "POST") {
    return createErrorResponse(405, "Method not allowed. Use POST.");
  }

  // Extract inspection ID from URL path
  const url = new URL(request.url);
  const pathSegments = url.pathname.split("/");
  // Expected: [ "", "api", "admin", "inspections", "<id>", "reschedule" ]
  const inspectionId = pathSegments[pathSegments.length - 2];

  if (!inspectionId || inspectionId.length === 0) {
    return createErrorResponse(400, "Inspection ID is required.");
  }

  // Parse JSON body
  const body = await parseJsonBody(request);
  if (!body) {
    return createErrorResponse(400, "Invalid request body.");
  }

  try {
    const result = await rescheduleInspection(inspectionId, request.adminId, {
      newDate: body.newDate,
      newTime: body.newTime,
      notes: body.notes
    });

    if (!result.success) {
      return createErrorResponse(result.status || 500, result.error);
    }

    return createResponse(200, {
      success: true,
      message: result.message,
      data: result.data
    });
  } catch (error) {
    return createErrorResponse(500, "Unable to reschedule inspection.");
  }
};

export default withAdminAuth(handler, {
  requireCsrf: true,
  validateOrigin: true
});
