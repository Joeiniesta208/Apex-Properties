import { MongoClient } from "mongodb";
import {
  ensurePropertyIndexes,
  LOGIN_ATTEMPTS_COLLECTION,
} from "./indexes.mjs";
import { ensureSessionIndexes } from "../security/session.mjs";
import { ensureAdminIndexes } from "../services/admin-auth.mjs";

/**
 * MongoDB connection module for Apex Properties.
 *
 * Designed for Netlify Serverless Functions where warm instances
 * can reuse an existing database connection.
 *
 * - Reads MONGODB_URI from environment variables.
 * - Reuses a single client instance across warm invocations.
 * - Never logs connection strings or credentials.
 * - Handles connection failures gracefully.
 * - Ensures all required database indexes exist on first connection.
 */

let client = null;
let clientPromise = null;
let indexesInitialized = false;

/**
 * Ensure all required database indexes exist.
 *
 * Called once per cold start (first successful connection). Index creation
 * is idempotent: safe to execute more than once, but doing so on every
 * request would add unnecessary latency.
 *
 * @param {import('mongodb').Db} db - MongoDB database instance
 * @returns {Promise<void>}
 */
async function ensureAllIndexes(db) {
  if (indexesInitialized) {
    return;
  }

  // Initialize all index sets. Each is individually idempotent.
  await ensureAdminIndexes(db);
  await ensureSessionIndexes(db);
  await ensurePropertyIndexes(db);

  // Login attempts indexes (separate collection, not in ensurePropertyIndexes)
  const loginAttemptsDb = db;
  await loginAttemptsDb.collection(LOGIN_ATTEMPTS_COLLECTION).createIndex(
    { emailHash: 1 },
    { unique: true, name: "login_attempts_email_hash_unique" }
  );
  await loginAttemptsDb.collection(LOGIN_ATTEMPTS_COLLECTION).createIndex(
    { expiresAt: 1 },
    { expireAfterSeconds: 0, name: "login_attempts_expires_at_ttl" }
  );
  await loginAttemptsDb.collection(LOGIN_ATTEMPTS_COLLECTION).createIndex(
    { attempts: 1, updatedAt: -1 },
    { name: "login_attempts_attempts_updated_index" }
  );

  indexesInitialized = true;
}

/**
 * Get a connected MongoClient instance.
 *
 * @returns {Promise<MongoClient>} Connected MongoDB client
 * @throws {Error} If MONGODB_URI is not configured or connection fails
 */
export async function getDbClient() {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error(
      "MONGODB_URI environment variable is not configured. " +
      "Set it in Netlify environment variable settings or .env for local development."
    );
  }

  // Return cached client if already connected
  if (client && client.isConnected()) {
    return client;
  }

  // If a connection attempt is already in progress, wait for it
  if (clientPromise) {
    return clientPromise;
  }

  clientPromise = (async () => {
    try {
      client = new MongoClient(uri, {
        maxPoolSize: 10,
        minPoolSize: 1,
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000,
        connectTimeoutMS: 10000,
        // Netlify functions can be cold-started; avoid keeping
        // connections open longer than necessary.
        heartbeatFrequencyMS: 10000
      });

      await client.connect();

      // Ensure all required indexes exist after successful connection.
      // Index creation failures are surfaced as errors (not silently ignored)
      // so that deployment issues are visible early.
      const db = client.db();
      await ensureAllIndexes(db);

      return client;
    } catch (error) {
      // Do not log the URI or any credentials.
      client = null;
      clientPromise = null;
      indexesInitialized = false;
      throw new Error("Database connection failed.");
    }
  })();

  return clientPromise;
}

/**
 * Get a database instance by name.
 *
 * @param {string} dbName - Database name
 * @returns {Promise<import('mongodb').Db>} MongoDB database instance
 */
export async function getDb(dbName = "apex_properties") {
  const client = await getDbClient();
  return client.db(dbName);
}

/**
 * Close the database connection.
 * Useful for graceful shutdown during testing or cold starts.
 *
 * @returns {Promise<void>}
 */
export async function closeDbConnection() {
  if (client) {
    try {
      await client.close();
    } catch {
      // Ignore close errors
    }
    client = null;
    clientPromise = null;
  }
}

/**
 * Check if the database is connected.
 *
 * @returns {boolean}
 */
export function isDbConnected() {
  return client ? client.isConnected() : false;
}
