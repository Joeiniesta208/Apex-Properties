/**
 * Notification outbox service for Apex Properties.
 *
 * Implements the outbox pattern for reliable email delivery:
 * - Notifications are persisted to MongoDB before delivery is attempted
 * - Atomic claiming prevents concurrent workers from sending the same record
 * - Idempotency keys prevent duplicate notifications for the same business event
 * - Retry logic with exponential backoff for transient failures
 * - Permanent failures stop retrying after max attempts
 *
 * A notification failure never reverses a successful business operation
 * (property submission, inspection request, enquiry, etc.).
 */

import { ObjectId } from "mongodb";
import { getDb } from "../database/connection.mjs";
import { createHash, randomBytes } from "node:crypto";
import { hashEmailForDisplay, DELIVERY_STATUS } from "./email-service.mjs";

const OUTBOX_COLLECTION = "notification_outbox";

// Notification event types
export const NOTIFICATION_EVENTS = {
  PROPERTY_SUBMISSION_ACK: "property_submission_ack",
  INSPECTION_REQUEST_ACK: "inspection_request_ack",
  INSPECTION_CONFIRMED: "inspection_confirmed",
  INSPECTION_RESCHEDULED: "inspection_rescheduled",
  INSPECTION_CANCELLED: "inspection_cancelled",
  ENQUIRY_ACK: "enquiry_ack",
  ADMIN_NEW_PROPERTY: "admin_new_property",
  ADMIN_NEW_INSPECTION: "admin_new_inspection",
  ADMIN_NEW_ENQUIRY: "admin_new_enquiry"
};

// Default retry configuration
const DEFAULT_MAX_ATTEMPTS = 5;
const RETRY_BASE_DELAY_MS = 60 * 1000; // 1 minute
const MAX_RETRY_DELAY_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Generate a unique notification reference.
 *
 * @returns {string} Notification reference
 */
function generateNotificationReference() {
  const randomPart = randomBytes(4).toString("hex").toUpperCase();
  return `APX-NTF-${randomPart}`;
}

/**
 * Validate a MongoDB ObjectId string.
 *
 * @param {string} id - The ID string to validate
 * @returns {ObjectId} The parsed ObjectId
 * @throws {Error} If the ID is not a valid ObjectId
 */
function validateObjectId(id) {
  if (!id || typeof id !== "string") {
    throw new Error("Invalid ID.");
  }
  try {
    return new ObjectId(id);
  } catch {
    throw new Error("Invalid ID format.");
  }
}

/**
 * Generate a deterministic idempotency key for a notification event.
 * Same event + same recipient + same reference = same key, preventing
 * duplicate notifications when the same business event is processed more
 * than once.
 *
 * @param {object} params - Idempotency parameters
 * @param {string} params.eventType - Notification event type
 * @param {string} params.recipientEmail - Recipient email address
 * @param {string} [params.referenceId] - Related record reference (e.g., inspection reference)
 * @returns {string} SHA-256 hash of the idempotency key
 */
function generateIdempotencyKey(params) {
  const { eventType, recipientEmail, referenceId = "" } = params;
  const key = `${eventType}|${recipientEmail.toLowerCase().trim()}|${referenceId}`;
  return createHash("sha256").update(key).digest("hex");
}

/**
 * Calculate the next retry timestamp using exponential backoff.
 *
 * @param {number} attemptCount - Number of previous attempts
 * @param {Date} [baseTime] - Base time for calculation (defaults to now)
 * @returns {Date} Next retry timestamp
 */
function calculateNextRetry(attemptCount, baseTime = new Date()) {
  // Exponential backoff: baseDelay * 2^(attemptCount - 1), capped at MAX_RETRY_DELAY_MS
  const delayMs = Math.min(
    RETRY_BASE_DELAY_MS * Math.pow(2, Math.max(0, attemptCount - 1)),
    MAX_RETRY_DELAY_MS
  );
  return new Date(baseTime.getTime() + delayMs);
}

/**
 * Queue a notification for delivery.
 *
 * Uses idempotency to prevent duplicate notifications for the same
 * business event. If a notification with the same idempotency key
 * already exists, the existing record is returned instead of creating
 * a duplicate.
 *
 * @param {object} params - Notification parameters
 * @param {string} params.eventType - Notification event type
 * @param {string} params.recipientEmail - Recipient email address
 * @param {string} [params.recipientName] - Recipient display name
 * @param {string} params.subject - Email subject
 * @param {string} params.templateId - Template identifier
 * @param {object} [params.templateData] - Sanitized template data
 * @param {string} [params.referenceId] - Related record reference (e.g., inspection reference)
 * @param {number} [params.maxAttempts] - Maximum delivery attempts (default: 5)
 * @returns {object} Result object
 */
