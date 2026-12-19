/**
 * Property moderation service for Apex Properties.
 *
 * Handles administrator property moderation operations:
 * - Retrieve property details for admin review
 * - Approve pending properties (atomically)
 * - Reject pending properties with a required reason (atomically)
 * - Maintain moderation history for every approval/rejection
 *
 * All status transitions use atomic MongoDB conditional updates to prevent
 * race conditions when multiple administrators act on the same property
 * concurrently.
 */

import { ObjectId } from "mongodb";
import { getDb } from "../database/connection.mjs";
import { logSecurityEvent } from "./submission-service.mjs";

const PROPERTIES_COLLECTION = "properties";
const SECURITY_EVENTS_COLLECTION = "security_events";

// Moderation history entry limits
const MODERATION_NOTE_MAX_LENGTH = 500;
const REJECTION_REASON_MIN_LENGTH = 10;
const REJECTION_REASON_MAX_LENGTH = 1000;

/**
 * Validate a MongoDB ObjectId string.
 *
 * @param {string} id - The ID string to validate
 * @returns {ObjectId} The parsed ObjectId
 * @throws {Error} If the ID is not a valid ObjectId
 */
function validateObjectId(id) {
  if (!id || typeof id !== "string") {
    throw new Error("Invalid property ID.");
  }
  try {
    return new ObjectId(id);
  } catch {
    throw new Error("Invalid property ID format.");
  }
}

/**
 * Sanitize and validate an optional moderation note.
 *
 * @param {unknown} note - Raw note value
 * @returns {string|null} Trimmed note or null if not provided
 * @throws {Error} If the note exceeds the maximum length
 */
function sanitizeNote(note) {
  if (note === null || note === undefined || note === "") {
    return null;
  }
  const trimmed = String(note).trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > MODERATION_NOTE_MAX_LENGTH) {
    throw new Error(
      `Moderation note must be at most ${MODERATION_NOTE_MAX_LENGTH} characters.`
    );
  }
  return trimmed;
}

/**
 * Validate a rejection reason.
 *
 * @param {unknown} reason - Raw reason value
 * @returns {string} Trimmed rejection reason
 * @throws {Error} If the reason is missing, too short, or too long
 */
function validateRejectionReason(reason) {
  if (!reason || typeof reason !== "string") {
    throw new Error("Rejection reason is required.");
  }
  const trimmed = reason.trim();
  if (trimmed.length < REJECTION_REASON_MIN_LENGTH) {
    throw new Error(
      `Rejection reason must be at least ${REJECTION_REASON_MIN_LENGTH} characters.`
    );
  }
  if (trimmed.length > REJECTION_REASON_MAX_LENGTH) {
    throw new Error(
      `Rejection reason must be at most ${REJECTION_REASON_MAX_LENGTH} characters.`
    );
  }
  return trimmed;
}

/**
 * Build a moderation history entry.
 *
 * @param {string} action - "approved" or "rejected"
 * @param {string} adminId - ID of the administrator performing the action
 * @param {string} previousStatus - Status before the action
 * @param {string} newStatus - Status after the action
 * @param {object} [options] - Optional fields
 * @param {string} [options.rejectionReason] - Rejection reason (for rejects)
 * @param {string} [options.note] - Optional administrative note
 * @returns {object} Moderation history entry
 */
function buildModerationEntry(action, adminId, previousStatus, newStatus, options = {}) {
  const entry = {
    action,
    adminId,
    timestamp: new Date(),
    previousStatus,
    newStatus
  };
  if (options.rejectionReason) {
    entry.rejectionReason = options.rejectionReason;
  }
  if (options.note) {
    entry.note = options.note;
  }
  return entry;
}

/**
 * Sanitize a property document for API response.
 * Removes internal fields that should not be exposed to administrators.
 *
 * @param {object} property - Raw property document from MongoDB
 * @returns {object} Sanitized property document
 */
function sanitizePropertyForResponse(property) {
  if (!property) return null;

  const {
    _fingerprint,
    ...sanitized
  } = property;

  return sanitized;
}

/**
 * Get a single property by ID for administrator review.
 *
 * @param {string} propertyId - MongoDB ObjectId string
 * @returns {object} { success: boolean, property?: object, error?: string, status?: number }
 */
