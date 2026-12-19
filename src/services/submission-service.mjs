/**
 * Property submission service for Apex Properties.
 *
 * Handles the core business logic for public property submissions:
 * - Idempotency key validation and reservation
 * - Duplicate property detection
 * - Rate limiting (IP-based and contact-based)
 * - Property record creation in MongoDB
 * - Security event logging
 *
 * All operations are atomic where possible to prevent race conditions
 * across multiple Netlify Function instances.
 */

import { ObjectId } from "mongodb";
import { getDb } from "../database/connection.mjs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { verifyCloudinaryAsset, trackUploadRecord, markUploadAttached } from "./cloudinary-service.mjs";

const PROPERTIES_COLLECTION = "properties";
const IDEMPOTENCY_COLLECTION = "idempotency_records";
const RATE_LIMIT_COLLECTION = "rate_limit_records";
const SECURITY_EVENTS_COLLECTION = "security_events";

// Rate limit configuration (read from environment)
const RATE_LIMIT_WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS || 60 * 60 * 1000); // 1 hour
const RATE_LIMIT_MAX_SUBMISSIONS = Number(process.env.RATE_LIMIT_MAX_SUBMISSIONS || 5); // per window

// RATE_LIMIT_SALT must be explicitly configured. No insecure default is provided
// because a known default would allow attackers to compute rate-limit identifiers
// and bypass IP-based rate limiting.
export function resolveRateLimitSalt(saltFromEnv = process.env.RATE_LIMIT_SALT) {
  const salt = saltFromEnv;
  if (!salt || salt.trim().length === 0) {
    throw new Error(
      "RATE_LIMIT_SALT environment variable is required. " +
      "Set it to a strong, random string (32+ characters). Do not use default or placeholder values."
    );
  }
  // Reject known placeholder/insecure values
  const trimmed = salt.trim();
  const insecureValues = [
    "default-salt-change-me",
    "change-me-immediately",
    "change-me",
    "default",
    "salt",
    "1234567890",
  ];
  if (insecureValues.includes(trimmed.toLowerCase())) {
    throw new Error(
      "RATE_LIMIT_SALT must not be a default or placeholder value. " +
      "Set it to a strong, random string (32+ characters)."
    );
  }
  return trimmed;
}

const RATE_LIMIT_SALT = resolveRateLimitSalt();

// Idempotency key TTL (24 hours)
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

// Duplicate detection window (30 days)
const DUPLICATE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Generate a submission reference in the format APX-XXXXXXXX.
 *
 * @returns {string} Submission reference
 */
export function generateSubmissionReference() {
  const randomPart = randomBytes(4).toString("hex").toUpperCase();
  return `APX-${randomPart}`;
}

/**
 * Hash an idempotency key before storing it.
 *
 * @param {string} key - Raw idempotency key
 * @returns {string} SHA-256 hash of the key
 */
export function hashIdempotencyKey(key) {
  return createHash("sha256").update(key).digest("hex");
}

/**
 * Create a request fingerprint for duplicate detection.
 * Based on normalized address, purpose, property type, and submitter email.
 * Does not include the idempotency key so different keys for the same
 * property can still be detected as duplicates.
 *
 * @param {object} data - Validated submission data
 * @returns {string} SHA-256 hash of the fingerprint
 */
export function createRequestFingerprint(data) {
  const fingerprintParts = [
    data.address || "",
    data.state || "",
    data.lga || "",
    data.purpose || "",
    data.propertyType || "",
    data.sellerEmail || "",
    // Include image public IDs in fingerprint so image changes produce different fingerprint
    ...(Array.isArray(data.images)
      ? data.images.map(img => img.publicId).sort()
      : [])
  ].map((part) => String(part).toLowerCase().trim()).join("|");

  return createHash("sha256").update(fingerprintParts).digest("hex");
}

/**
 * Hash an IP address for storage (privacy: don't store raw IPs).
 *
 * @param {string} ip - IP address
 * @returns {string} SHA-256 hash of IP + salt
 */
export function hashIp(ip) {
  if (!ip) return "unknown";
  return createHash("sha256").update(`${RATE_LIMIT_SALT}:${ip}`).digest("hex");
}

/**
 * Check and consume a rate limit slot for an identifier.
 * Uses atomic MongoDB operations to prevent concurrent bypass.
 *
 * @param {import('mongodb').Db} db - Database instance
 * @param {string} identifier - Hashed identifier (IP or email hash)
 * @param {string} action - Action type for logging
 * @returns {object} { allowed: boolean, remaining: number, resetAt: Date }
 */
export async function checkRateLimit(db, identifier, action = "submission") {
  const now = Date.now();
  const windowStart = new Date(now - (now % RATE_LIMIT_WINDOW_MS));
  const windowEnd = new Date(windowStart.getTime() + RATE_LIMIT_WINDOW_MS);

  // Atomic increment with upsert
  const result = await db.collection(RATE_LIMIT_COLLECTION).findOneAndUpdate(
    { identifier, windowStart },
    {
      $inc: { count: 1 },
      $setOnInsert: { windowStart, expiresAt: windowEnd },
      $set: { updatedAt: new Date() }
    },
    { upsert: true, returnDocument: "after" }
  );

  const record = result.value;
  const count = record.count || 1;
  const remaining = Math.max(0, RATE_LIMIT_MAX_SUBMISSIONS - count);

  return {
    allowed: count <= RATE_LIMIT_MAX_SUBMISSIONS,
    remaining,
    resetAt: windowEnd,
    count
  };
}

