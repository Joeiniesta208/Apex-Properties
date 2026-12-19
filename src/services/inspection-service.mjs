/**
 * Property inspection booking service for Apex Properties.
 *
 * Handles the core business logic for property inspection requests:
 * - Creating inspection requests from public visitors
 * - Administrator confirmation, rescheduling, cancellation, and completion
 * - Status transition enforcement with atomic MongoDB updates
 * - Rate limiting for public inspection requests
 *
 * All status transitions use atomic MongoDB conditional updates to prevent
 * race conditions when multiple administrators act on the same inspection
 * concurrently.
 *
 * Timezone: All dates are stored in UTC. Visitor-facing times are in
 * West Africa Time (WAT, UTC+1). Conversion is handled at the API boundary.
 */

import { ObjectId } from "mongodb";
import { getDb } from "../database/connection.mjs";
import { checkRateLimit, hashIp, logSecurityEvent } from "./submission-service.mjs";
import { randomBytes } from "node:crypto";

const INSPECTIONS_COLLECTION = "inspections";
const PROPERTIES_COLLECTION = "properties";
const SECURITY_EVENTS_COLLECTION = "security_events";

// Rate limit configuration (read from environment)
const RATE_LIMIT_WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS || 60 * 60 * 1000); // 1 hour
const RATE_LIMIT_MAX_INSPECTIONS = Number(process.env.RATE_LIMIT_MAX_INSPECTIONS || 10); // per window

// Inspection reference prefix
const INSPECTION_REF_PREFIX = "APX-INS";

// Validation limits
const MESSAGE_MAX_LENGTH = 1000;
const MIN_ADVANCE_NOTICE_HOURS = 2; // Minimum 2 hours advance notice
const MAX_ADVANCE_NOTICE_DAYS = 90; // Maximum 90 days advance notice

// Valid status values
const VALID_STATUSES = new Set([
  "pending",
  "confirmed",
  "rescheduled",
  "completed",
  "cancelled"
]);

// Valid status transitions: currentStatus -> allowed actions -> resulting status
const STATUS_TRANSITIONS = {
  pending: {
    confirm: "confirmed",
    cancel: "cancelled"
  },
  confirmed: {
    reschedule: "rescheduled",
    complete: "completed",
    cancel: "cancelled"
  },
  rescheduled: {
    confirm: "confirmed",
    reschedule: "rescheduled",
    cancel: "cancelled"
  },
  completed: {},
  cancelled: {}
};

/**
 * Generate a unique inspection reference in the format APX-INS-XXXXXXXX.
 *
 * @returns {string} Inspection reference
 */
