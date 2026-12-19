/**
 * System health monitoring endpoint for Apex Properties.
 *
 * GET /api/admin/system-health
 *
 * Returns operational health status for administrative monitoring.
 * Requires an active administrator session and trusted Origin.
 *
 * Does NOT expose credentials, connection strings, or internal
 * infrastructure details. All values are service availability
 * indicators only.
 */

import { withAdminAuth } from "../../../../../src/security/middleware.mjs";
import { createResponse, createErrorResponse } from "../../../_shared/response.mjs";
import { getDb, isDbConnected } from "../../../../../src/database/connection.mjs";

const PROPERTIES_COLLECTION = "properties";
const NOTIFICATION_OUTBOX_COLLECTION = "notification_outbox";
const SECURITY_EVENTS_COLLECTION = "security_events";

const handler = async (request) => {
  // Only GET allowed
  if (request.method !== "GET") {
    return createErrorResponse(405, "Method not allowed. Use GET.");
  }

  const results = {
    api: "operational",
    database: "unknown",
    notifications: {
      total: 0,
      pending: 0,
      failed: 0,
      oldestPendingAge: null
    },
    security: {
      recentEvents: 0
    },
    timestamp: new Date().toISOString()
  };

  // Check database connectivity
  try {
    const dbConnected = isDbConnected();
    if (!dbConnected) {
      await getDb();
    }
    results.database = isDbConnected() ? "operational" : "unavailable";
  } catch {
    results.database = "unavailable";
  }

  if (results.database === "operational") {
    const db = await getDb();

    // Notification outbox statistics
    try {
      const [totalCount, pendingCount, failedCount, oldestPending] = await Promise.all([
        db.collection(NOTIFICATION_OUTBOX_COLLECTION).countDocuments({}),
        db.collection(NOTIFICATION_OUTBOX_COLLECTION).countDocuments({ status: "queued" }),
        db.collection(NOTIFICATION_OUTBOX_COLLECTION).countDocuments({ status: "failed" }),
        db.collection(NOTIFICATION_OUTBOX_COLLECTION)
          .find({ status: "queued" })
          .sort({ createdAt: 1 })
          .limit(1)
        .project({ createdAt: 1 })
        .toArray()
      ]);

      results.notifications.total = totalCount;
      results.notifications.pending = pendingCount;
      results.notifications.failed = failedCount;

      if (oldestPending.length > 0) {
        results.notifications.oldestPendingAge = Date.now() - oldestPending[0].createdAt.getTime();
      }
    } catch {
      // Notification stats failure doesn't affect overall health
    }

    // Security events count
    try {
      const securityCount = await db.collection(SECURITY_EVENTS_COLLECTION)
        .countDocuments({ createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } });
      results.security.recentEvents = securityCount;
    } catch {
      // Security stats failure doesn't affect overall health
    }

    // Property count (basic operational check)
    try {
      await db.collection(PROPERTIES_COLLECTION).countDocuments({});
    } catch {
      results.database = "degraded";
    }
  }

  return createResponse(200, {
    success: true,
    application: "Apex Properties",
    status: results.database === "operational" ? "operational" : "degraded",
    services: results
  });
};

export default withAdminAuth(handler, {
  requireCsrf: false, // GET requests don't need CSRF
  validateOrigin: true
});