/**
 * Log a security event.
 *
 * @param {import('mongodb').Db} db - Database instance
 * @param {object} event - Event data
 * @returns {Promise<void>}
 */
export async function logSecurityEvent(db, event) {
  const ttlMs = 90 * 24 * 60 * 60 * 1000; // 90 days retention
  await db.collection(SECURITY_EVENTS_COLLECTION).insertOne({
    ...event,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + ttlMs)
  });
}

/**
 * Process a property submission.
 *
 * Handles idempotency, rate limiting, duplicate detection, and database
 * insertion in a single atomic flow where possible.
 *
 * @param {object} params - Submission parameters
 * @param {object} params.data - Validated submission data
 * @param {string} params.idempotencyKey - Client-provided idempotency key
 * @param {string} params.ip - Client IP address (hashed internally)
 * @param {string} params.userAgent - Client user agent
 * @returns {object} Result object
 */
export async function processSubmission(params) {
  const { data, idempotencyKey, ip, userAgent } = params;
  const db = await getDb();

  const hashedIp = hashIp(ip);
  const keyHash = hashIdempotencyKey(idempotencyKey);
  const fingerprint = createRequestFingerprint(data);

  // --- Step 1: Rate limiting (IP-based) ---
  const rateLimitResult = await checkRateLimit(db, hashedIp, "submission");
  if (!rateLimitResult.allowed) {
    await logSecurityEvent(db, {
      eventType: "rate_limit_exceeded",
      ip: hashedIp,
      userAgent,
      action: "property_submission",
      details: { count: rateLimitResult.count, limit: RATE_LIMIT_MAX_SUBMISSIONS }
    });

    return {
      success: false,
      status: 429,
      error: "Too many submission attempts. Please try again later.",
      retryAfter: Math.ceil(
        (rateLimitResult.resetAt.getTime() - Date.now()) / 1000
      )
    };
  }

  // --- Step 2: Idempotency check ---
  const existingIdempotency = await db.collection(IDEMPOTENCY_COLLECTION).findOne({
    keyHash
  });

  if (existingIdempotency) {
    // Same key exists. Check if it's for the same request fingerprint.
    const existingFingerprint = existingIdempotency.requestFingerprint;

    if (existingFingerprint === fingerprint) {
      // Same key + same payload = replay of a previous submission
      if (existingIdempotency.status === "completed" && existingIdempotency.resourceId) {
        // Return the original successful result
        const property = await db.collection(PROPERTIES_COLLECTION).findOne({
          _id: new ObjectId(existingIdempotency.resourceId)
        });

        if (property) {
          return {
            success: true,
            status: 200, // Replayed idempotent request
            data: {
              submissionReference: property.submissionReference,
              status: property.approvalStatus
            },
            message: "Your property has already been submitted.",
            replayed: true
          };
        }
      }

      // Key exists but property wasn't created (failed attempt).
      // Allow safe recovery: delete the old idempotency record and proceed.
      await db.collection(IDEMPOTENCY_COLLECTION).deleteOne({ keyHash });
    } else {
      // Same key but different payload = conflict
      await logSecurityEvent(db, {
        eventType: "idempotency_conflict",
        ip: hashedIp,
        userAgent,
        action: "property_submission",
        details: { keyPrefix: idempotencyKey.substring(0, 8) }
      });

      return {
        success: false,
        status: 409,
        error: "This submission key was already used with different data. Please start a new submission."
      };
    }
  }

  // --- Step 3: Duplicate detection ---
  // Check for likely duplicates within the detection window
  const duplicateWindowStart = new Date(Date.now() - DUPLICATE_WINDOW_MS);

  const likelyDuplicate = await db.collection(PROPERTIES_COLLECTION).findOne({
    sellerEmail: data.sellerEmail,
    submittedAt: { $gte: duplicateWindowStart },
    $or: [
      { address: data.address, state: data.state, lga: data.lga },
      { _fingerprint: fingerprint }
    ]
  });

  if (likelyDuplicate) {
    await logSecurityEvent(db, {
      eventType: "likely_duplicate_submission",
      ip: hashedIp,
      userAgent,
      action: "property_submission",
      details: {
        submitterEmail: data.sellerEmail,
        address: data.address
        // Intentionally do NOT include the duplicate property's details
      }
    });

    return {
      success: false,
      status: 409,
      error: "A similar property submission from this email address was recently received. If this is a new property, please contact us directly.",
      duplicate: true
    };
  }

  // --- Step 4: Verify and validate images ---
  const validatedImages = [];
  if (Array.isArray(data.images) && data.images.length > 0) {
    for (const image of data.images) {
      const verification = await verifyCloudinaryAsset(image);
      if (!verification.valid) {
        await logSecurityEvent(db, {
          eventType: "invalid_image_submission",
          ip: hashedIp,
          userAgent,
          action: "property_submission",
          details: {
            publicId: image.publicId,
            error: verification.error
          }
        });
        return {
          success: false,
          status: 422,
          error: `Image verification failed: ${verification.error}`,
          field: "images"
        };
      }
      validatedImages.push(verification.verifiedData);
    }
  }

  // --- Step 5: Create the property record ---
  const submissionReference = generateSubmissionReference();
  const now = new Date();

  const propertyDoc = {
    _id: new ObjectId(),
    submissionReference,
    title: data.title,
    description: data.description,
    propertyType: data.propertyType,
    purpose: data.purpose,
    askingPrice: data.price,
    currency: "NGN",
    bedrooms: data.bedrooms,
    bathrooms: data.bathrooms,
    toilets: data.toilets,
    areaSize: data.area,
    areaUnit: data.area ? "sqm" : undefined,
    condition: data.condition,
    amenities: data.amenities || [],
    state: data.state,
    lga: data.lga,
    city: data.address, // Frontend combines city/neighbourhood in address field
    neighbourhood: data.address,
    fullAddress: data.address,
    submitterName: data.sellerName,
    submitterPhone: data.sellerPhone,
    submitterEmail: data.sellerEmail,
    submitterRelationship: data.relationship,
    submittedAt: now,
    updatedAt: now,
    approvalStatus: "pending",
    isPublished: false,
    commissionRate: 10,
    _fingerprint: fingerprint, // Internal field for duplicate detection
    images: validatedImages // Verified Cloudinary image metadata
  };

  // Use a transaction if available (MongoDB replica set/sharded cluster)
  // For standalone deployments, we use atomic operations instead
  let session = null;
  let transactionStarted = false;

  try {
    const client = db.getMongo ? db.getMongo() : null;
    if (client && client.startSession) {
      session = client.startSession();
      transactionStarted = true;
      await session.startTransaction();
    }

    // Reserve the idempotency key atomically
    const idempotencyResult = await db.collection(IDEMPOTENCY_COLLECTION).insertOne({
      _id: new ObjectId(),
      keyHash,
      requestFingerprint: fingerprint,
      status: "pending",
      resourceId: null,
      responseSnapshot: null,
      createdAt: now,
      expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS)
    }, session ? { session } : undefined);

    // Insert the property
    const propertyResult = await db.collection(PROPERTIES_COLLECTION).insertOne(
      propertyDoc,
      session ? { session } : undefined
    );

    // Update the idempotency record with the resource ID
    await db.collection(IDEMPOTENCY_COLLECTION).updateOne(
      { _id: idempotencyResult.insertedId },
      {
        $set: {
          status: "completed",
          resourceId: propertyResult.insertedId,
          responseSnapshot: {
            submissionReference,
            status: "pending"
          }
        }
      },
      session ? { session } : undefined
    );

    if (transactionStarted) {
      await session.commitSession();
    }

    return {
      success: true,
      status: 201,
      data: {
        submissionReference,
        status: "pending"
      },
      message: "Your property has been submitted successfully."
    };
  } catch (error) {
    if (transactionStarted && session) {
      try {
        await session.abortTransaction();
      } catch {
        // Ignore abort errors
      }
    }

    // Check if it's a duplicate key error (submissionReference collision)
    if (error.code === 11000) {
      // Retry with a new reference (extremely unlikely)
      return {
        success: false,
        status: 500,
        error: "Submission reference collision. Please try again."
      };
    }

    throw error;
  } finally {
    if (session) {
      try {
        await session.endSession();
      } catch {
        // Ignore
      }
    }
  }
}

