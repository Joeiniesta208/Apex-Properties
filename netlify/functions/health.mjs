/**
 * Health-check endpoint for Apex Properties.
 *
 * GET /api/health
 *
 * Confirms that the Netlify function is responding and performs a safe
 * database connectivity check without exposing credentials, internal
 * infrastructure details, or customer records.
 *
 * Database connectivity status is reported as a boolean only. No
 * connection strings, credentials, or collection details are exposed.
 */

import { createResponse, createErrorResponse } from "../_shared/response.mjs";
import { getDb, isDbConnected } from "../../src/database/connection.mjs";

const handler = async (request) => {
  // Only GET allowed
  if (request.method !== "GET") {
    return createResponse(405, {
      success: false,
      error: "Method not allowed. Use GET."
    });
  }

  let databaseConnected = false;
  let databaseError = null;

  // Attempt a lightweight database connectivity check
  try {
    databaseConnected = isDbConnected();
    if (!databaseConnected) {
      // Try to connect (warm start may not have an active client)
      await getDb();
      databaseConnected = isDbConnected();
    }
  } catch (error) {
    // Do not expose error details - just report failure
    databaseError = "database_unavailable";
  }

  const responseBody = {
    success: true,
    application: "Apex Properties",
    status: "operational",
    services: {
      api: "operational",
      database: databaseConnected ? "operational" : "unavailable"
    }
  };

  // Include database error code only in non-production environments
  if (databaseError && process.env.NODE_ENV !== "production") {
    responseBody.services.database_error = databaseError;
  }

  return createResponse(200, responseBody);
};

export default handler;
