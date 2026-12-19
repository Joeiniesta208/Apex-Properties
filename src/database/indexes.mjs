/**
 * Database index initialization module for Apex Properties.
 *
 * Creates all required indexes for the property submission system.
 * Index creation is idempotent: safe to execute more than once.
 * No collections or indexes are dropped automatically.
 *
 * Collections and indexes:
 *   - properties: submissionReference (unique), approvalStatus + submittedAt,
 *     normalized duplicate-detection fields
 *   - idempotency_records: keyHash (unique), expiresAt (TTL)
 *   - rate_limit_records: identifier + window (unique), expiresAt (TTL)
 *   - security_events: ip + createdAt (for abuse pattern queries)
 */

const PROPERTIES_COLLECTION = "properties";
const IDEMPOTENCY_COLLECTION = "idempotency_records";
const RATE_LIMIT_COLLECTION = "rate_limit_records";
const SECURITY_EVENTS_COLLECTION = "security_events";
const UPLOAD_RECORDS_COLLECTION = "upload_records";
const INSPECTIONS_COLLECTION = "inspections";
const ENQUIRIES_COLLECTION = "contact_messages";
const NOTIFICATION_OUTBOX_COLLECTION = "notification_outbox";
const LOGIN_ATTEMPTS_COLLECTION = "login_attempts";

/**
 * Ensure all required indexes exist on the relevant collections.
 *
 * @param {import('mongodb').Db} db - MongoDB database instance
 * @returns {Promise<void>}
 */
