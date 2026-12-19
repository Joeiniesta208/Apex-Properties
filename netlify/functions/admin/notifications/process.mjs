/**
 * Notification delivery worker endpoint for Apex Properties.
 *
 * POST /api/admin/notifications/process
 *
 * Processes due notification records from the outbox and attempts
 * delivery through the configured email provider.
 *
 * Requires EMAIL_WORKER_SECRET authorization header.
 * Not protected by withAdminAuth (this is a background worker, not
 * an admin UI endpoint).
 */

import { createResponse, createErrorResponse, parseJsonBody } from "../../../_shared/response.mjs";
import { processNotificationWorker } from "../../../../src/services/notification-service.mjs";

const handler = async (request) => {
  // Only POST allowed
  if (request.method !== "POST") {
    return createErrorResponse(405, "Method not allowed. Use POST.");
  }

  // Authorize via worker secret header
  const workerSecret = request.headers.get("x-worker-secret") || "";
  const expectedSecret = process.env.EMAIL_WORKER_SECRET || "";

  if (!expectedSecret) {
    return createErrorResponse(500, "Worker secret not configured.");
  }

  // Constant-time comparison
  const { safeCompare } = await import("../../../../src/security/password.mjs");
  if (!safeCompare(workerSecret, expectedSecret)) {
    return createErrorResponse(401, "Unauthorized worker access.");
  }

  // Parse optional batch size from body
  let batchSize = 10;
  try {
    const body = await parseJsonBody(request);
    if (body && body.batchSize) {
      batchSize = Math.min(50, Math.max(1, parseInt(body.batchSize, 10)));
    }
  } catch {
    // Use default batch size
  }

  try {
    const result = await processNotificationWorker({
      workerId: `netlify-worker-${Date.now()}`,
      batchSize,
      secret: expectedSecret
    });

    return createResponse(200, {
      success: true,
      message: "Notification processing complete.",
      data: result
    });
  } catch (error) {
    return createErrorResponse(500, "Notification processing failed.");
  }
};

export default handler;
