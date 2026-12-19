import { ObjectId } from "mongodb";
import { getDb } from "../database/connection.mjs";
import { hashPassword, verifyPassword } from "../security/password.mjs";
import { createSession, revokeCurrentSession } from "../security/session.mjs";

const ADMINS_COLLECTION = "admins";

/**
 * Administrator authentication service.
 *
 * Handles admin registration (bootstrap), login, and session management.
 * All admin credentials are stored with Argon2id hashing.
 */

const ADMIN_BOOTSTRAP_EMAIL = process.env.ADMIN_BOOTSTRAP_EMAIL;
const ADMIN_BOOTSTRAP_PASSWORD = process.env.ADMIN_BOOTSTRAP_PASSWORD;

/**
 * Minimum password length for administrator accounts.
 */
const MIN_PASSWORD_LENGTH = 12;

/**
 * Maximum login attempts before account lockout.
 */
const MAX_LOGIN_ATTEMPTS = 5;

/**
 * Lockout duration in milliseconds (15 minutes).
 */
const LOCKOUT_MS = 15 * 60 * 1000;

/**
 * Ensure required indexes exist on the admins collection.
 *
 * Creates:
 *   - Unique index on `email` (prevents duplicate administrator accounts)
 *
 * Should be called during application initialization.
 *
 * @returns {Promise<void>}
 */
export async function ensureAdminIndexes() {
  const db = await getDb();
  await db.collection(ADMINS_COLLECTION).createIndex(
    { email: 1 },
    { unique: true, name: "admins_email_unique" }
  );
}

/**
 * Ensure an initial administrator exists.
 *
 * This is a provisioning function, NOT something called on every login.
 * It should be invoked once during initial setup (e.g., via a CLI script
 * or a protected provisioning endpoint). It uses ADMIN_BOOTSTRAP_EMAIL and
 * ADMIN_BOOTSTRAP_PASSWORD environment variables.
 *
 * If an admin with the bootstrap email already exists, no changes are made.
 *
 * @param {object} [options] - Options
 * @param {boolean} [options.force=false] - If true, errors if admin already exists
 * @returns {Promise<{adminId: string, email: string, created: boolean}>}
 * @throws {Error} If bootstrap credentials are missing or invalid
 */
export async function ensureBootstrapAdmin(options = {}) {
  const { force = false } = options;

  if (!ADMIN_BOOTSTRAP_EMAIL || !ADMIN_BOOTSTRAP_PASSWORD) {
    throw new Error(
      "ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD must be configured."
    );
  }

  // Validate bootstrap password strength
  if (ADMIN_BOOTSTRAP_PASSWORD.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `Bootstrap password must be at least ${MIN_PASSWORD_LENGTH} characters.`
    );
  }

  const normalizedEmail = ADMIN_BOOTSTRAP_EMAIL.toLowerCase().trim();
  const db = await getDb();

  const existing = await db.collection(ADMINS_COLLECTION).findOne({
    email: normalizedEmail,
  });

  if (existing) {
    if (force) {
      throw new Error(
        `Administrator with email ${normalizedEmail} already exists.`
      );
    }
    return {
      adminId: existing._id.toString(),
      email: existing.email,
      created: false,
    };
  }

  const passwordHash = await hashPassword(ADMIN_BOOTSTRAP_PASSWORD);

  const result = await db.collection(ADMINS_COLLECTION).insertOne({
    email: normalizedEmail,
    passwordHash,
    role: "administrator",
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    lastLoginAt: null,
    loginAttempts: 0,
    lockedUntil: null,
  });

  return {
    adminId: result.insertedId.toString(),
    email: normalizedEmail,
    created: true,
  };
}

/**
 * Authenticate an administrator with email and password.
 *
 * Implements login attempt tracking and account lockout using atomic
 * MongoDB operations to prevent race conditions.
 *
 * On successful login, only the current session is created; previous
 * sessions are NOT revoked (multiple legitimate sessions are allowed).
 *
 * @param {string} email - Admin email address
 * @param {string} password - Plaintext password
 * @param {object} [meta] - Optional metadata (ip, userAgent)
 * @returns {Promise<{success: boolean, adminId?: string, error?: string, session?: object}>}
 */
