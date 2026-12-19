/**
 * Customer enquiry service for Apex Properties.
 *
 * Handles the core business logic for customer enquiries and contact
 * management:
 * - Creating enquiry requests from public visitors
 * - Administrator listing, retrieval, status/priority/assignment updates
 * - Internal notes management
 * - Status transition enforcement with atomic MongoDB updates
 * - Rate limiting for public enquiry submissions
 *
 * All status transitions use atomic MongoDB conditional updates to prevent
 * race conditions when multiple administrators act on the same enquiry
 * concurrently.
 *
 * Internal notes are never exposed through public endpoints.
 */

import { ObjectId } from "mongodb";
import { getDb } from "../database/connection.mjs";
import { checkRateLimit, hashIp, logSecurityEvent } from "./submission-service.mjs";
import { randomBytes } from "node:crypto";

const ENQUIRIES_COLLECTION = "contact_messages";
const PROPERTIES_COLLECTION = "properties";
const ADMINS_COLLECTION = "admins";
const SECURITY_EVENTS_COLLECTION = "security_events";

// Rate limit configuration (read from environment)
const RATE_LIMIT_WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS || 60 * 60 * 1000); // 1 hour
const RATE_LIMIT_MAX_ENQUIRIES = Number(process.env.RATE_LIMIT_MAX_ENQUIRIES || 20); // per window

// Enquiry reference prefix
const ENQUIRY_REF_PREFIX = "APX-ENQ";

// Validation limits
const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 100;
const MESSAGE_MIN_LENGTH = 5;
const MESSAGE_MAX_LENGTH = 2000;
const SUBJECT_MAX_LENGTH = 100;
const SOURCE_MAX_LENGTH = 50;
const INTERNAL_NOTES_MAX_LENGTH = 1000;

// Valid enquiry categories
const VALID_CATEGORIES = new Set([
  "General enquiry",
  "Buying a property",
  "Renting a property",
  "Selling a property",
  "Listing a property",
  "Property management",
  "Partnership",
  "Other"
]);

// Valid status values
const VALID_STATUSES = new Set([
  "new",
  "in_progress",
  "awaiting_customer",
  "resolved",
  "closed",
  "spam"
]);

// Valid priority values
const VALID_PRIORITIES = new Set([
  "low",
  "normal",
  "high",
  "urgent"
]);

// Valid status transitions: currentStatus -> allowed actions -> resulting status
const STATUS_TRANSITIONS = {
  new: {
    set_in_progress: "in_progress",
    set_spam: "spam"
  },
  in_progress: {
    set_awaiting_customer: "awaiting_customer",
    set_resolved: "resolved"
  },
  awaiting_customer: {
    set_in_progress: "in_progress",
    set_resolved: "resolved"
  },
  resolved: {
    set_closed: "closed",
    set_in_progress: "in_progress"
  },
  closed: {},
  spam: {}
};

/**
 * Generate a unique enquiry reference in the format APX-ENQ-XXXXXXXX.
 *
 * @returns {string} Enquiry reference
 */
