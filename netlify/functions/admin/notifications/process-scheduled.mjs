/**
 * Scheduled notification delivery worker for Apex Properties.
 *
 * This is a Netlify Scheduled Function that processes due notification
 * records from the outbox and attempts delivery through the configured
 * email provider. It is invoked automatically by Netlify on a cron
 * schedule defined in netlify.toml.
 *
 * Requires EMAIL_WORKER_SECRET environment variable for authorization.
 * The secret is never exposed to the browser or frontend code.
 */

import { processNotificationWorker } from "../../../../../src/services/notification-service.mjs";

const handler = async () => {
  // Authorize via worker secret environment variable
  const workerSecret = process.env.EMAIL_WORKER_SECRET || "";

  if (!workerSecret) {
    console.error("EMAIL_WORKER_SECRET is not configured.");
    return {
      statusCode: 500,
      body: JSON.stringify({
        success: false,
        error: "Worker secret not configured."
      })
    };
  }

  try {
    const result = await processNotificationWorker({
      workerId: `netlify-scheduled-${Date.now()}`,
      batchSize: 10,
      secret: workerSecret
    });

    return {
      statusCode: 200,
      body: JSON.stringify({
        success: true,
        message: "Notification processing complete.",
        data: result
      })
    };
  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({
        success: false,
        error: "Notification processing failed."
      })
    };
  }
};

export default handler;