export async function ensurePropertyIndexes(db) {
  // --- properties collection ---

  // Unique index on submissionReference (prevents duplicate submission records)
  await db.collection(PROPERTIES_COLLECTION).createIndex(
    { submissionReference: 1 },
    { unique: true, name: "properties_submission_reference_unique" }
  );

  // Compound index for admin pending queries: status + submittedAt (newest first)
  await db.collection(PROPERTIES_COLLECTION).createIndex(
    { approvalStatus: 1, submittedAt: -1 },
    { name: "properties_status_submitted_index" }
  );

  // Index on isPublished + approvalStatus for public listing queries
  await db.collection(PROPERTIES_COLLECTION).createIndex(
    { isPublished: 1, approvalStatus: 1 },
    { name: "properties_publish_status_index" }
  );

  // Index on submitter email for duplicate detection queries
  await db.collection(PROPERTIES_COLLECTION).createIndex(
    { sellerEmail: 1, submittedAt: -1 },
    { name: "properties_submitter_email_index" }
  );

  // Index on state for location-based filtering
  await db.collection(PROPERTIES_COLLECTION).createIndex(
    { state: 1, approvalStatus: 1 },
    { name: "properties_state_status_index" }
  );

  // Index on approvalStatus + isPublished + submittedAt for public listing queries
  await db.collection(PROPERTIES_COLLECTION).createIndex(
    { isPublished: 1, approvalStatus: 1, submittedAt: -1 },
    { name: "properties_published_status_submitted_index" }
  );

  // Index on approvalStatus + updatedAt for moderation queries (newest moderation activity first)
  await db.collection(PROPERTIES_COLLECTION).createIndex(
    { approvalStatus: 1, updatedAt: -1 },
    { name: "properties_status_updated_index" }
  );

  // --- idempotency_records collection ---

  // Unique index on keyHash (prevents duplicate idempotency keys)
  await db.collection(IDEMPOTENCY_COLLECTION).createIndex(
    { keyHash: 1 },
    { unique: true, name: "idempotency_key_hash_unique" }
  );

  // TTL index on expiresAt (automatically removes expired idempotency records)
  await db.collection(IDEMPOTENCY_COLLECTION).createIndex(
    { expiresAt: 1 },
    { expireAfterSeconds: 0, name: "idempotency_expires_at_ttl" }
  );

  // --- rate_limit_records collection ---

  // Compound unique index on identifier + window start
  await db.collection(RATE_LIMIT_COLLECTION).createIndex(
    { identifier: 1, windowStart: 1 },
    { unique: true, name: "rate_limit_identifier_window_unique" }
  );

  // TTL index on expiresAt (automatically removes expired rate limit records)
  await db.collection(RATE_LIMIT_COLLECTION).createIndex(
    { expiresAt: 1 },
    { expireAfterSeconds: 0, name: "rate_limit_expires_at_ttl" }
  );

  // --- security_events collection ---

  // Index on IP + createdAt for abuse pattern queries
  await db.collection(SECURITY_EVENTS_COLLECTION).createIndex(
    { ip: 1, createdAt: -1 },
    { name: "security_events_ip_created_index" }
  );

  // TTL index on expiresAt (automatically removes old security events)
  await db.collection(SECURITY_EVENTS_COLLECTION).createIndex(
    { expiresAt: 1 },
    { expireAfterSeconds: 0, name: "security_events_expires_at_ttl" }
  );

  // --- login_attempts collection ---

  // Unique index on emailHash (prevents duplicate tracking records per email)
  await db.collection(LOGIN_ATTEMPTS_COLLECTION).createIndex(
    { emailHash: 1 },
    { unique: true, name: "login_attempts_email_hash_unique" }
  );

  // TTL index on expiresAt (automatically removes expired login attempt records)
  await db.collection(LOGIN_ATTEMPTS_COLLECTION).createIndex(
    { expiresAt: 1 },
    { expireAfterSeconds: 0, name: "login_attempts_expires_at_ttl" }
  );

  // Index on attempts + updatedAt (for identifying high-frequency attackers)
  await db.collection(LOGIN_ATTEMPTS_COLLECTION).createIndex(
    { attempts: 1, updatedAt: -1 },
    { name: "login_attempts_attempts_updated_index" }
  );

  // --- upload_records collection ---

  // Unique index on publicId (prevents duplicate upload records)
  await db.collection(UPLOAD_RECORDS_COLLECTION).createIndex(
    { publicId: 1 },
    { unique: true, name: "upload_records_public_id_unique" }
  );

  // TTL index on expiresAt (automatically removes expired upload records)
  await db.collection(UPLOAD_RECORDS_COLLECTION).createIndex(
    { expiresAt: 1 },
    { expireAfterSeconds: 0, name: "upload_records_expires_at_ttl" }
  );

  // Index on attached status for finding unattached uploads
  await db.collection(UPLOAD_RECORDS_COLLECTION).createIndex(
    { attached: 1, expiresAt: 1 },
    { name: "upload_records_attached_expires_index" }
  );

  // --- inspections collection ---

  // Unique index on inspectionReference (prevents duplicate inspection records)
  await db.collection(INSPECTIONS_COLLECTION).createIndex(
    { inspectionReference: 1 },
    { unique: true, name: "inspections_reference_unique" }
  );

  // Compound index on propertyId + createdAt (for property-specific queries)
  await db.collection(INSPECTIONS_COLLECTION).createIndex(
    { propertyId: 1, createdAt: -1 },
    { name: "inspections_property_created_index" }
  );

  // Compound index on status + createdAt (for status-based admin queries)
  await db.collection(INSPECTIONS_COLLECTION).createIndex(
    { status: 1, createdAt: -1 },
    { name: "inspections_status_created_index" }
  );

  // Index on preferredDateUtc (for scheduling and date-based queries)
  await db.collection(INSPECTIONS_COLLECTION).createIndex(
    { preferredDateUtc: 1 },
    { name: "inspections_preferred_date_index" }
  );

  // Index on confirmedDateUtc (for confirmed appointment queries)
  await db.collection(INSPECTIONS_COLLECTION).createIndex(
    { confirmedDateUtc: 1 },
    { name: "inspections_confirmed_date_index" }
  );

  // --- contact_messages collection ---

  // Unique index on enquiryReference (prevents duplicate enquiry records)
  await db.collection(ENQUIRIES_COLLECTION).createIndex(
    { enquiryReference: 1 },
    { unique: true, name: "enquiries_reference_unique" }
  );

  // Compound index on status + createdAt (for status-based admin queries)
  await db.collection(ENQUIRIES_COLLECTION).createIndex(
    { status: 1, createdAt: -1 },
    { name: "enquiries_status_created_index" }
  );

  // Compound index on priority + createdAt (for priority-based admin queries)
  await db.collection(ENQUIRIES_COLLECTION).createIndex(
    { priority: 1, createdAt: -1 },
    { name: "enquiries_priority_created_index" }
  );

  // Index on customerEmail + createdAt (for customer-specific queries)
  await db.collection(ENQUIRIES_COLLECTION).createIndex(
    { customerEmail: 1, createdAt: -1 },
    { name: "enquiries_email_created_index" }
  );

  // Compound index on assignedAdminId + status (for admin workload queries)
  await db.collection(ENQUIRIES_COLLECTION).createIndex(
    { assignedAdminId: 1, status: 1 },
    { name: "enquiries_assigned_status_index" }
  );

  // Index on propertyId + createdAt (for property-specific enquiry queries)
  await db.collection(ENQUIRIES_COLLECTION).createIndex(
    { propertyId: 1, createdAt: -1 },
    { name: "enquiries_property_created_index" }
  );

  // --- notification_outbox collection ---

  // Unique index on idempotency key hash (prevents duplicate notifications)
  await db.collection(NOTIFICATION_OUTBOX_COLLECTION).createIndex(
    { keyHash: 1 },
    { unique: true, name: "notification_outbox_idempotency_unique" }
  );

  // Compound index on status + nextRetryAt (for worker claiming due notifications)
  await db.collection(NOTIFICATION_OUTBOX_COLLECTION).createIndex(
    { status: 1, nextRetryAt: 1 },
    { name: "notification_outbox_status_retry_index" }
  );

  // Index on createdAt (for chronological queries)
  await db.collection(NOTIFICATION_OUTBOX_COLLECTION).createIndex(
    { createdAt: -1 },
    { name: "notification_outbox_created_index" }
  );

  // Index on eventType + createdAt (for event-type queries)
  await db.collection(NOTIFICATION_OUTBOX_COLLECTION).createIndex(
    { eventType: 1, createdAt: -1 },
    { name: "notification_outbox_event_created_index" }
  );
}

export {
  PROPERTIES_COLLECTION,
  IDEMPOTENCY_COLLECTION,
  RATE_LIMIT_COLLECTION,
  SECURITY_EVENTS_COLLECTION,
  UPLOAD_RECORDS_COLLECTION,
  INSPECTIONS_COLLECTION,
  ENQUIRIES_COLLECTION,
  NOTIFICATION_OUTBOX_COLLECTION,
  LOGIN_ATTEMPTS_COLLECTION
};