function generateEnquiryReference() {
  const randomPart = randomBytes(4).toString("hex").toUpperCase();
  return `${ENQUIRY_REF_PREFIX}-${randomPart}`;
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
 * Validate an email address format.
 *
 * @param {string} email - Email address to validate
 * @returns {boolean} True if valid
 */
function isValidEmail(email) {
  if (!email || typeof email !== "string") return false;
  const trimmed = email.trim().toLowerCase();
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
  return emailRegex.test(trimmed) && trimmed.length <= 254;
}

/**
 * Validate a Nigerian phone number.
 * Accepts formats: 08012345678, +2348012345678, 2348012345678
 * Normalizes to +234XXXXXXXXXX format.
 *
 * @param {string} phone - Phone number to validate
 * @returns {string|null} Normalized phone number or null if invalid
 */
function validatePhoneNumber(phone) {
  if (!phone || typeof phone !== "string") return null;

  // Remove spaces, dashes, parentheses
  const cleaned = phone.replace(/[\s\-\(\)]/g, "");

  let normalized;

  // Format: +2348012345678
  if (cleaned.startsWith("+234")) {
    normalized = cleaned;
  } else if (cleaned.startsWith("234") && cleaned.length === 13) {
    // Format: 2348012345678
    normalized = "+" + cleaned;
  } else if (cleaned.startsWith("0") && cleaned.length === 11) {
    // Format: 08012345678 -> +2348012345678
    normalized = "+234" + cleaned.substring(1);
  } else {
    return null;
  }

  // Validate: +234 followed by exactly 10 digits (total 14 chars with +)
  const phoneRegex = /^\+234[0-9]{10}$/;
  if (!phoneRegex.test(normalized)) return null;

  return normalized;
}

/**
 * Sanitize and trim a string field, enforcing length limits.
 *
 * @param {unknown} value - Raw value
 * @param {object} options - Validation options
 * @param {number} [options.minLength] - Minimum length (required)
 * @param {number} [options.maxLength] - Maximum length
 * @param {boolean} [options.required] - Whether the field is required
 * @param {string} [options.fieldName] - Field name for error messages
 * @returns {string|null} Trimmed string or null if empty optional field
 * @throws {Error} If validation fails
 */
function sanitizeString(value, options = {}) {
  const {
    minLength = 0,
    maxLength = 500,
    required = false,
    fieldName = "field"
  } = options;

  if (value === null || value === undefined) {
    if (required) {
      throw new Error(`${fieldName} is required.`);
    }
    return null;
  }

  const trimmed = String(value).trim();

  if (trimmed.length === 0) {
    if (required) {
      throw new Error(`${fieldName} is required.`);
    }
    return null;
  }

  if (trimmed.length < minLength) {
    throw new Error(`${fieldName} must be at least ${minLength} characters.`);
  }

  if (trimmed.length > maxLength) {
    throw new Error(`${fieldName} must not exceed ${maxLength} characters.`);
  }

  return trimmed;
}

/**
 * Validate and normalize a category.
 *
 * @param {string} category - Category to validate
 * @returns {string} Normalized category
 * @throws {Error} If invalid
 */
function validateCategory(category) {
  const trimmed = sanitizeString(category, {
    required: true,
    fieldName: "Enquiry category",
    maxLength: SUBJECT_MAX_LENGTH
  });

  if (!VALID_CATEGORIES.has(trimmed)) {
    throw new Error(`Invalid enquiry category: "${trimmed}".`);
  }

  return trimmed;
}

/**
 * Validate and normalize a priority.
 *
 * @param {string} priority - Priority to validate
 * @returns {string} Normalized priority
 * @throws {Error} If invalid
 */
function validatePriority(priority) {
  const trimmed = sanitizeString(priority, {
    required: true,
    fieldName: "Priority",
    maxLength: 20
  });

  if (!VALID_PRIORITIES.has(trimmed)) {
    throw new Error(`Invalid priority: "${trimmed}".`);
  }

  return trimmed;
}

/**
 * Build a history entry for enquiry status/priority changes.
 *
 * @param {string} action - Action type (created, status_changed, priority_changed, assigned, noted, followed_up)
 * @param {string|null} adminId - Administrator ID (null for visitor actions)
 * @param {string|null} previousValue - Previous value
 * @param {string|null} newValue - New value
 * @param {object} [details] - Additional details
 * @returns {object} History entry object
 */
function buildHistoryEntry(action, adminId, previousValue, newValue, details = {}) {
  return {
    action,
    adminId: adminId || null,
    previousValue,
    newValue,
    timestamp: new Date(),
    ...details
  };
}

/**
 * Create a new enquiry from a public visitor.
 *
 * Validates the property (if supplied) exists, is approved, and is published.
 * Enforces rate limiting and field validation.
 *
 * @param {object} params - Request parameters
 * @param {string} params.fullName - Customer's full name
 * @param {string} params.email - Customer's email address
 * @param {string} params.phone - Customer's phone number
 * @param {string} params.category - Enquiry category
 * @param {string} params.message - Customer's message
 * @param {string} [params.propertyId] - Optional MongoDB ObjectId string
 * @param {string} [params.source] - Optional source of enquiry
 * @param {string} params.ip - Client IP address (for rate limiting)
 * @param {string} [params.userAgent] - Client user agent
 * @returns {object} Result object
 */
async function createEnquiry(params) {
  const {
    fullName,
    email,
    phone,
    category,
    message,
    propertyId,
    source,
    ip,
    userAgent
  } = params;

  const db = await getDb();
  const now = new Date();

  // --- Step 1: Validate and normalize inputs ---

  let name;
  try {
    name = sanitizeString(fullName, {
      required: true,
      minLength: NAME_MIN_LENGTH,
      maxLength: NAME_MAX_LENGTH,
      fieldName: "Full name"
    });
  } catch (error) {
    return { success: false, status: 400, error: error.message };
  }

  let customerEmail;
  try {
    if (!isValidEmail(email)) {
      throw new Error("Invalid email address.");
    }
    customerEmail = String(email).trim().toLowerCase();
  } catch (error) {
    return { success: false, status: 400, error: error.message };
  }

  const customerPhone = validatePhoneNumber(phone);
  if (!customerPhone) {
    return {
      success: false,
      status: 400,
      error: "Invalid phone number. Use Nigerian format (e.g., 08012345678 or +2348012345678)."
    };
  }

  let enquiryCategory;
  try {
    enquiryCategory = validateCategory(category);
  } catch (error) {
    return { success: false, status: 400, error: error.message };
  }

  let customerMessage;
  try {
    customerMessage = sanitizeString(message, {
      required: true,
      minLength: MESSAGE_MIN_LENGTH,
      maxLength: MESSAGE_MAX_LENGTH,
      fieldName: "Message"
    });
  } catch (error) {
    return { success: false, status: 400, error: error.message };
  }

  let enquirySource = null;
  if (source !== undefined && source !== null && source !== "") {
    try {
      enquirySource = sanitizeString(source, {
        required: true,
        maxLength: SOURCE_MAX_LENGTH,
        fieldName: "Source"
      });
    } catch (error) {
      return { success: false, status: 400, error: error.message };
    }
  }

  // Validate property ID if supplied
  let propertyObjectId = null;
  let propertyTitle = null;
  let propertyReference = null;

  if (propertyId !== undefined && propertyId !== null && propertyId !== "") {
    try {
      propertyObjectId = validateObjectId(propertyId);
    } catch (error) {
      return { success: false, status: 400, error: error.message };
    }

    // Verify property exists, is approved, and is published
    const property = await db.collection(PROPERTIES_COLLECTION).findOne(
      { _id: propertyObjectId },
      { projection: { _id: 1, submissionReference: 1, title: 1, approvalStatus: 1, isPublished: 1 } }
    );

    if (!property) {
      return { success: false, status: 404, error: "Property not found." };
    }

    if (property.approvalStatus !== "approved") {
      return {
        success: false,
        status: 409,
        error: "Enquiries can only be associated with approved properties."
      };
    }

    if (property.isPublished !== true) {
      return {
        success: false,
        status: 409,
        error: "Enquiries can only be associated with published properties."
      };
    }

    propertyTitle = property.title;
    propertyReference = property.submissionReference;
  }

  // --- Step 2: Rate limiting (IP-based) ---

  const hashedIp = hashIp(ip);
  const rateLimitResult = await checkRateLimit(db, hashedIp, "enquiry_submission");
  if (!rateLimitResult.allowed) {
    await logSecurityEvent(db, {
      eventType: "rate_limit_exceeded",
      ip: hashedIp,
      userAgent,
      action: "enquiry_submission",
      details: {
        count: rateLimitResult.count,
        limit: RATE_LIMIT_MAX_ENQUIRIES
      }
    });

    return {
      success: false,
      status: 429,
      error: "Too many enquiries. Please try again later."
    };
  }

  // --- Step 3: Create enquiry record ---

  const enquiryRef = generateEnquiryReference();
  const enquiryDoc = {
    _id: new ObjectId(),
    enquiryReference: enquiryRef,
    customerName: name,
    customerEmail: customerEmail,
    customerPhone: customerPhone,
    category: enquiryCategory,
    message: customerMessage,
    propertyId: propertyObjectId,
    propertyTitle: propertyTitle,
    propertyReference: propertyReference,
    source: enquirySource,
    status: "new",
    priority: "normal",
    assignedAdminId: null,
    assignedAdminName: null,
    internalNotes: [],
    responseHistory: [],
    createdAt: now,
    updatedAt: now,
    resolvedAt: null,
    closedAt: null
  };

  await db.collection(ENQUIRIES_COLLECTION).insertOne(enquiryDoc);

  // Log security event
  await logSecurityEvent(db, {
    eventType: "enquiry_submitted",
    action: "enquiry_submission",
    details: {
      enquiryReference: enquiryRef,
      customerEmail: customerEmail,
      propertyId: propertyId || null
    }
  });

  return {
    success: true,
    status: 201,
    data: {
      enquiryReference: enquiryRef,
      status: "new",
      priority: "normal",
      category: enquiryCategory,
      message: "Your enquiry has been received and will be reviewed by our team."
    },
    message: "Enquiry submitted successfully."
  };
}

/**
 * Get a list of enquiries for administrator review.
 *
 * @param {object} params - Query parameters
 * @param {number} [params.page] - Page number (1-based)
 * @param {number} [params.limit] - Items per page
 * @param {object} [params.filters] - Filter criteria
 * @param {string} [params.filters.status] - Filter by status
 * @param {string} [params.filters.category] - Filter by category
 * @param {string} [params.filters.priority] - Filter by priority
 * @param {string} [params.filters.assignedAdminId] - Filter by assigned admin
 * @param {string} [params.filters.search] - Search by reference, customer name, email, phone
 * @param {string} [params.sort] - Sort field (createdAt, updatedAt)
 * @param {string} [params.sortDir] - Sort direction (asc, desc)
 * @returns {object} { enquiries: array, total: number, page: number, totalPages: number }
 */
async function getEnquiries(params = {}) {
  const {
    page = 1,
    limit = 10,
    filters = {},
    sort = "createdAt",
    sortDir = "desc"
  } = params;

  const db = await getDb();
  const skip = (page - 1) * limit;

  // Build filter query
  const query = {};

  // Status filter
  if (filters.status && VALID_STATUSES.has(filters.status)) {
    query.status = filters.status;
  }

  // Category filter
  if (filters.category && VALID_CATEGORIES.has(filters.category)) {
    query.category = filters.category;
  }

  // Priority filter
  if (filters.priority && VALID_PRIORITIES.has(filters.priority)) {
    query.priority = filters.priority;
  }

  // Assigned admin filter
  if (filters.assignedAdminId) {
    try {
      query.assignedAdminId = validateObjectId(filters.assignedAdminId);
    } catch {
      return {
        enquiries: [],
        total: 0,
        page,
        totalPages: 0
      };
    }
  }

  // Search by reference, customer name, email, phone, property reference
  if (filters.search) {
    const searchTerm = String(filters.search).trim();
    if (searchTerm.length > 0) {
      query.$or = [
        { enquiryReference: { $regex: searchTerm, $options: "i" } },
        { customerName: { $regex: searchTerm, $options: "i" } },
        { customerEmail: { $regex: searchTerm, $options: "i" } },
        { customerPhone: { $regex: searchTerm, $options: "i" } },
        { propertyReference: { $regex: searchTerm, $options: "i" } }
      ];
    }
  }

  // Build sort - whitelist allowed fields
  const sortOptions = {};
  const allowedSortFields = ["createdAt", "updatedAt"];
  const sortField = allowedSortFields.includes(sort) ? sort : "createdAt";
  const sortDirection = sortDir === "asc" ? 1 : -1;
  sortOptions[sortField] = sortDirection;

  const [enquiries, total] = await Promise.all([
    db.collection(ENQUIRIES_COLLECTION)
      .find(query)
      .sort(sortOptions)
      .skip(skip)
      .limit(limit)
      .toArray(),
    db.collection(ENQUIRIES_COLLECTION).countDocuments(query)
  ]);

  const totalPages = Math.ceil(total / limit);

  return {
    enquiries: enquiries.map(enquiry => ({
      id: enquiry._id.toString(),
      enquiryReference: enquiry.enquiryReference,
      customerName: enquiry.customerName,
      customerEmail: enquiry.customerEmail,
      customerPhone: enquiry.customerPhone,
      category: enquiry.category,
      message: enquiry.message,
      propertyId: enquiry.propertyId ? enquiry.propertyId.toString() : null,
      propertyTitle: enquiry.propertyTitle,
      propertyReference: enquiry.propertyReference,
      source: enquiry.source,
      status: enquiry.status,
      priority: enquiry.priority,
      assignedAdminId: enquiry.assignedAdminId ? enquiry.assignedAdminId.toString() : null,
      assignedAdminName: enquiry.assignedAdminName,
      internalNotes: enquiry.internalNotes || [],
      responseHistory: enquiry.responseHistory || [],
      createdAt: enquiry.createdAt,
      updatedAt: enquiry.updatedAt,
      resolvedAt: enquiry.resolvedAt,
      closedAt: enquiry.closedAt
    })),
    total,
    page,
    totalPages
  };
}

/**
 * Get a single enquiry by ID for administrator review.
 *
 * @param {string} enquiryId - MongoDB ObjectId string
 * @returns {object} Result object
 */
async function getEnquiryById(enquiryId) {
  let objectId;
  try {
    objectId = validateObjectId(enquiryId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const db = await getDb();

  const enquiry = await db.collection(ENQUIRIES_COLLECTION).findOne(
    { _id: objectId }
  );

  if (!enquiry) {
    return {
      success: false,
      status: 404,
      error: "Enquiry not found."
    };
  }

  return {
    success: true,
    data: {
      id: enquiry._id.toString(),
      enquiryReference: enquiry.enquiryReference,
      customerName: enquiry.customerName,
      customerEmail: enquiry.customerEmail,
      customerPhone: enquiry.customerPhone,
      category: enquiry.category,
      message: enquiry.message,
      propertyId: enquiry.propertyId ? enquiry.propertyId.toString() : null,
      propertyTitle: enquiry.propertyTitle,
      propertyReference: enquiry.propertyReference,
      source: enquiry.source,
      status: enquiry.status,
      priority: enquiry.priority,
      assignedAdminId: enquiry.assignedAdminId ? enquiry.assignedAdminId.toString() : null,
      assignedAdminName: enquiry.assignedAdminName,
      internalNotes: enquiry.internalNotes || [],
      responseHistory: enquiry.responseHistory || [],
      createdAt: enquiry.createdAt,
      updatedAt: enquiry.updatedAt,
      resolvedAt: enquiry.resolvedAt,
      closedAt: enquiry.closedAt
    }
  };
}

/**
 * Update enquiry status.
 *
 * @param {string} enquiryId - MongoDB ObjectId string
 * @param {string} adminId - Administrator ID (from session)
 * @param {object} options - Status update options
 * @param {string} options.newStatus - New status
 * @returns {object} Result object
 */
async function updateEnquiryStatus(enquiryId, adminId, options = {}) {
  let objectId;
  try {
    objectId = validateObjectId(enquiryId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const { newStatus } = options;

  if (!newStatus || !VALID_STATUSES.has(newStatus)) {
    return {
      success: false,
      status: 400,
      error: "Valid status is required."
    };
  }

  const now = new Date();
  const db = await getDb();

  // Get current enquiry to validate transition
  const existing = await db.collection(ENQUIRIES_COLLECTION).findOne(
    { _id: objectId },
    { projection: { status: 1, enquiryReference: 1 } }
  );

  if (!existing) {
    return {
      success: false,
      status: 404,
      error: "Enquiry not found."
    };
  }

  // Validate status transition
  const currentStatus = existing.status;
  const allowedActions = STATUS_TRANSITIONS[currentStatus];
  if (!allowedActions) {
    return {
      success: false,
      status: 409,
      error: `Cannot change status of enquiry in "${currentStatus}" status.`
    };
  }

  // Find the action that leads to the new status
  const action = Object.entries(allowedActions).find(
    ([, targetStatus]) => targetStatus === newStatus
  );

  if (!action) {
    return {
      success: false,
      status: 409,
      error: `Invalid transition from "${currentStatus}" to "${newStatus}".`
    };
  }

  const transitionAction = action[0];

  // Atomic conditional update: only succeeds if status matches current
  const result = await db.collection(ENQUIRIES_COLLECTION).findOneAndUpdate(
    {
      _id: objectId,
      status: currentStatus
    },
    {
      $set: {
        status: newStatus,
        updatedAt: now,
        ...(newStatus === "resolved" ? { resolvedAt: now } : {}),
        ...(newStatus === "closed" ? { closedAt: now } : {})
      },
      $push: {
        responseHistory: buildHistoryEntry(
          transitionAction,
          adminId,
          currentStatus,
          newStatus
        )
      }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    return {
      success: false,
      status: 409,
      error: "Enquiry status was modified by another operation. Please refresh and try again."
    };
  }

  // Log security event
  await logSecurityEvent(db, {
    eventType: "enquiry_status_changed",
    adminId,
    action: "enquiry_management",
    details: {
      enquiryId: objectId.toString(),
      enquiryReference: result.value.enquiryReference,
      previousStatus: currentStatus,
      newStatus: newStatus
    }
  });

  return {
    success: true,
    data: {
      enquiryReference: result.value.enquiryReference,
      status: newStatus,
      previousStatus: currentStatus,
      updatedBy: adminId
    },
    message: `Enquiry status updated to ${newStatus}.`
  };
}

/**
 * Update enquiry priority.
 *
 * @param {string} enquiryId - MongoDB ObjectId string
 * @param {string} adminId - Administrator ID (from session)
 * @param {object} options - Priority update options
 * @param {string} options.newPriority - New priority
 * @returns {object} Result object
 */
async function updateEnquiryPriority(enquiryId, adminId, options = {}) {
  let objectId;
  try {
    objectId = validateObjectId(enquiryId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const { newPriority } = options;

  let normalizedPriority;
  try {
    normalizedPriority = validatePriority(newPriority);
  } catch (error) {
    return { success: false, status: 400, error: error.message };
  }

  const now = new Date();
  const db = await getDb();

  const existing = await db.collection(ENQUIRIES_COLLECTION).findOne(
    { _id: objectId },
    { projection: { priority: 1, enquiryReference: 1 } }
  );

  if (!existing) {
    return {
      success: false,
      status: 404,
      error: "Enquiry not found."
    };
  }

  const result = await db.collection(ENQUIRIES_COLLECTION).findOneAndUpdate(
    {
      _id: objectId
    },
    {
      $set: {
        priority: normalizedPriority,
        updatedAt: now
      },
      $push: {
        responseHistory: buildHistoryEntry(
          "priority_changed",
          adminId,
          existing.priority,
          normalizedPriority
        )
      }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    return {
      success: false,
      status: 404,
      error: "Enquiry not found."
    };
  }

  await logSecurityEvent(db, {
    eventType: "enquiry_priority_changed",
    adminId,
    action: "enquiry_management",
    details: {
      enquiryId: objectId.toString(),
      enquiryReference: result.value.enquiryReference,
      previousPriority: existing.priority,
      newPriority: normalizedPriority
    }
  });

  return {
    success: true,
    data: {
      enquiryReference: result.value.enquiryReference,
      priority: normalizedPriority,
      previousPriority: existing.priority,
      updatedBy: adminId
    },
    message: `Enquiry priority updated to ${normalizedPriority}.`
  };
}

/**
 * Assign enquiry to an administrator.
 *
 * @param {string} enquiryId - MongoDB ObjectId string
 * @param {string} adminId - Administrator ID (from session, acting admin)
 * @param {object} options - Assignment options
 * @param {string} options.assignedAdminId - ID of admin to assign to
 * @returns {object} Result object
 */
async function assignEnquiry(enquiryId, adminId, options = {}) {
  let objectId;
  try {
    objectId = validateObjectId(enquiryId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const { assignedAdminId } = options;

  if (!assignedAdminId) {
    return {
      success: false,
      status: 400,
      error: "Assigned administrator ID is required."
    };
  }

  let assignedAdminObjectId;
  try {
    assignedAdminObjectId = validateObjectId(assignedAdminId);
  } catch (error) {
    return { success: false, status: 400, error: error.message };
  }

  const now = new Date();
  const db = await getDb();

  // Verify the assigned admin exists and is active
  const targetAdmin = await db.collection(ADMINS_COLLECTION).findOne(
    { _id: assignedAdminObjectId, isActive: true },
    { projection: { _id: 1, email: 1 } }
  );

  if (!targetAdmin) {
    return {
      success: false,
      status: 404,
      error: "Target administrator not found or inactive."
    };
  }

  const existing = await db.collection(ENQUIRIES_COLLECTION).findOne(
    { _id: objectId },
    { projection: { assignedAdminId: 1, enquiryReference: 1 } }
  );

  if (!existing) {
    return {
      success: false,
      status: 404,
      error: "Enquiry not found."
    };
  }

  const previousAdminId = existing.assignedAdminId
    ? existing.assignedAdminId.toString()
    : null;

  const result = await db.collection(ENQUIRIES_COLLECTION).findOneAndUpdate(
    {
      _id: objectId
    },
    {
      $set: {
        assignedAdminId: assignedAdminObjectId,
        assignedAdminName: targetAdmin.email,
        updatedAt: now
      },
      $push: {
        responseHistory: buildHistoryEntry(
          "assigned",
          adminId,
          previousAdminId,
          assignedAdminId,
          { assignedAdminEmail: targetAdmin.email }
        )
      }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    return {
      success: false,
      status: 404,
      error: "Enquiry not found."
    };
  }

  await logSecurityEvent(db, {
    eventType: "enquiry_assigned",
    adminId,
    action: "enquiry_management",
    details: {
      enquiryId: objectId.toString(),
      enquiryReference: result.value.enquiryReference,
      assignedAdminId: assignedAdminId,
      assignedAdminEmail: targetAdmin.email
    }
  });

  return {
    success: true,
    data: {
      enquiryReference: result.value.enquiryReference,
      assignedAdminId: assignedAdminId,
      assignedAdminName: targetAdmin.email,
      previousAdminId,
      assignedBy: adminId
    },
    message: `Enquiry assigned to ${targetAdmin.email}.`
  };
}

/**
 * Add an internal note to an enquiry.
 *
 * @param {string} enquiryId - MongoDB ObjectId string
 * @param {string} adminId - Administrator ID (from session)
 * @param {object} options - Note options
 * @param {string} options.note - Internal note text
 * @returns {object} Result object
 */
async function addEnquiryNote(enquiryId, adminId, options = {}) {
  let objectId;
  try {
    objectId = validateObjectId(enquiryId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const { note } = options;

  let sanitizedNote;
  try {
    sanitizedNote = sanitizeString(note, {
      required: true,
      maxLength: INTERNAL_NOTES_MAX_LENGTH,
      fieldName: "Internal note"
    });
  } catch (error) {
    return { success: false, status: 400, error: error.message };
  }

  const now = new Date();
  const db = await getDb();

  const existing = await db.collection(ENQUIRIES_COLLECTION).findOne(
    { _id: objectId },
    { projection: { enquiryReference: 1 } }
  );

  if (!existing) {
    return {
      success: false,
      status: 404,
      error: "Enquiry not found."
    };
  }

  const noteEntry = {
    note: sanitizedNote,
    adminId: adminId,
    timestamp: now
  };

  const result = await db.collection(ENQUIRIES_COLLECTION).findOneAndUpdate(
    {
      _id: objectId
    },
    {
      $push: {
        internalNotes: noteEntry
      },
      $set: {
        updatedAt: now
      }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    return {
      success: false,
      status: 404,
      error: "Enquiry not found."
    };
  }

  await logSecurityEvent(db, {
    eventType: "enquiry_note_added",
    adminId,
    action: "enquiry_management",
    details: {
      enquiryId: objectId.toString(),
      enquiryReference: result.value.enquiryReference
    }
  });

  return {
    success: true,
    data: {
      enquiryReference: result.value.enquiryReference,
      note: sanitizedNote,
      addedBy: adminId,
      addedAt: now
    },
    message: "Internal note added successfully."
  };
}

export {
  ENQUIRIES_COLLECTION,
  generateEnquiryReference,
  createEnquiry,
  getEnquiries,
  getEnquiryById,
  updateEnquiryStatus,
  updateEnquiryPriority,
  assignEnquiry,
  addEnquiryNote,
  validateObjectId,
  isValidEmail,
  validatePhoneNumber,
  validateCategory,
  validatePriority,
  VALID_STATUSES,
  VALID_PRIORITIES,
  VALID_CATEGORIES,
  STATUS_TRANSITIONS
};