function generateInspectionReference() {
  const randomPart = randomBytes(4).toString("hex").toUpperCase();
  return `${INSPECTION_REF_PREFIX}-${randomPart}`;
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
 * Sanitize and validate an optional message.
 *
 * @param {unknown} message - Raw message value
 * @returns {string|null} Trimmed message or null if not provided
 * @throws {Error} If the message exceeds the maximum length
 */
function sanitizeMessage(message) {
  if (message === null || message === undefined || message === "") {
    return null;
  }
  const trimmed = String(message).trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > MESSAGE_MAX_LENGTH) {
    throw new Error(`Message must not exceed ${MESSAGE_MAX_LENGTH} characters.`);
  }
  return trimmed;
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
 * Parse a WAT (UTC+1) date/time string into a UTC Date.
 *
 * Accepts:
 *   - date string: "YYYY-MM-DD"
 *   - time string: "HH:MM" (24-hour)
 *
 * The input is interpreted as WAT (UTC+1) and converted to UTC for storage.
 *
 * @param {string} dateStr - Date string in YYYY-MM-DD format
 * @param {string} timeStr - Time string in HH:MM format
 * @returns {Date} UTC Date object
 * @throws {Error} If the date/time is invalid
 */
function parseWatDateTime(dateStr, timeStr) {
  if (!dateStr || !timeStr) {
    throw new Error("Date and time are required.");
  }

  const dateMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dateMatch) {
    throw new Error("Invalid date format. Use YYYY-MM-DD.");
  }

  const timeMatch = timeStr.match(/^(\d{2}):(\d{2})$/);
  if (!timeMatch) {
    throw new Error("Invalid time format. Use HH:MM.");
  }

  const year = parseInt(dateMatch[1], 10);
  const month = parseInt(dateMatch[2], 10); // 1-12
  const day = parseInt(dateMatch[3], 10);
  const hours = parseInt(timeMatch[1], 10);
  const minutes = parseInt(timeMatch[2], 10);

  if (month < 1 || month > 12) throw new Error("Invalid month.");
  if (day < 1 || day > 31) throw new Error("Invalid day.");
  if (hours < 0 || hours > 23) throw new Error("Invalid hour.");
  if (minutes < 0 || minutes > 59) throw new Error("Invalid minute.");

  // Construct date in WAT (UTC+1): create a Date assuming local is WAT,
  // then convert to UTC. Since we don't know the server timezone, we manually
  // apply the offset: WAT = UTC+1, so UTC = WAT - 1 hour.
  const watDate = new Date(Date.UTC(year, month - 1, day, hours, minutes, 0, 0));
  // Subtract 1 hour to convert WAT to UTC
  const utcDate = new Date(watDate.getTime() - 1 * 60 * 60 * 1000);

  // Validate that the constructed date matches the input (catch invalid dates like Feb 30)
  const checkYear = utcDate.getUTCFullYear();
  const checkMonth = utcDate.getUTCMonth() + 1;
  const checkDay = utcDate.getUTCDate();

  // Allow for the UTC subtraction to roll back to previous day
  // Reconstruct in WAT to verify
  const watCheck = new Date(utcDate.getTime() + 1 * 60 * 60 * 1000);
  if (watCheck.getUTCFullYear() !== year ||
      watCheck.getUTCMonth() + 1 !== month ||
      watCheck.getUTCDate() !== day ||
      watCheck.getUTCHours() !== hours ||
      watCheck.getUTCMinutes() !== minutes) {
    throw new Error("Invalid date or time.");
  }

  return utcDate;
}

/**
 * Format a UTC Date to a WAT date string (YYYY-MM-DD).
 *
 * @param {Date} date - UTC Date
 * @returns {string} Date string in YYYY-MM-DD format (WAT)
 */
function formatWatDate(date) {
  const watDate = new Date(date.getTime() + 1 * 60 * 60 * 1000);
  return watDate.toISOString().split("T")[0];
}

/**
 * Format a UTC Date to a WAT time string (HH:MM).
 *
 * @param {Date} date - UTC Date
 * @returns {string} Time string in HH:MM format (WAT)
 */
