/**
 * Scheduled Cloudinary orphan cleanup function for Apex Properties.
 *
 * This is a Netlify Scheduled Function that identifies and removes
 * unattached Cloudinary upload records past their expiration.
 *
 * Safety controls:
 * - Only cleans assets in the configured Apex Properties Cloudinary folder
 * - Only cleans upload records marked as unattached (attached: false)
 * - Only cleans records past their expiration timestamp
 * - Protects images attached to published or pending properties
 * - Uses bounded batches
 * - Logs safe cleanup summaries
 * - Handles Cloudinary API failures gracefully
 * - Idempotent: safe to run multiple times
 *
 * Requires EMAIL_WORKER_SECRET (or a dedicated cleanup secret) for authorization
 * when invoked manually via HTTP. When invoked by Netlify Scheduled Functions,
 * no authentication header is required (Netlify handles authentication).
 */

import { cleanupOrphanedUploads } from "../../../../../src/services/cloudinary-service.mjs";

const handler = async () => {
  try {
    const result = await cleanupOrphanedUploads();

    return {
      statusCode: 200,
      body: JSON.stringify({
        success: true,
        message: "Cloudinary orphan cleanup complete.",
        data: {
          cleanedUp: result.cleanedUp,
          cleanedPublicIds: result.cleanedPublicIds
        }
      })
    };
  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({
        success: false,
        error: "Cloudinary orphan cleanup failed."
      })
    };
  }
};

export default handler;