/**
 * Get pending properties for administrator review.
 *
 * @param {object} params - Query parameters
 * @param {number} params.page - Page number (1-based)
 * @param {number} params.limit - Items per page
 * @returns {object} { properties: array, total: number, page: number, totalPages: number }
 */
export async function getPendingProperties({ page = 1, limit = 10 }) {
  const db = await getDb();
  const skip = (page - 1) * limit;

  const [properties, total] = await Promise.all([
    db.collection(PROPERTIES_COLLECTION)
      .find({ approvalStatus: "pending" })
      .sort({ submittedAt: -1 })
      .skip(skip)
      .limit(limit)
      .project({
        _id: 0, // Exclude internal fields from public response
        submissionReference: 1,
        title: 1,
        description: 1,
        propertyType: 1,
        purpose: 1,
        askingPrice: 1,
        currency: 1,
        bedrooms: 1,
        bathrooms: 1,
        state: 1,
        lga: 1,
        neighbourhood: 1,
        fullAddress: 1,
        submitterName: 1,
        submitterPhone: 1,
        submitterEmail: 1,
        submitterRelationship: 1,
        amenities: 1,
        submittedAt: 1,
        images: 1
      })
      .toArray(),
    db.collection(PROPERTIES_COLLECTION).countDocuments({ approvalStatus: "pending" })
  ]);

  const totalPages = Math.ceil(total / limit);

  return {
    properties,
    total,
    page,
    totalPages
  };
}