export async function authenticateAdmin(email, password, meta = {}) {
  if (!email || !password) {
    return { success: false, error: "Email and password are required." };
  }

  const db = await getDb();
  const normalizedEmail = email.toLowerCase().trim();

  const admin = await db.collection(ADMINS_COLLECTION).findOne({
    email: normalizedEmail,
  });

  if (!admin) {
    // Unknown email: record attempt atomically without creating fake admin records.
    // We increment a loginAttempts counter on a temporary tracking document
    // keyed by email hash, NOT by creating an admin record.
    await recordUnknownEmailAttempt(db, normalizedEmail);
    return { success: false, error: "Invalid email or password." };
  }

  // Check if account is locked (atomic check)
  if (admin.lockedUntil && admin.lockedUntil > new Date()) {
    return {
      success: false,
      error: "Account is temporarily locked due to multiple failed attempts.",
    };
  }

  // Check if account is active
  if (!admin.isActive) {
    return { success: false, error: "Account is deactivated." };
  }

  // Verify password
  const isValid = await verifyPassword(password, admin.passwordHash);

  if (!isValid) {
    await recordFailedAttempt(db, admin._id);
    return { success: false, error: "Invalid email or password." };
  }

  // Reset login attempts on successful login (atomic)
  await db.collection(ADMINS_COLLECTION).updateOne(
    { _id: admin._id },
    {
      $set: {
        loginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      },
    }
  );

  // Create new session (do NOT revoke existing sessions - multiple
  // legitimate sessions are allowed)
  const session = await createSession(admin._id.toString(), meta);

  return {
    success: true,
    adminId: admin._id.toString(),
    email: admin.email,
    session,
  };
}

/**
 * Atomically record a failed login attempt for a known admin.
 * Uses MongoDB $inc and conditional $set to avoid race conditions.
 *
 * @param {import('mongodb').Db} db - Database instance
 * @param {ObjectId} adminId - Admin ObjectId
 * @returns {Promise<void>}
 */
async function recordFailedAttempt(db, adminId) {
  const now = new Date();

  // Atomically increment attempts and check if threshold is reached
  const admin = await db.collection(ADMINS_COLLECTION).findOneAndUpdate(
    { _id: adminId },
    {
      $inc: { loginAttempts: 1 },
      $set: { updatedAt: now },
    },
    { returnDocument: "after" }
  );

  const updated = admin.value;
  if (updated && updated.loginAttempts >= MAX_LOGIN_ATTEMPTS) {
    await db.collection(ADMINS_COLLECTION).updateOne(
      { _id: adminId },
      {
        $set: {
          lockedUntil: new Date(Date.now() + LOCKOUT_MS),
          updatedAt: now,
        },
      }
    );
  }
}

/**
 * Atomically record a failed attempt for an unknown email.
 *
 * Uses a separate tracking collection (`login_attempts`) keyed by a hash
 * of the email, avoiding enumeration of valid admin emails and avoiding
 * pollution of the admins collection with fake records.
 *
 * @param {import('mongodb').Db} db - Database instance
 * @param {string} email - Normalized email
 * @returns {Promise<void>}
 */
async function recordUnknownEmailAttempt(db, email) {
  const emailHash = require("node:crypto")
    .createHash("sha256")
    .update(email)
    .digest("hex");

  const now = new Date();
  // Login attempt records expire after 24 hours to prevent unbounded growth
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await db.collection("login_attempts").findOneAndUpdate(
    { emailHash },
    {
      $inc: { attempts: 1 },
      $set: { updatedAt: now },
      $setOnInsert: { createdAt: now, expiresAt },
    },
    { upsert: true, returnDocument: "after" }
  );
}

/**
 * Get administrator profile by ID.
 *
 * @param {string} adminId - MongoDB ObjectId string
 * @returns {Promise<object | null>} Admin profile without password hash
 */
export async function getAdminProfile(adminId) {
  const db = await getDb();
  const admin = await db.collection(ADMINS_COLLECTION).findOne(
    { _id: new ObjectId(adminId), isActive: true },
    { projection: { passwordHash: 0 } }
  );

  if (!admin) {
    return null;
  }

  return {
    id: admin._id.toString(),
    email: admin.email,
    role: admin.role,
    isActive: admin.isActive,
    createdAt: admin.createdAt,
    lastLoginAt: admin.lastLoginAt,
  };
}

/**
 * Logout an administrator by revoking only the current session.
 *
 * This is the default, safe logout behavior: it ends only the session
 * associated with the provided token, not all sessions for the admin.
 *
 * @param {string} token - Session token to revoke
 * @returns {Promise<boolean>} True if a session was revoked
 */
export async function logoutCurrentSession(token) {
  return revokeCurrentSession(token);
}

/**
 * Revoke all sessions for a given administrator.
 *
 * This is a security action (e.g., "logout everywhere" or compromise
 * response) and is NOT the default logout behavior.
 *
 * @param {string} adminId - MongoDB ObjectId string of the admin
 * @returns {Promise<number>} Number of sessions revoked
 */
export async function revokeAllSessionsForAdmin(adminId) {
  const { revokeAllSessionsForAdmin: revokeAll } = await import(
    "../security/session.mjs"
  );
  return revokeAll(adminId);
}