async function queueNotification(params) {
  const {
    eventType,
    recipientEmail,
    recipientName,
    subject,
    templateId,
    templateData,
    referenceId,
    maxAttempts = DEFAULT_MAX_ATTEMPTS
  } = params;

  const db = await getDb();
  const now = new Date();

  // Validate recipient email
  if (!recipientEmail || typeof recipientEmail !== "string") {
    return {
      success: false,
      status: 400,
      error: "Recipient email is required."
    };
  }

  // Generate idempotency key
  const idempotencyKey = generateIdempotencyKey({
    eventType,
    recipientEmail,
    referenceId
  });
  const keyHash = createHash("sha256").update(idempotencyKey).digest("hex");

  // Check for existing notification with same idempotency key
  const existing = await db.collection(OUTBOX_COLLECTION).findOne({
    keyHash
  });

  if (existing) {
    // Same event already queued - return existing record (idempotent)
    return {
      success: true,
      status: 200,
      data: {
        notificationId: existing._id.toString(),
        notificationReference: existing.notificationReference,
        idempotent: true,
        status: existing.status,
        message: "Notification already queued for this event."
      },
      message: "Notification already queued."
    };
  }

  // Create notification record
  const notificationReference = generateNotificationReference();
  const notificationDoc = {
    _id: new ObjectId(),
    notificationReference,
    eventType,
    recipientEmail,
    recipientName: recipientName || null,
    subject,
    templateId,
    templateData: templateData || null,
    status: DELIVERY_STATUS.QUEUED,
    attemptCount: 0,
    maxAttempts,
    nextRetryAt: now,
    lastAttemptAt: null,
    lastError: null,
    providerMessageId: null,
    createdAt: now,
    updatedAt: now,
    sentAt: null,
    keyHash,
    referenceId: referenceId || null
  };

  await db.collection(OUTBOX_COLLECTION).insertOne(notificationDoc);

  return {
    success: true,
    status: 201,
    data: {
      notificationId: notificationDoc._id.toString(),
      notificationReference,
      idempotent: false,
      status: DELIVERY_STATUS.QUEUED
    },
    message: "Notification queued for delivery."
  };
}

/**
 * Claim a batch of due notifications for delivery.
 *
 * Uses atomic findOneAndUpdate to claim records, preventing concurrent
 * workers from processing the same notification simultaneously.
 *
 * @param {object} params - Claim parameters
 * @param {string} params.workerId - Unique worker identifier
 * @param {number} [params.batchSize] - Maximum notifications to claim (default: 10)
 * @returns {object} { claimed: array, count: number }
 */
async function claimDueNotifications(params = {}) {
  const { workerId = `worker-${randomBytes(4).toString("hex")}`, batchSize = 10 } = params;

  const db = await getDb();
  const now = new Date();

  const claimed = [];

  // Find due notifications (queued or retry_pending, nextRetryAt <= now)
  // Use findOneAndUpdate in a loop to atomically claim each record
  for (let i = 0; i < batchSize; i++) {
    const result = await db.collection(OUTBOX_COLLECTION).findOneAndUpdate(
      {
        status: { $in: [DELIVERY_STATUS.QUEUED, DELIVERY_STATUS.RETRY_PENDING] },
        nextRetryAt: { $lte: now },
        $or: [
          { attemptCount: { $lt: "$maxAttempts" } }, // Will be replaced below
          { $expr: { $lt: ["$attemptCount", "$maxAttempts"] } }
        ]
      },
      {
        $set: {
          status: DELIVERY_STATUS.FAILED, // Temporary claim state
          updatedAt: now,
          claimedBy: workerId,
          claimedAt: now
        },
        $inc: { attemptCount: 1 }
      },
      { returnDocument: "after" }
    );

    if (!result.value) break; // No more due notifications

    claimed.push({
      notificationId: result.value._id.toString(),
      notificationReference: result.value.notificationReference,
      eventType: result.value.eventType,
      recipientEmail: result.value.recipientEmail,
      recipientName: result.value.recipientName,
      subject: result.value.subject,
      templateId: result.value.templateId,
      templateData: result.value.templateData,
      attemptCount: result.value.attemptCount,
      maxAttempts: result.value.maxAttempts,
      idempotencyKey: result.value.keyHash
    });
  }

  return { claimed, count: claimed.length };
}

/**
 * Mark a notification as successfully delivered.
 *
 * @param {string} notificationId - Notification ID
 * @param {string} providerMessageId - Provider message ID
 * @returns {object} Result object
 */