export async function getPropertyById(propertyId) {
  let objectId;
  try {
    objectId = validateObjectId(propertyId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const db = await getDb();

  const property = await db.collection(PROPERTIES_COLLECTION).findOne(
    { _id: objectId },
    {
      projection: {
        _fingerprint: 0 // Exclude internal duplicate-detection fingerprint
      }
    }
  );

  if (!property) {
    return {
      success: false,
      status: 404,
      error: "Property not found."
    };
  }

  return {
    success: true,
    property: sanitizePropertyForResponse(property)
  };
}

/**
 * Approve a pending property.
 *
 * Uses an atomic conditional MongoDB update that only succeeds when the
 * property's current approvalStatus is "pending". This prevents race
 * conditions when multiple administrators act on the same property.
 *
 * @param {string} propertyId - MongoDB ObjectId string
 * @param {string} adminId - ID of the approving administrator (from session)
 * @param {object} [options] - Optional parameters
 * @param {string} [options.note] - Optional administrative note
 * @returns {object} Result object
 */
export async function approveProperty(propertyId, adminId, options = {}) {
  let objectId;
  try {
    objectId = validateObjectId(propertyId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const note = sanitizeNote(options.note);
  const now = new Date();
  const db = await getDb();

  // Atomic conditional update: only succeeds if property is still pending
  const result = await db.collection(PROPERTIES_COLLECTION).findOneAndUpdate(
    {
      _id: objectId,
      approvalStatus: "pending"
    },
    {
      $set: {
        approvalStatus: "approved",
        approvedAt: now,
        approvedBy: adminId,
        updatedAt: now
      },
      $push: {
        moderationHistory: buildModerationEntry(
          "approved",
          adminId,
          "pending",
          "approved",
          { note }
        )
      }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    // Property not found or not pending
    const existing = await db.collection(PROPERTIES_COLLECTION).findOne(
      { _id: objectId },
      { projection: { approvalStatus: 1 } }
    );

    if (!existing) {
      return {
        success: false,
        status: 404,
        error: "Property not found."
      };
    }

    return {
      success: false,
      status: 409,
      error: "Property is no longer pending and cannot be approved."
    };
  }

  // Log security/audit event
  await logSecurityEvent(db, {
    eventType: "property_approved",
    adminId,
    action: "property_moderation",
    details: {
      propertyId: objectId.toString(),
      submissionReference: result.value.submissionReference,
      previousStatus: "pending",
      newStatus: "approved"
    }
  });

  return {
    success: true,
    data: {
      submissionReference: result.value.submissionReference,
      approvalStatus: "approved",
      isPublished: false,
      approvedAt: result.value.approvedAt,
      approvedBy: result.value.approvedBy
    },
    message: "Property approved successfully."
  };
}

/**
 * Reject a pending property with a required reason.
 *
 * Uses an atomic conditional MongoDB update that only succeeds when the
 * property's current approvalStatus is "pending".
 *
 * @param {string} propertyId - MongoDB ObjectId string
 * @param {string} adminId - ID of the rejecting administrator (from session)
 * @param {object} params - Rejection parameters
 * @param {string} params.rejectionReason - Required rejection reason
 * @param {string} [params.note] - Optional administrative note
 * @returns {object} Result object
 */
export async function rejectProperty(propertyId, adminId, params) {
  let objectId;
  try {
    objectId = validateObjectId(propertyId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const rejectionReason = validateRejectionReason(params.rejectionReason);
  const note = sanitizeNote(params.note);
  const now = new Date();
  const db = await getDb();

  // Atomic conditional update: only succeeds if property is still pending
  const result = await db.collection(PROPERTIES_COLLECTION).findOneAndUpdate(
    {
      _id: objectId,
      approvalStatus: "pending"
    },
    {
      $set: {
        approvalStatus: "rejected",
        rejectedAt: now,
        rejectedBy: adminId,
        rejectionReason,
        updatedAt: now
      },
      $push: {
        moderationHistory: buildModerationEntry(
          "rejected",
          adminId,
          "pending",
          "rejected",
          { rejectionReason, note }
        )
      }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    // Property not found or not pending
    const existing = await db.collection(PROPERTIES_COLLECTION).findOne(
      { _id: objectId },
      { projection: { approvalStatus: 1 } }
    );

    if (!existing) {
      return {
        success: false,
        status: 404,
        error: "Property not found."
      };
    }

    return {
      success: false,
      status: 409,
      error: "Property is no longer pending and cannot be rejected."
    };
  }

  // Log security/audit event
  await logSecurityEvent(db, {
    eventType: "property_rejected",
    adminId,
    action: "property_moderation",
    details: {
      propertyId: objectId.toString(),
      submissionReference: result.value.submissionReference,
      previousStatus: "pending",
      newStatus: "rejected"
    }
  });

  return {
    success: true,
    data: {
      submissionReference: result.value.submissionReference,
      approvalStatus: "rejected",
      isPublished: false,
      rejectedAt: result.value.rejectedAt,
      rejectedBy: result.value.rejectedBy,
      rejectionReason: result.value.rejectionReason
    },
    message: "Property rejected successfully."
  };
}

/**
 * Publish an approved property.
 *
 * Uses an atomic conditional MongoDB update that only succeeds when the
 * property's current approvalStatus is "approved" and isPublished is false.
 *
 * @param {string} propertyId - MongoDB ObjectId string
 * @param {string} adminId - ID of the approving administrator (from session)
 * @param {object} [options] - Optional parameters
 * @param {string} [options.note] - Optional administrative note
 * @returns {object} Result object
 */
export async function publishProperty(propertyId, adminId, options = {}) {
  let objectId;
  try {
    objectId = validateObjectId(propertyId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const note = sanitizeNote(options.note);
  const now = new Date();
  const db = await getDb();

  // Atomic conditional update: only succeeds if property is approved and not published
  const result = await db.collection(PROPERTIES_COLLECTION).findOneAndUpdate(
    {
      _id: objectId,
      approvalStatus: "approved",
      isPublished: false
    },
    {
      $set: {
        isPublished: true,
        publishedAt: now,
        publishedBy: adminId,
        updatedAt: now
      },
      $push: {
        moderationHistory: buildModerationEntry(
          "published",
          adminId,
          "approved",
          "published",
          { note }
        )
      }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    // Property not found or not approved/unpublished
    const existing = await db.collection(PROPERTIES_COLLECTION).findOne(
      { _id: objectId },
      { projection: { approvalStatus: 1, isPublished: 1 } }
    );

    if (!existing) {
      return {
        success: false,
        status: 404,
        error: "Property not found."
      };
    }

    return {
      success: false,
      status: 409,
      error: "Property is not in an approved, unpublished state and cannot be published."
    };
  }

  // Log security/audit event
  await logSecurityEvent(db, {
    eventType: "property_published",
    adminId,
    action: "property_publication",
    details: {
      propertyId: objectId.toString(),
      submissionReference: result.value.submissionReference,
      previousStatus: "approved, unpublished",
      newStatus: "approved, published"
    }
  });

  return {
    success: true,
    data: {
      submissionReference: result.value.submissionReference,
      approvalStatus: "approved",
      isPublished: true,
      publishedAt: result.value.publishedAt,
      publishedBy: result.value.publishedBy
    },
    message: "Property published successfully."
  };
}

/**
 * Unpublish a published property.
 * Uses an atomic conditional MongoDB update that only succeeds when the
 * property's current status is approved and isPublished is true.
 *
 * @param {string} propertyId - MongoDB ObjectId string
 * @param {string} adminId - ID of the administrator (from session)
 * @param {object} [options] - Optional parameters
 * @param {string} [options.note] - Optional administrative note
 * @returns {object} Result object
 */
export async function unpublishProperty(propertyId, adminId, options = {}) {
  let objectId;
  try {
    objectId = validateObjectId(propertyId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const note = sanitizeNote(options.note);
  const now = new Date();
  const db = await getDb();

  // Atomic conditional update: only succeeds if property is approved and published
  const result = await db.collection(PROPERTIES_COLLECTION).findOneAndUpdate(
    {
      _id: objectId,
      approvalStatus: "approved",
      isPublished: true
    },
    {
      $set: {
        isPublished: false,
        unpublishedAt: now,
        unpublishedBy: adminId,
        updatedAt: now
      },
      $push: {
        moderationHistory: buildModerationEntry(
          "unpublished",
          adminId,
          "published",
          "unpublished",
          { note }
        )
      }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    // Property not found or not approved/published
    const existing = await db.collection(PROPERTIES_COLLECTION).findOne(
      { _id: objectId },
      { projection: { approvalStatus: 1, isPublished: 1 } }
    );

    if (!existing) {
      return {
        success: false,
        status: 404,
        error: "Property not found."
      };
    }

    return {
      success: false,
      status: 409,
      error: "Property is not in an approved, published state and cannot be unpublished."
    };
  }

  // Log security/audit event
  await logSecurityEvent(db, {
    eventType: "property_unpublished",
    adminId,
    action: "property_publication",
    details: {
      propertyId: objectId.toString(),
      submissionReference: result.value.submissionReference,
      previousStatus: "approved, published",
      newStatus: "approved, unpublished"
    }
  });

  return {
    success: true,
    data: {
      submissionReference: result.value.submissionReference,
      approvalStatus: "approved",
      isPublished: false,
      unpublishedAt: result.value.unpublishedAt,
      unpublishedBy: result.value.unpublishedBy
    },
    message: "Property unpublished successfully."
  };
}

/**
 * Get published properties for public listing.
 *
 * @param {object} params - Query parameters
 * @param {number} params.page - Page number (1-based)
 * @param {number} params.limit - Items per page
 * @param {object} params.filters - Filter criteria (state, purpose, propertyType, minPrice, maxPrice, minBedrooms)
 * @returns {object} { properties: array, total: number, page: number, totalPages: number }
 */
export async function getPublishedProperties({ page = 1, limit = 10, filters = {}, sort = "newest" }) {
  const db = await getDb();
  const skip = (page - 1) * limit;

  // Build filter query - only published, approved properties
  const query = {
    approvalStatus: "approved",
    isPublished: true
  };

  // Add state filter
  if (filters.state) {
    query.state = filters.state;
  }

  // Add city filter
  if (filters.city) {
    query.city = filters.city;
  }

  // Add neighbourhood filter
  if (filters.neighbourhood) {
    query.neighbourhood = filters.neighbourhood;
  }

  // Add purpose filter
  if (filters.purpose) {
    query.purpose = filters.purpose;
  }

  // Add property type filter
  if (filters.propertyType) {
    query.propertyType = filters.propertyType;
  }

  // Add price range filter
  if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
    query.askingPrice = {};
    if (filters.minPrice !== undefined) {
      query.askingPrice.$gte = filters.minPrice;
    }
    if (filters.maxPrice !== undefined) {
      query.askingPrice.$lte = filters.maxPrice;
    }
  }

  // Add min bedrooms filter
  if (filters.minBedrooms !== undefined) {
    query.bedrooms = { $gte: filters.minBedrooms };
  }

  // Build sort - whitelist allowed sort fields to prevent injection
  const sortOptions = {};
  const sortKey = String(sort || "newest");
  if (sortKey === "price_asc") {
    sortOptions.askingPrice = 1;
  } else if (sortKey === "price_desc") {
    sortOptions.askingPrice = -1;
  } else {
    // Default: newest first
    sortOptions.submittedAt = -1;
  }

  const [properties, total] = await Promise.all([
    db.collection(PROPERTIES_COLLECTION)
      .find(query)
      .sort({ submittedAt: -1 })
      .skip(skip)
      .limit(limit)
      .project({
        _id: 0,
        submissionReference: 1,
        title: 1,
        description: 1,
        propertyType: 1,
        purpose: 1,
        askingPrice: 1,
        currency: 1,
        bedrooms: 1,
        bathrooms: 1,
        areaSize: 1,
        areaUnit: 1,
        condition: 1,
        amenities: 1,
        state: 1,
        lga: 1,
        city: 1,
        neighbourhood: 1,
        fullAddress: 1,
        submittedAt: 1,
        images: 1
      })
      .toArray(),
    db.collection(PROPERTIES_COLLECTION).countDocuments(query)
  ]);

  const totalPages = Math.ceil(total / limit);

  return {
    properties,
    total,
    page,
    totalPages
  };
}

/**
 * Get a single published property by ID for public viewing.
 *
 * @param {string} propertyId - MongoDB ObjectId string
 * @returns {object} { success: boolean, property?: object, error?: string, status?: number }
 */
export async function getPublishedPropertyById(propertyId) {
  let objectId;
  try {
    objectId = validateObjectId(propertyId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const db = await getDb();

  const property = await db.collection(PROPERTIES_COLLECTION).findOne(
    { _id: objectId, approvalStatus: "approved", isPublished: true },
    {
      projection: {
        _fingerprint: 0,
        _id: 0,
        submissionReference: 1,
        title: 1,
        description: 1,
        propertyType: 1,
        purpose: 1,
        askingPrice: 1,
        currency: 1,
        bedrooms: 1,
        bathrooms: 1,
        toilets: 1,
        areaSize: 1,
        areaUnit: 1,
        condition: 1,
        amenities: 1,
        state: 1,
        lga: 1,
        city: 1,
        neighbourhood: 1,
        fullAddress: 1,
        submittedAt: 1,
        images: 1
      }
    }
  );

  if (!property) {
    return {
      success: false,
      status: 404,
      error: "Property not found or not published."
    };
  }

  return {
    success: true,
    property: sanitizePropertyForResponse(property)
  };
}

export {
  PROPERTIES_COLLECTION,
  SECURITY_EVENTS_COLLECTION,
  validateObjectId,
  sanitizePropertyForResponse
};