function formatWatTime(date) {
  const watDate = new Date(date.getTime() + 1 * 60 * 60 * 1000);
  const hours = String(watDate.getUTCHours()).padStart(2, "0");
  const minutes = String(watDate.getUTCMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

/**
 * Validate preferred inspection date/time against business rules.
 *
 * @param {Date} preferredDateUtc - Preferred date/time in UTC
 * @returns {object} { valid: boolean, error?: string }
 */
function validatePreferredDateTime(preferredDateUtc) {
  const now = new Date();
  const minNotice = new Date(now.getTime() + MIN_ADVANCE_NOTICE_HOURS * 60 * 60 * 1000);
  const maxNotice = new Date(now.getTime() + MAX_ADVANCE_NOTICE_DAYS * 24 * 60 * 60 * 1000);

  // Reject past dates
  if (preferredDateUtc <= now) {
    return { valid: false, error: "Preferred date and time must be in the future." };
  }

  // Enforce minimum advance notice
  if (preferredDateUtc < minNotice) {
    return {
      valid: false,
      error: `Inspection must be scheduled at least ${MIN_ADVANCE_NOTICE_HOURS} hours in advance.`
    };
  }

  // Enforce maximum advance notice
  if (preferredDateUtc > maxNotice) {
    return {
      valid: false,
      error: `Inspection cannot be scheduled more than ${MAX_ADVANCE_NOTICE_DAYS} days in advance.`
    };
  }

  return { valid: true };
}

/**
 * Build a history entry for inspection status changes.
 *
 * @param {string} action - Action type (created, confirmed, rescheduled, cancelled, completed)
 * @param {string|null} adminId - Administrator ID (null for visitor actions)
 * @param {string|null} previousStatus - Previous status
 * @param {string|null} newStatus - New status
 * @param {object} [details] - Additional details
 * @returns {object} History entry object
 */
function buildHistoryEntry(action, adminId, previousStatus, newStatus, details = {}) {
  return {
    action,
    adminId: adminId || null,
    previousStatus,
    newStatus,
    timestamp: new Date(),
    ...details
  };
}

/**
 * Build a rescheduling history entry.
 *
 * @param {string|null} adminId - Administrator ID
 * @param {string|null} previousDateUtc - Previous preferred/confirmed date (UTC)
 * @param {string|null} previousTimeUtc - Previous preferred/confirmed time (UTC)
 * @param {string|null} newDateUtc - New preferred/confirmed date (UTC)
 * @param {string|null} newTimeUtc - New preferred/confirmed time (UTC)
 * @returns {object} Rescheduling history entry
 */
function buildRescheduleEntry(adminId, previousDateUtc, previousTimeUtc, newDateUtc, newTimeUtc) {
  return {
    action: "rescheduled",
    adminId: adminId || null,
    previousStatus: null,
    newStatus: null,
    timestamp: new Date(),
    previousPreferredDate: previousDateUtc,
    previousPreferredTime: previousTimeUtc,
    newPreferredDate: newDateUtc,
    newPreferredTime: newTimeUtc
  };
}

/**
 * Create a new inspection request from a public visitor.
 *
 * Validates the property exists, is approved, and is published.
 * Enforces rate limiting and date/time validation.
 *
 * @param {object} params - Request parameters
 * @param {string} params.propertyId - MongoDB ObjectId string
 * @param {string} params.visitorName - Visitor's full name
 * @param {string} params.visitorEmail - Visitor's email address
 * @param {string} params.visitorPhone - Visitor's phone number
 * @param {string} params.preferredDate - Preferred date (YYYY-MM-DD, WAT)
 * @param {string} params.preferredTime - Preferred time (HH:MM, WAT)
 * @param {string} [params.alternativeDate] - Alternative date (YYYY-MM-DD, WAT)
 * @param {string} [params.message] - Optional visitor message
 * @param {string} params.ip - Client IP address (for rate limiting)
 * @param {string} [params.userAgent] - Client user agent
 * @returns {object} Result object
 */
async function createInspectionRequest(params) {
  const {
    propertyId,
    visitorName,
    visitorEmail,
    visitorPhone,
    preferredDate,
    preferredTime,
    alternativeDate,
    message,
    ip,
    userAgent
  } = params;

  const db = await getDb();
  const now = new Date();

  // --- Step 1: Validate and normalize inputs ---

  // Trim and validate visitor name
  const name = String(visitorName || "").trim();
  if (!name || name.length < 2 || name.length > 100) {
    return {
      success: false,
      status: 400,
      error: "Full name is required (2-100 characters)."
    };
  }

  // Validate email
  if (!isValidEmail(visitorEmail)) {
    return {
      success: false,
      status: 400,
      error: "Invalid email address."
    };
  }
  const email = String(visitorEmail).trim().toLowerCase();

  // Validate phone
  const phone = validatePhoneNumber(visitorPhone);
  if (!phone) {
    return {
      success: false,
      status: 400,
      error: "Invalid phone number. Use Nigerian format (e.g., 08012345678 or +2348012345678)."
    };
  }

  // Parse preferred date/time (WAT -> UTC)
  let preferredDateUtc;
  try {
    preferredDateUtc = parseWatDateTime(preferredDate, preferredTime);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  // Validate preferred date/time against business rules
  const dateValidation = validatePreferredDateTime(preferredDateUtc);
  if (!dateValidation.valid) {
    return {
      success: false,
      status: 400,
      error: dateValidation.error
    };
  }

  // Parse alternative date if provided
  let alternativeDateUtc = null;
  if (alternativeDate) {
    // Alternative date only (no time - defaults to same time as preferred)
    try {
      alternativeDateUtc = parseWatDateTime(alternativeDate, preferredTime);
    } catch (error) {
      return {
        success: false,
        status: 400,
        error: "Invalid alternative date: " + error.message
      };
    }
    const altValidation = validatePreferredDateTime(alternativeDateUtc);
    if (!altValidation.valid) {
      return {
        success: false,
        status: 400,
        error: "Alternative date: " + altValidation.error
      };
    }
  }

  // Sanitize message
  let visitorMessage = null;
  try {
    visitorMessage = sanitizeMessage(message);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  // --- Step 2: Validate property exists, is approved, and is published ---

  let propertyObjectId;
  try {
    propertyObjectId = validateObjectId(propertyId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const property = await db.collection(PROPERTIES_COLLECTION).findOne(
    { _id: propertyObjectId },
    { projection: { _id: 1, submissionReference: 1, title: 1, state: 1, city: 1, neighbourhood: 1, approvalStatus: 1, isPublished: 1 } }
  );

  if (!property) {
    return {
      success: false,
      status: 404,
      error: "Property not found."
    };
  }

  if (property.approvalStatus !== "approved") {
    return {
      success: false,
      status: 409,
      error: "Inspection requests are only available for approved properties."
    };
  }

  if (property.isPublished !== true) {
    return {
      success: false,
      status: 409,
      error: "Inspection requests are only available for published properties."
    };
  }

  // --- Step 3: Rate limiting (IP-based) ---

  const hashedIp = hashIp(ip);
  const rateLimitResult = await checkRateLimit(db, hashedIp, "inspection_request");
  if (!rateLimitResult.allowed) {
    await logSecurityEvent(db, {
      eventType: "rate_limit_exceeded",
      ip: hashedIp,
      userAgent,
      action: "inspection_request",
      details: {
        count: rateLimitResult.count,
        limit: RATE_LIMIT_MAX_INSPECTIONS,
        propertyId: propertyId
      }
    });

    return {
      success: false,
      status: 429,
      error: "Too many inspection requests. Please try again later."
    };
  }

  // --- Step 4: Create inspection record ---

  const inspectionRef = generateInspectionReference();
  const inspectionDoc = {
    _id: new ObjectId(),
    inspectionReference: inspectionRef,
    propertyId: propertyObjectId,
    propertyTitle: property.title,
    propertyLocation: [
      property.neighbourhood,
      property.city,
      property.state
    ].filter(Boolean).join(", "),
    propertyState: property.state || null,
    propertyCity: property.city || null,
    propertyNeighbourhood: property.neighbourhood || null,
    visitorName: name,
    visitorEmail: email,
    visitorPhone: phone,
    preferredDateUtc: preferredDateUtc,
    preferredTimeWat: formatWatTime(preferredDateUtc),
    alternativeDateUtc: alternativeDateUtc,
    visitorMessage: visitorMessage,
    status: "pending",
    adminNotes: null,
    confirmedDateUtc: null,
    confirmedTimeWat: null,
    rescheduleHistory: [],
    createdAt: now,
    updatedAt: now,
    cancelledAt: null,
    completedAt: null,
    adminId: null
  };

  await db.collection(INSPECTIONS_COLLECTION).insertOne(inspectionDoc);

  // Log security event
  await logSecurityEvent(db, {
    eventType: "inspection_requested",
    action: "inspection_request",
    details: {
      inspectionReference: inspectionRef,
      propertyId: propertyId,
      visitorEmail: email
    }
  });

  return {
    success: true,
    status: 201,
    data: {
      inspectionReference: inspectionRef,
      status: "pending",
      propertyTitle: property.title,
      propertyLocation: inspectionDoc.propertyLocation,
      preferredDate: formatWatDate(preferredDateUtc),
      preferredTime: formatWatTime(preferredDateUtc),
      message: "Inspection request received. Awaiting administrator confirmation."
    },
    message: "Inspection request submitted successfully. It is awaiting administrator confirmation."
  };
}

/**
 * Get a list of inspections for administrator review.
 *
 * @param {object} params - Query parameters
 * @param {string} [params.adminId] - Administrator ID (from session)
 * @param {number} [params.page] - Page number (1-based)
 * @param {number} [params.limit] - Items per page
 * @param {object} [params.filters] - Filter criteria
 * @param {string} [params.filters.status] - Filter by status
 * @param {string} [params.filters.propertyId] - Filter by property ID
 * @param {string} [params.filters.search] - Search by reference, visitor name, or email
 * @param {string} [params.sort] - Sort field (requestedAt, preferredDateUtc, confirmedDateUtc)
 * @param {string} [params.sortDir] - Sort direction (asc, desc)
 * @returns {object} { inspections: array, total: number, page: number, totalPages: number }
 */
async function getInspections(params = {}) {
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

  // Property ID filter
  if (filters.propertyId) {
    try {
      query.propertyId = validateObjectId(filters.propertyId);
    } catch {
      // Invalid property ID - return empty results
      return {
        inspections: [],
        total: 0,
        page,
        totalPages: 0
      };
    }
  }

  // Search by reference, visitor name, or email
  if (filters.search) {
    const searchTerm = String(filters.search).trim();
    if (searchTerm.length > 0) {
      query.$or = [
        { inspectionReference: { $regex: searchTerm, $options: "i" } },
        { visitorName: { $regex: searchTerm, $options: "i" } },
        { visitorEmail: { $regex: searchTerm, $options: "i" } }
      ];
    }
  }

  // Build sort - whitelist allowed fields
  const sortOptions = {};
  const allowedSortFields = ["createdAt", "preferredDateUtc", "confirmedDateUtc", "updatedAt"];
  const sortField = allowedSortFields.includes(sort) ? sort : "createdAt";
  const sortDirection = sortDir === "asc" ? 1 : -1;
  sortOptions[sortField] = sortDirection;

  const [inspections, total] = await Promise.all([
    db.collection(INSPECTIONS_COLLECTION)
      .find(query)
      .sort(sortOptions)
      .skip(skip)
      .limit(limit)
      .toArray(),
    db.collection(INSPECTIONS_COLLECTION).countDocuments(query)
  ]);

  const totalPages = Math.ceil(total / limit);

  return {
    inspections: inspections.map(inspection => ({
      id: inspection._id.toString(),
      inspectionReference: inspection.inspectionReference,
      propertyId: inspection.propertyId.toString(),
      propertyTitle: inspection.propertyTitle,
      propertyLocation: inspection.propertyLocation,
      visitorName: inspection.visitorName,
      visitorEmail: inspection.visitorEmail,
      visitorPhone: inspection.visitorPhone,
      preferredDate: formatWatDate(inspection.preferredDateUtc),
      preferredTime: formatWatTime(inspection.preferredDateUtc),
      alternativeDate: inspection.alternativeDateUtc ? formatWatDate(inspection.alternativeDateUtc) : null,
      visitorMessage: inspection.visitorMessage,
      status: inspection.status,
      adminNotes: inspection.adminNotes,
      confirmedDate: inspection.confirmedDateUtc ? formatWatDate(inspection.confirmedDateUtc) : null,
      confirmedTime: inspection.confirmedTimeWat,
      rescheduleHistory: inspection.rescheduleHistory || [],
      createdAt: inspection.createdAt,
      updatedAt: inspection.updatedAt,
      cancelledAt: inspection.cancelledAt,
      completedAt: inspection.completedAt,
      adminId: inspection.adminId ? inspection.adminId.toString() : null
    })),
    total,
    page,
    totalPages
  };
}

/**
 * Get a single inspection by ID for administrator review.
 *
 * @param {string} inspectionId - MongoDB ObjectId string
 * @param {string} [adminId] - Administrator ID (from session, for audit)
 * @returns {object} Result object
 */
async function getInspectionById(inspectionId, adminId) {
  let objectId;
  try {
    objectId = validateObjectId(inspectionId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const db = await getDb();

  const inspection = await db.collection(INSPECTIONS_COLLECTION).findOne(
    { _id: objectId },
    { projection: { visitorPhone: 1, visitorEmail: 1, visitorName: 1 } }
  );

  if (!inspection) {
    return {
      success: false,
      status: 404,
      error: "Inspection request not found."
    };
  }

  return {
    success: true,
    data: {
      id: inspection._id.toString(),
      inspectionReference: inspection.inspectionReference,
      propertyId: inspection.propertyId.toString(),
      propertyTitle: inspection.propertyTitle,
      propertyLocation: inspection.propertyLocation,
      visitorName: inspection.visitorName,
      visitorEmail: inspection.visitorEmail,
      visitorPhone: inspection.visitorPhone,
      preferredDate: formatWatDate(inspection.preferredDateUtc),
      preferredTime: formatWatTime(inspection.preferredDateUtc),
      alternativeDate: inspection.alternativeDateUtc ? formatWatDate(inspection.alternativeDateUtc) : null,
      visitorMessage: inspection.visitorMessage,
      status: inspection.status,
      adminNotes: inspection.adminNotes,
      confirmedDate: inspection.confirmedDateUtc ? formatWatDate(inspection.confirmedDateUtc) : null,
      confirmedTime: inspection.confirmedTimeWat,
      rescheduleHistory: inspection.rescheduleHistory || [],
      createdAt: inspection.createdAt,
      updatedAt: inspection.updatedAt,
      cancelledAt: inspection.cancelledAt,
      completedAt: inspection.completedAt,
      adminId: inspection.adminId ? inspection.adminId.toString() : null
    }
  };
}

/**
 * Confirm a pending inspection request.
 *
 * Status transition: pending -> confirmed
 *
 * @param {string} inspectionId - MongoDB ObjectId string
 * @param {string} adminId - Administrator ID (from session)
 * @param {object} options - Confirmation options
 * @param {string} options.confirmedDate - Confirmed date (YYYY-MM-DD, WAT)
 * @param {string} options.confirmedTime - Confirmed time (HH:MM, WAT)
 * @param {string} [options.notes] - Optional administrator notes
 * @returns {object} Result object
 */
async function confirmInspection(inspectionId, adminId, options = {}) {
  let objectId;
  try {
    objectId = validateObjectId(inspectionId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const { confirmedDate, confirmedTime, notes } = options;

  // Validate confirmed date/time
  if (!confirmedDate || !confirmedTime) {
    return {
      success: false,
      status: 400,
      error: "Confirmed date and time are required."
    };
  }

  let confirmedDateUtc;
  try {
    confirmedDateUtc = parseWatDateTime(confirmedDate, confirmedTime);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const now = new Date();
  const sanitizedNotes = sanitizeMessage(notes);
  const db = await getDb();

  // Atomic conditional update: only succeeds if status is "pending"
  const result = await db.collection(INSPECTIONS_COLLECTION).findOneAndUpdate(
    {
      _id: objectId,
      status: "pending"
    },
    {
      $set: {
        status: "confirmed",
        confirmedDateUtc: confirmedDateUtc,
        confirmedTimeWat: formatWatTime(confirmedDateUtc),
        adminNotes: sanitizedNotes,
        adminId: new ObjectId(adminId),
        updatedAt: now
      },
      $push: {
        rescheduleHistory: buildHistoryEntry(
          "confirmed",
          adminId,
          "pending",
          "confirmed",
          { confirmedDate, confirmedTime }
        )
      }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    const existing = await db.collection(INSPECTIONS_COLLECTION).findOne(
      { _id: objectId },
      { projection: { status: 1 } }
    );

    if (!existing) {
      return {
        success: false,
        status: 404,
        error: "Inspection request not found."
      };
    }

    return {
      success: false,
      status: 409,
      error: `Inspection request is in "${existing.status}" status and cannot be confirmed.`
    };
  }

  // Log security event
  await logSecurityEvent(db, {
    eventType: "inspection_confirmed",
    adminId,
    action: "inspection_management",
    details: {
      inspectionId: objectId.toString(),
      inspectionReference: result.value.inspectionReference,
      previousStatus: "pending",
      newStatus: "confirmed"
    }
  });

  return {
    success: true,
    data: {
      inspectionReference: result.value.inspectionReference,
      status: "confirmed",
      confirmedDate: formatWatDate(confirmedDateUtc),
      confirmedTime: formatWatTime(confirmedDateUtc),
      confirmedBy: adminId
    },
    message: "Inspection request confirmed successfully."
  };
}

/**
 * Reschedule an inspection appointment.
 *
 * Status transitions:
 *   confirmed -> rescheduled
 *   rescheduled -> rescheduled
 *
 * @param {string} inspectionId - MongoDB ObjectId string
 * @param {string} adminId - Administrator ID (from session)
 * @param {object} options - Reschedule options
 * @param {string} options.newDate - New date (YYYY-MM-DD, WAT)
 * @param {string} options.newTime - New time (HH:MM, WAT)
 * @param {string} [options.notes] - Optional administrator notes
 * @returns {object} Result object
 */
async function rescheduleInspection(inspectionId, adminId, options = {}) {
  let objectId;
  try {
    objectId = validateObjectId(inspectionId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const { newDate, newTime, notes } = options;

  if (!newDate || !newTime) {
    return {
      success: false,
      status: 400,
      error: "New date and time are required."
    };
  }

  let newDateUtc;
  try {
    newDateUtc = parseWatDateTime(newDate, newTime);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const now = new Date();
  const sanitizedNotes = sanitizeMessage(notes);
  const db = await getDb();

  // First, get the current inspection to capture previous values
  const existing = await db.collection(INSPECTIONS_COLLECTION).findOne(
    { _id: objectId },
    { projection: { status: 1, preferredDateUtc: 1, preferredTimeWat: 1, confirmedDateUtc: 1, confirmedTimeWat: 1 } }
  );

  if (!existing) {
    return {
      success: false,
      status: 404,
      error: "Inspection request not found."
    };
  }

  // Validate status transition
  const currentStatus = existing.status;
  if (!STATUS_TRANSITIONS[currentStatus] || !STATUS_TRANSITIONS[currentStatus].reschedule) {
    return {
      success: false,
      status: 409,
      error: `Inspection request is in "${currentStatus}" status and cannot be rescheduled.`
    };
  }

  // Capture previous appointment details for history
  const previousDateUtc = existing.confirmedDateUtc || existing.preferredDateUtc;
  const previousTimeWat = existing.confirmedTimeWat || existing.preferredTimeWat;

  // Atomic conditional update
  const result = await db.collection(INSPECTIONS_COLLECTION).findOneAndUpdate(
    {
      _id: objectId,
      status: { $in: ["confirmed", "rescheduled"] }
    },
    {
      $set: {
        status: "rescheduled",
        preferredDateUtc: newDateUtc,
        preferredTimeWat: formatWatTime(newDateUtc),
        confirmedDateUtc: newDateUtc,
        confirmedTimeWat: formatWatTime(newDateUtc),
        adminNotes: sanitizedNotes,
        adminId: new ObjectId(adminId),
        updatedAt: now
      },
      $push: {
        rescheduleHistory: buildRescheduleEntry(
          adminId,
          previousDateUtc,
          previousTimeWat,
          newDateUtc,
          formatWatTime(newDateUtc)
        )
      }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    // Re-check status to give accurate error
    const current = await db.collection(INSPECTIONS_COLLECTION).findOne(
      { _id: objectId },
      { projection: { status: 1 } }
    );
    return {
      success: false,
      status: current ? 409 : 404,
      error: current
        ? `Inspection request is in "${current.status}" status and cannot be rescheduled.`
        : "Inspection request not found."
    };
  }

  // Log security event
  await logSecurityEvent(db, {
    eventType: "inspection_rescheduled",
    adminId,
    action: "inspection_management",
    details: {
      inspectionId: objectId.toString(),
      inspectionReference: result.value.inspectionReference,
      previousStatus: currentStatus,
      newStatus: "rescheduled"
    }
  });

  return {
    success: true,
    data: {
      inspectionReference: result.value.inspectionReference,
      status: "rescheduled",
      confirmedDate: formatWatDate(newDateUtc),
      confirmedTime: formatWatTime(newDateUtc),
      rescheduledBy: adminId
    },
    message: "Inspection request rescheduled successfully."
  };
}

/**
 * Cancel an inspection request.
 *
 * Status transitions:
 *   pending -> cancelled
 *   confirmed -> cancelled
 *   rescheduled -> cancelled
 *
 * @param {string} inspectionId - MongoDB ObjectId string
 * @param {string} adminId - Administrator ID (from session)
 * @param {object} options - Cancellation options
 * @param {string} options.reason - Cancellation reason (required)
 * @param {string} [options.notes] - Optional administrator notes
 * @returns {object} Result object
 */
async function cancelInspection(inspectionId, adminId, options = {}) {
  let objectId;
  try {
    objectId = validateObjectId(inspectionId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const { reason, notes } = options;

  // Cancellation reason is required
  const cancellationReason = sanitizeMessage(reason);
  if (!cancellationReason) {
    return {
      success: false,
      status: 400,
      error: "Cancellation reason is required."
    };
  }

  const now = new Date();
  const sanitizedNotes = sanitizeMessage(notes);
  const db = await getDb();

  // Atomic conditional update: only succeeds if status is cancellable
  const result = await db.collection(INSPECTIONS_COLLECTION).findOneAndUpdate(
    {
      _id: objectId,
      status: { $in: ["pending", "confirmed", "rescheduled"] }
    },
    {
      $set: {
        status: "cancelled",
        adminNotes: sanitizedNotes,
        cancellationReason: cancellationReason,
        adminId: new ObjectId(adminId),
        cancelledAt: now,
        updatedAt: now
      },
      $push: {
        rescheduleHistory: buildHistoryEntry(
          "cancelled",
          adminId,
          null, // previous status captured below
          "cancelled",
          { reason: cancellationReason }
        )
      }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    const existing = await db.collection(INSPECTIONS_COLLECTION).findOne(
      { _id: objectId },
      { projection: { status: 1 } }
    );

    if (!existing) {
      return {
        success: false,
        status: 404,
        error: "Inspection request not found."
      };
    }

    return {
      success: false,
      status: 409,
      error: `Inspection request is in "${existing.status}" status and cannot be cancelled.`
    };
  }

  // Log security event
  await logSecurityEvent(db, {
    eventType: "inspection_cancelled",
    adminId,
    action: "inspection_management",
    details: {
      inspectionId: objectId.toString(),
      inspectionReference: result.value.inspectionReference,
      previousStatus: existing.status,
      newStatus: "cancelled",
      reason: cancellationReason
    }
  });

  return {
    success: true,
    data: {
      inspectionReference: result.value.inspectionReference,
      status: "cancelled",
      cancelledBy: adminId,
      cancelledAt: now
    },
    message: "Inspection request cancelled successfully."
  };
}

/**
 * Mark a confirmed inspection as completed.
 *
 * Status transition: confirmed -> completed
 *
 * @param {string} inspectionId - MongoDB ObjectId string
 * @param {string} adminId - Administrator ID (from session)
 * @param {object} [options] - Completion options
 * @param {string} [options.notes] - Optional administrator notes
 * @returns {object} Result object
 */
async function completeInspection(inspectionId, adminId, options = {}) {
  let objectId;
  try {
    objectId = validateObjectId(inspectionId);
  } catch (error) {
    return {
      success: false,
      status: 400,
      error: error.message
    };
  }

  const { notes } = options;
  const now = new Date();
  const sanitizedNotes = sanitizeMessage(notes);
  const db = await getDb();

  // Atomic conditional update: only succeeds if status is "confirmed"
  const result = await db.collection(INSPECTIONS_COLLECTION).findOneAndUpdate(
    {
      _id: objectId,
      status: "confirmed"
    },
    {
      $set: {
        status: "completed",
        adminNotes: sanitizedNotes,
        adminId: new ObjectId(adminId),
        completedAt: now,
        updatedAt: now
      },
      $push: {
        rescheduleHistory: buildHistoryEntry(
          "completed",
          adminId,
          "confirmed",
          "completed"
        )
      }
    },
    { returnDocument: "after" }
  );

  if (!result.value) {
    const existing = await db.collection(INSPECTIONS_COLLECTION).findOne(
      { _id: objectId },
      { projection: { status: 1 } }
    );

    if (!existing) {
      return {
        success: false,
        status: 404,
        error: "Inspection request not found."
      };
    }

    return {
      success: false,
      status: 409,
      error: `Inspection request is in "${existing.status}" status and cannot be completed.`
    };
  }

  // Log security event
  await logSecurityEvent(db, {
    eventType: "inspection_completed",
    adminId,
    action: "inspection_management",
    details: {
      inspectionId: objectId.toString(),
      inspectionReference: result.value.inspectionReference,
      previousStatus: "confirmed",
      newStatus: "completed"
    }
  });

  return {
    success: true,
    data: {
      inspectionReference: result.value.inspectionReference,
      status: "completed",
      completedBy: adminId,
      completedAt: now
    },
    message: "Inspection marked as completed successfully."
  };
}

export {
  INSPECTIONS_COLLECTION,
  generateInspectionReference,
  createInspectionRequest,
  getInspections,
  getInspectionById,
  confirmInspection,
  rescheduleInspection,
  cancelInspection,
  completeInspection,
  validateObjectId,
  isValidEmail,
  validatePhoneNumber,
  parseWatDateTime,
  formatWatDate,
  formatWatTime,
  STATUS_TRANSITIONS,
  VALID_STATUSES
};