async function markDelivered(notificationId, providerMessageId) {
  let objectId;
  try {
    objectId = validateObjectId(notificationId);
  } catch (error) {
    return { success: false, status: 400, error: error.message };
  }

  const db = await getDb();
  const now = new Date();

  const result = await db.collection(OUTBOX_COLLECTION).findOneAndUpdate(
    {
      _id: objectId,
      status: { $in: [DELIVERY_STATUS.QUEUED, DELIVERY_STATUS.FAILED, DELIVERY_STATUS.RETRY_PENDING] }
    },
    {
      $set: {
        status: DELIVERY_STATUS.SENT,
        providerMessageId,
        sentAt: now,
        updatedAt: now,
        lastError: null
      },
      $unset: { claimedBy: "", claimedAt: "" }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    return {
      success: false,
      status: 404,
      error: "Notification not found or already processed."
    };
  }

  return {
    success: true,
    data: {
      notificationId: result.value._id.toString(),
      status: DELIVERY_STATUS.SENT,
      providerMessageId: result.value.providerMessageId
    },
    message: "Notification marked as delivered."
  };
}

/**
 * Mark a notification as failed with retry scheduling.
 *
 * If attempts remain, schedules a retry with exponential backoff.
 * If max attempts reached, marks as permanently_failed.
 *
 * @param {string} notificationId - Notification ID
 * @param {string} error - Sanitized error message
 * @param {string} [errorCode] - Error code (e.g., "invalid_recipient", "timeout")
 * @returns {object} Result object
 */
async function markFailed(notificationId, error, errorCode = null) {
  let objectId;
  try {
    objectId = validateObjectId(notificationId);
  } catch (err) {
    return { success: false, status: 400, error: err.message };
  }

  const db = await getDb();
  const now = new Date();

  const notification = await db.collection(OUTBOX_COLLECTION).findOne(
    { _id: objectId },
    { projection: { attemptCount: 1, maxAttempts: 1, status: 1 } }
  );

  if (!notification) {
    return {
      success: false,
      status: 404,
      error: "Notification not found."
    };
  }

  const sanitizedError = error ? String(error).substring(0, 500) : null;
  const attemptsRemaining = notification.attemptCount < notification.maxAttempts;
  const nextStatus = attemptsRemaining
    ? DELIVERY_STATUS.RETRY_PENDING
    : DELIVERY_STATUS.PERMANENTLY_FAILED;
  const nextRetryAt = attemptsRemaining
    ? calculateNextRetry(notification.attemptCount, now)
    : null;

  const result = await db.collection(OUTBOX_COLLECTION).findOneAndUpdate(
    { _id: objectId },
    {
      $set: {
        status: nextStatus,
        lastError: sanitizedError,
        lastErrorCode: errorCode,
        lastAttemptAt: now,
        updatedAt: now,
        nextRetryAt
      },
      $unset: { claimedBy: "", claimedAt: "" }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    return {
      success: false,
      status: 404,
      error: "Notification not found."
    };
  }

  return {
    success: true,
    data: {
      notificationId: result.value._id.toString(),
      status: nextStatus,
      attemptCount: result.value.attemptCount,
      maxAttempts: result.value.maxAttempts,
      nextRetryAt: result.value.nextRetryAt,
      permanentlyFailed: nextStatus === DELIVERY_STATUS.PERMANENTLY_FAILED
    },
    message: `Notification marked as ${nextStatus}.`
  };
}

/**
 * Get notification delivery status for administrative diagnostics.
 *
 * @param {object} params - Query parameters
 * @param {string} [params.notificationId] - Filter by notification ID
 * @param {string} [params.status] - Filter by delivery status
 * @param {string} [params.eventType] - Filter by event type
 * @param {string} [params.search] - Search by reference or recipient email
 * @param {number} [params.page] - Page number (1-based)
 * @param {number} [params.limit] - Items per page
 * @param {boolean} [params.maskEmails=true] - Mask recipient emails for privacy
 * @returns {object} { notifications: array, total: number, page: number, totalPages: number }
 */
async function getNotificationStatus(params = {}) {
  const {
    notificationId,
    status,
    eventType,
    search,
    page = 1,
    limit = 20,
    maskEmails = true
  } = params;

  const db = await getDb();
  const skip = (page - 1) * limit;

  const query = {};

  if (notificationId) {
    try {
      query._id = validateObjectId(notificationId);
    } catch {
      return {
        notifications: [],
        total: 0,
        page,
        totalPages: 0
      };
    }
  }

  if (status) {
    query.status = status;
  }

  if (eventType) {
    query.eventType = eventType;
  }

  // Search by notification reference or recipient email
  if (search) {
    const searchTerm = String(search).trim();
    if (searchTerm.length > 0) {
      query.$or = [
        { notificationReference: { $regex: searchTerm, $options: "i" } },
        { recipientEmail: { $regex: searchTerm, $options: "i" } }
      ];
    }
  }

  const [notifications, total] = await Promise.all([
    db.collection(OUTBOX_COLLECTION)
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .project({
        _id: 0,
        notificationReference: 1,
        eventType: 1,
        recipientEmail: 1,
        recipientName: 1,
        subject: 1,
        templateId: 1,
        status: 1,
        attemptCount: 1,
        maxAttempts: 1,
        nextRetryAt: 1,
        lastAttemptAt: 1,
        lastError: 1,
        lastErrorCode: 1,
        providerMessageId: 1,
        createdAt: 1,
        updatedAt: 1,
        sentAt: 1,
        referenceId: 1,
        retriedBy: 1,
        retriedAt: 1
      })
      .toArray(),
    db.collection(OUTBOX_COLLECTION).countDocuments(query)
  ]);

  // Optionally mask recipient emails for privacy in admin diagnostics
  const processedNotifications = notifications.map(n => {
    const item = {
      ...n,
      recipientEmail: maskEmails ? hashEmailForDisplay(n.recipientEmail) : n.recipientEmail
    };
    // Remove internal fields not needed by the dashboard
    delete item.keyHash;
    return item;
  });

  const totalPages = Math.ceil(total / limit);

  return {
    notifications: processedNotifications,
    total,
    page,
    totalPages
  };
}

/**
 * Retry a failed notification.
 *
 * Allows an administrator to manually retry a notification that has
 * permanently failed or failed. Uses an atomic conditional update to
 * prevent concurrent retries.
 *
 * @param {string} notificationId - Notification ID
 * @param {string} adminId - Administrator ID (from session)
 * @returns {object} Result object
 */
async function retryNotification(notificationId, adminId) {
  let objectId;
  try {
    objectId = validateObjectId(notificationId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const db = await getDb();
  const now = new Date();

  // Get current notification to validate retry eligibility
  const existing = await db.collection(OUTBOX_COLLECTION).findOne(
    { _id: objectId },
    { projection: { status: 1, attemptCount: 1, maxAttempts: 1, notificationReference: 1, recipientEmail: 1 } }
  );

  if (!existing) {
    return {
      success: false,
      status: 404,
      error: "Notification not found."
    };
  }

  // Only permanently_failed or failed notifications can be retried
  if (existing.status === DELIVERY_STATUS.SENT) {
    return {
      success: false,
      status: 409,
      error: "Already delivered notifications cannot be retried."
    };
  }

  if (existing.status === DELIVERY_STATUS.QUEUED || existing.status === DELIVERY_STATUS.RETRY_PENDING) {
    return {
      success: false,
      status: 409,
      error: "Notification is already queued for delivery."
    };
  }

  // Atomic conditional update: reset to queued for retry
  const result = await db.collection(OUTBOX_COLLECTION).findOneAndUpdate(
    {
      _id: objectId,
      status: { $in: [DELIVERY_STATUS.FAILED, DELIVERY_STATUS.PERMANENTLY_FAILED] }
    },
    {
      $set: {
        status: DELIVERY_STATUS.QUEUED,
        nextRetryAt: now,
        lastError: null,
        lastErrorCode: null,
        updatedAt: now,
        retriedBy: adminId,
        retriedAt: now
      },
      $unset: { claimedBy: "", claimedAt: "" }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    return {
      success: false,
      status: 409,
      error: "Notification status was modified by another operation. Please refresh and try again."
    };
  }

  // Log security event
  await logSecurityEvent(db, {
    eventType: "notification_retry",
    adminId,
    action: "notification_management",
    details: {
      notificationId: objectId.toString(),
      notificationReference: result.value.notificationReference,
      previousStatus: existing.status,
      newStatus: "queued"
    }
  });

  return {
    success: true,
    data: {
      notificationId: result.value._id.toString(),
      notificationReference: result.value.notificationReference,
      status: DELIVERY_STATUS.QUEUED,
      retriedBy: adminId
    },
    message: "Notification queued for retry."
  };
}

export {
  OUTBOX_COLLECTION,
  queueNotification,
  claimDueNotifications,
  markDelivered,
  markFailed,
  getNotificationStatus,
  generateIdempotencyKey,
  calculateNextRetry,
  validateObjectId,
  DEFAULT_MAX_ATTEMPTS,
  retryNotification
};
