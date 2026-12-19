/**
 * Shared response helper for Netlify Functions.
 * Provides consistent JSON responses with CORS headers.
 */

/**
 * Create a JSON response.
 *
 * @param {number} statusCode - HTTP status code
 * @param {object} body - Response body object
 * @param {object} [extraHeaders] - Additional headers
 * @returns {Response} Fetch Response object
 */
export function createResponse(statusCode, body, extraHeaders = {}) {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    ...extraHeaders
  };

  return new Response(JSON.stringify(body), {
    status: statusCode,
    headers
  });
}

/**
 * Create an error response.
 *
 * @param {number} statusCode - HTTP status code
 * @param {string} message - Error message
 * @param {object} [extraHeaders] - Additional headers
 * @returns {Response} Fetch Response object
 */
export function createErrorResponse(statusCode, message, extraHeaders = {}) {
  return createResponse(statusCode, {
    success: false,
    error: message
  }, extraHeaders);
}

/**
 * Parse JSON body from request safely.
 *
 * @param {Request} request - Fetch Request object
 * @returns {Promise<object|null>} Parsed body or null
 */
export async function parseJsonBody(request) {
  try {
    const text = await request.text();
    if (!text || text.trim().length === 0) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}
