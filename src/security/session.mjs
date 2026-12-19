import { ObjectId } from "mongodb";
import { getDb } from "../database/connection.mjs";
import { generateToken, signValue, safeCompare } from "./password.mjs";

const SESSIONS_COLLECTION = "sessions";

/**
 * Session configuration.
 * Read from environment variables with secure defaults.
 */
const SESSION_SECRET = process.env.SESSION_SECRET;
const SESSION_TTL_MS = Number(process.env.SESSION_TTL_MS || 7 * 24 * 60 * 60 * 1000); // 7 days
const COOKIE_NAME = "apex_session";

if (!SESSION_SECRET) {
  throw new Error(
    "SESSION_SECRET environment variable is required for session management."
  );
}

/**
 * Ensure required indexes exist on the sessions collection.
 *
 * Creates:
 *   - TTL index on `expiresAt` (automatically removes expired sessions)
 *   - Unique index on `tokenHash` (prevents duplicate session tokens)
 *   - Index on `adminId` (for admin-specific queries)
 *
 * Should be called during application initialization.
 *
 * @returns {Promise<void>}
 */
export async function ensureSessionIndexes() {
  const db = await getDb();
  const collection = db.collection(SESSIONS_COLLECTION);

  // TTL index: MongoDB automatically deletes documents when expiresAt passes
  await collection.createIndex(
    { expiresAt: 1 },
    { expireAfterSeconds: 0, name: "sessions_expires_at_ttl" }
  );

  // Unique index on tokenHash: prevents duplicate session tokens
  await collection.createIndex(
    { tokenHash: 1 },
    { unique: true, name: "sessions_token_hash_unique" }
  );

  // Index on adminId for efficient admin-specific queries
  await collection.createIndex(
    { adminId: 1 },
    { name: "sessions_admin_id_index" }
  );
}

/**
 * Create a new session for an administrator.
 *
 * @param {string} adminId - MongoDB ObjectId string of the admin
 * @param {object} [meta] - Optional session metadata (ip, userAgent)
 * @returns {Promise<{sessionId: string, token: string, expiresAt: Date}>}
 */
export async function createSession(adminId, meta = {}) {
  const db = await getDb();
  const token = generateToken(32);
  const tokenHash = signValue(SESSION_SECRET, token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  const sessionDoc = {
    _id: new ObjectId(),
    adminId: new ObjectId(adminId),
    tokenHash,
    expiresAt,
    createdAt: new Date(),
    lastAccessedAt: new Date(),
    ip: meta.ip || null,
    userAgent: meta.userAgent || null,
    isRevoked: false,
  };

  await db.collection(SESSIONS_COLLECTION).insertOne(sessionDoc);

  return {
    sessionId: sessionDoc._id.toString(),
    token,
    expiresAt,
  };
}

/**
 * Validate a session token and return the associated admin ID if valid.
 *
 * Performs constant-time comparison of the token hash to prevent timing attacks.
 * Also verifies the associated admin account is still active.
 * Updates lastAccessedAt on successful validation.
 *
 * @param {string} token - Session token from cookie
 * @returns {Promise<{adminId: string | null, sessionId: string | null, valid: boolean}>}
 */
export async function validateSession(token) {
  if (!token) {
    return { adminId: null, sessionId: null, valid: false };
  }

  const db = await getDb();
  const tokenHash = signValue(SESSION_SECRET, token);

  const session = await db.collection(SESSIONS_COLLECTION).findOne({
    tokenHash,
    isRevoked: false,
    expiresAt: { $gt: new Date() },
  });

  if (!session) {
    return { adminId: null, sessionId: null, valid: false };
  }

  // Constant-time comparison of the full token hash
  const storedHash = Buffer.from(session.tokenHash, "hex");
  const computedHash = Buffer.from(tokenHash, "hex");

  if (!safeCompare(storedHash, computedHash)) {
    return { adminId: null, sessionId: null, valid: false };
  }

  // Verify the associated admin account is still active
  const admin = await db.collection("admins").findOne({
    _id: session.adminId,
    isActive: true,
  });

  if (!admin) {
    // Admin is deactivated or deleted; revoke this session
    await db.collection(SESSIONS_COLLECTION).updateOne(
      { _id: session._id },
      { $set: { isRevoked: true, revokedAt: new Date(), revokedReason: "admin_deactivated" } }
    );
    return { adminId: null, sessionId: null, valid: false };
  }

  // Update last accessed time (non-blocking, fire and forget)
  db.collection(SESSIONS_COLLECTION).updateOne(
    { _id: session._id },
    { $set: { lastAccessedAt: new Date() } }
  ).catch(() => { /* ignore update errors */ });

  return {
    adminId: session.adminId.toString(),
    sessionId: session._id.toString(),
    valid: true,
  };
}

/**
 * Revoke (invalidate) only the session matching the given token.
 * This is the correct default behavior for logout - it ends the current
 * browser session without affecting other legitimate sessions.
 *
 * @param {string} token - Session token to revoke
 * @returns {Promise<boolean>} True if a session was revoked
 */
export async function revokeCurrentSession(token) {
  if (!token) {
    return false;
  }

  const db = await getDb();
  const tokenHash = signValue(SESSION_SECRET, token);

  const result = await db.collection(SESSIONS_COLLECTION).updateOne(
    { tokenHash, isRevoked: false },
    { $set: { isRevoked: true, revokedAt: new Date(), revokedReason: "user_logout" } }
  );

  return result.modifiedCount > 0;
}

/**
 * Revoke all sessions for a given administrator.
 *
 * This is a security action (e.g., "logout everywhere" or compromise response)
 * and should NOT be the default logout behavior.
 *
 * @param {string} adminId - MongoDB ObjectId string of the admin
 * @returns {Promise<number>} Number of sessions revoked
 */
export async function revokeAllSessionsForAdmin(adminId) {
  const db = await getDb();
  const result = await db.collection(SESSIONS_COLLECTION).updateMany(
    { adminId: new ObjectId(adminId), isRevoked: false },
    { $set: { isRevoked: true, revokedAt: new Date(), revokedReason: "admin_logout_all" } }
  );

  return result.modifiedCount;
}

/**
 * Clean up expired sessions.
 * Should be run periodically (e.g., via a scheduled function or cron).
 * Note: The TTL index on expiresAt handles most cleanup automatically;
 * this function is for immediate cleanup when needed.
 *
 * @returns {Promise<number>} Number of sessions removed
 */
export async function cleanupExpiredSessions() {
  const db = await getDb();
  const result = await db.collection(SESSIONS_COLLECTION).deleteMany({
    expiresAt: { $lte: new Date() },
  });

  return result.deletedCount;
}

/**
 * Cookie name used for the session token.
 * @type {string}
 */
export { COOKIE_NAME };

/**
 * Build a Set-Cookie header value for the session token.
 *
 * @param {string} token - Session token
 * @param {boolean} isSecure - Whether to set the Secure flag
 * @param {number} [maxAge] - Max age in seconds (defaults to SESSION_TTL_MS)
 * @returns {string} Set-Cookie header value
 */
export function buildSessionCookie(token, isSecure = true, maxAge) {
  const maxAgeSeconds = maxAge ?? Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${COOKIE_NAME}=${token}`,
    `Path=/`,
    `HttpOnly`,
    `SameSite=Strict`,
    `Max-Age=${maxAgeSeconds}`,
  ];

  if (isSecure) {
    parts.push("Secure");
  }

  return parts.join("; ");
}

/**
 * Build a Set-Cookie header value to clear the session cookie.
 *
 * @returns {string} Set-Cookie header value with expired date
 */
export function clearSessionCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=0`;
}
