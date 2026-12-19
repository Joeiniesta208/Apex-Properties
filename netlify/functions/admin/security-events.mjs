/**
 * Security events admin endpoint for Apex Properties.
 *
 * GET /api/admin/security-events
 *
 * Returns security event records for administrative monitoring.
 * Requires an active administrator session and trusted Origin.
 *
 * Supports filtering by event type and date range,
 * with server-side pagination.
 *
 * Does NOT expose passwords, authentication tokens, complete request
 * bodies, or unnecessary personal information. IP addresses are
 * already hashed before storage.
 */

import { withAdminAuth } from "../../../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse } from "../../../_shared/response.mjs";
import { getDb } from "../../../../../src/database/connection.mjs";

const SECURITY_EVENTS_COLLECTION = "security_events";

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
  if (url.searchParams.get("eventType")) {
    params.eventType = url.searchParams.get("eventType");
  }
  if (url.searchParams.get("startDate")) {
    params.startDate = url.searchParams.get("startDate");
  }
  if (url.searchParams.get("endDate")) {
    params.endDate = url.searchParams.get("endDate");
  }

  params.page = page;
  params.limit = limit;

  try {
    const db = await getDb();
    const skip = (page - 1) * limit;

    const query = {};

    // Filter by event type
    if (params.eventType) {
      query.eventType = params.eventType;
    }

    // Filter by date range
    if (params.startDate || params.endDate) {
      query.createdAt = {};
      if (params.startDate) {
        query.createdAt.$gte = new Date(params.startDate);
      }
      if (params.endDate) {
        query.createdAt.$lte = new Date(params.endDate);
      }
    }

    const [events, total] = await Promise.all([
      db.collection(SECURITY_EVENTS_COLLECTION)
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .project({
          _id: 0,
          eventType: 1,
          action: 1,
          ip: 1, // Already hashed in storage
          createdAt: 1,
          details: 1
        })
        .toArray(),
      db.collection(SECURITY_EVENTS_COLLECTION).countDocuments(query)
    ]);

    // Sanitize details to remove any potentially sensitive information
    const sanitizedEvents = events.map(event => {
      const sanitized = {
        eventType: event.eventType,
        action: event.action,
        ip: event.ip, // Already a hash
        createdAt: event.createdAt
      };
      // Only include non-sensitive detail fields
      if (event.details) {
        const safeDetails = {};
        const safeKeys = ["count", "limit", "propertyId", "inspectionReference", "enquiryReference", "notificationReference", "previousStatus", "newStatus", "previousPriority", "newPriority", "assignedAdminId", "assignedAdminEmail", "reason", "action"];
        for (const key of safeKeys) {
          if (event.details[key] !== undefined) {
            safeDetails[key] = event.details[key];
          }
        }
        if (Object.keys(safeDetails).length > 0) {
          sanitized.details = safeDetails;
        }
      }
      return sanitized;
    });

    const totalPages = Math.ceil(total / limit);

    return createResponse(200, {
      success: true,
      data: {
        events: sanitizedEvents,
        pagination: {
          total,
          page,
          totalPages,
          limit
        }
      }
    });
  } catch (error) {
    return createErrorResponse(500, "Unable to retrieve security events.");
  }
};

export default withAdminAuth(handler, {
  requireCsrf: false, // GET requests don't need CSRF
  validateOrigin: true
});
