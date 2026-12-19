/**
 * Property submission validation module for Apex Properties.
 *
 * Provides reusable validation logic for public property submission requests.
 * All validation is server-side authoritative; client-side validation is
 * only a usability improvement and is never trusted.
 *
 * Only explicitly supported fields are accepted. Any unknown fields are
 * rejected to prevent NoSQL injection and unexpected data.
 */

// Supported Nigerian states and FCT
const NIGERIAN_STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra",
  "Bauchi", "Bayelsa", "Benue", "Borno",
  "Cross River", "Delta", "Ebonyi", "Edo",
  "Ekiti", "Enugu", "Gombe", "Imo",
  "Jigawa", "Kaduna", "Kano", "Katsina",
  "Kebbi", "Kogi", "Kwara", "Lagos",
  "Nasarawa", "Niger", "Ogun", "Ondo",
  "Osun", "Oyo", "Plateau", "Rivers",
  "Sokoto", "Taraba", "Yobe", "Zamfara",
  "Federal Capital Territory"
];

// Supported property purposes
const SUPPORTED_PURPOSES = ["sale", "rent", "lease"];

// Supported property types (matching frontend options)
const SUPPORTED_PROPERTY_TYPES = [
  "Apartment", "Duplex", "Detached House", "Terraced House",
  "Bungalow", "Land", "Commercial Property", "Office Space",
  "Warehouse", "Other"
];

// Supported submitter relationships
const SUPPORTED_RELATIONSHIPS = [
  "Owner", "Agent", "Representative"
];

// Supported property conditions
const SUPPORTED_CONDITIONS = [
  "Newly Built", "Good Condition", "Renovated",
  "Needs Renovation", "Under Construction"
];

// Maximum field lengths
const MAX_LENGTHS = {
  title: 120,
  description: 5000,
  lga: 100,
  address: 200,
  area: 50,
  submitterName: 100,
  submitterPhone: 20,
  submitterEmail: 254
};

// Numeric limits
const LIMITS = {
  minPrice: 1,
  maxPrice: 100000000000, // 100 billion NGN
  minBedrooms: 0,
  maxBedrooms: 100,
  minBathrooms: 0,
  maxBathrooms: 100,
  minToilets: 0,
  maxToilets: 100
};

// Image upload limits
const MAX_IMAGES_PER_PROPERTY = 8;
const MAX_IMAGE_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB
const SUPPORTED_IMAGE_FORMATS = ["jpg", "jpeg", "png", "webp"];

// Fields explicitly allowed from the frontend submission
const ALLOWED_FIELDS = new Set([
  "title", "purpose", "propertyType", "description",
  "state", "lga", "address", "price", "bedrooms", "bathrooms",
  "toilets", "area", "condition", "amenities",
  "sellerName", "sellerPhone", "sellerEmail", "relationship",
  "agreement",
  "images"
]);

/**
 * Sanitize and trim a string value.
 * Returns null if the value is null/undefined/empty after trimming.
 *
 * @param {unknown} value - Raw value
 * @returns {string|null} Trimmed string or null
 */
function trimString(value) {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed.length === 0 ? null : trimmed;
}

/**
 * Validate an email address format.
 *
 * @param {string} email - Email to validate
 * @returns {boolean} True if valid
 */
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validate a Nigerian phone number sensibly.
 * Accepts international formats starting with +234 or 0, or plain digits.
 * Does not reject legitimate formats unnecessarily.
 *
 * @param {string} phone - Phone number to validate
 * @returns {boolean} True if valid
 */
function isValidPhone(phone) {
  // Remove spaces, dashes, parentheses
  const cleaned = phone.replace(/[\s\-\(\)]/g, "");

  // Must contain only digits and optional leading +
  if (!/^\+?\d{7,15}$/.test(cleaned)) {
    return false;
  }

  // If starts with +234, the rest should be 10-11 digits
  if (cleaned.startsWith("+234")) {
    const rest = cleaned.substring(4);
    return rest.length >= 10 && rest.length <= 11;
  }

  // If starts with 0, should be 10-11 digits (Nigerian mobile/landline)
  if (cleaned.startsWith("0")) {
    return cleaned.length >= 10 && cleaned.length <= 11;
  }

  // Plain digits: 7-15 digits
  return cleaned.length >= 7 && cleaned.length <= 15;
}

/**
 * Validate a numeric value within a range.
 *
 * @param {unknown} value - Raw value
 * @param {number} min - Minimum allowed
 * @param {number} max - Maximum allowed
 * @returns {number|null} Parsed number or null
 */
function parseNumberInRange(value, min, max) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const num = Number(value);
  if (!Number.isFinite(num) || Number.isNaN(num)) {
    return null;
  }

  if (num < min || num > max) {
    return null;
  }

  return num;
}

/**
 * Check if a string contains only safe characters (prevent NoSQL injection
 * patterns in string fields).
 *
 * @param {string} str - String to check
 * @returns {boolean} True if safe
 */
function isSafeString(str) {
  // Reject strings containing MongoDB operator patterns
  const dangerousPatterns = [
    /\$where/, /\$ne/, /\$gt/, /\$lt/, /\$gte/, /\$lte/,
    /\$in/, /\$nin/, /\$exists/, /\$regex/, /\$options/
  ];
  return !dangerousPatterns.some((pattern) => pattern.test(str));
}

/**
 * Validate a property submission request body.
 *
 * @param {object} body - Raw request body
 * @returns {object} { valid: boolean, errors: object, data: object|null }
 */
export function validateSubmission(body) {
  const errors = {};

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      valid: false,
      errors: { _form: "Invalid request body." },
      data: null
    };
  }

  // Reject unknown fields to prevent NoSQL injection and unexpected data
  const unknownFields = Object.keys(body).filter((key) => !ALLOWED_FIELDS.has(key));
  if (unknownFields.length > 0) {
    return {
      valid: false,
      errors: { _form: `Unexpected fields: ${unknownFields.join(", ")}.` },
      data: null
    };
  }

  // --- Property Details ---

  const title = trimString(body.title);
  if (!title) {
    errors.title = "Property title is required.";
  } else if (!isSafeString(title)) {
    errors.title = "Property title contains invalid characters.";
  } else if (title.length > MAX_LENGTHS.title) {
    errors.title = `Property title must be at most ${MAX_LENGTHS.title} characters.`;
  }

  const purpose = trimString(body.purpose);
  if (!purpose) {
    errors.purpose = "Property purpose is required.";
  } else if (!SUPPORTED_PURPOSES.includes(purpose.toLowerCase())) {
    errors.purpose = "Invalid property purpose.";
  }

  const propertyType = trimString(body.propertyType);
  if (!propertyType) {
    errors.propertyType = "Property category is required.";
  } else if (!SUPPORTED_PROPERTY_TYPES.includes(propertyType)) {
    errors.propertyType = "Invalid property category.";
  }

  const description = trimString(body.description);
  if (!description) {
    errors.description = "Property description is required.";
  } else if (!isSafeString(description)) {
    errors.description = "Property description contains invalid characters.";
  } else if (description.length > MAX_LENGTHS.description) {
    errors.description = `Property description must be at most ${MAX_LENGTHS.description} characters.`;
  }

  // --- Location ---

  const state = trimString(body.state);
  if (!state) {
    errors.state = "State is required.";
  } else if (!NIGERIAN_STATES.includes(state)) {
    errors.state = "Invalid state. Select a valid Nigerian state or FCT.";
  }

  const lga = trimString(body.lga);
  if (!lga) {
    errors.lga = "Local Government Area is required.";
  } else if (!isSafeString(lga)) {
    errors.lga = "Local Government Area contains invalid characters.";
  } else if (lga.length > MAX_LENGTHS.lga) {
    errors.lga = `Local Government Area must be at most ${MAX_LENGTHS.lga} characters.`;
  }

  const address = trimString(body.address);
  if (!address) {
    errors.address = "Street address / neighbourhood is required.";
  } else if (!isSafeString(address)) {
    errors.address = "Address contains invalid characters.";
  } else if (address.length > MAX_LENGTHS.address) {
    errors.address = `Address must be at most ${MAX_LENGTHS.address} characters.`;
  }

  // --- Features & Pricing ---

  const price = parseNumberInRange(body.price, LIMITS.minPrice, LIMITS.maxPrice);
  if (price === null) {
    errors.price = `Asking price must be between ₦${LIMITS.minPrice.toLocaleString()} and ₦${LIMITS.maxPrice.toLocaleString()}.`;
  }

  const bedrooms = parseNumberInRange(body.bedrooms, LIMITS.minBedrooms, LIMITS.maxBedrooms);
  if (body.bedrooms !== null && body.bedrooms !== undefined && body.bedrooms !== "" && bedrooms === null) {
    errors.bedrooms = "Invalid number of bedrooms.";
  }

  const bathrooms = parseNumberInRange(body.bathrooms, LIMITS.minBathrooms, LIMITS.maxBathrooms);
  if (body.bathrooms !== null && body.bathrooms !== undefined && body.bathrooms !== "" && bathrooms === null) {
    errors.bathrooms = "Invalid number of bathrooms.";
  }

  const toilets = parseNumberInRange(body.toilets, LIMITS.minToilets, LIMITS.maxToilets);
  if (body.toilets !== null && body.toilets !== undefined && body.toilets !== "" && toilets === null) {
    errors.toilets = "Invalid number of toilets.";
  }

  const area = trimString(body.area);
  if (area && !isSafeString(area)) {
    errors.area = "Property size contains invalid characters.";
  } else if (area && area.length > MAX_LENGTHS.area) {
    errors.area = `Property size must be at most ${MAX_LENGTHS.area} characters.`;
  }

  const condition = trimString(body.condition);
  if (condition && !SUPPORTED_CONDITIONS.includes(condition)) {
    errors.condition = "Invalid property condition.";
  }

  // Amenities: array of strings from checkboxes
  let amenities = [];
  if (body.amenities !== null && body.amenities !== undefined) {
    if (Array.isArray(body.amenities)) {
      amenities = body.amenities.filter((a) => typeof a === "string" && a.length > 0);
    } else if (typeof body.amenities === "string") {
      amenities = [body.amenities];
    }
    if (amenities.length > 0) {
      amenities = amenities.filter((a) => isSafeString(a));
    }
  }

  // --- Images ---
  let images = [];
  if (body.images !== null && body.images !== undefined) {
    if (!Array.isArray(body.images)) {
      errors.images = "Images must be an array.";
    } else if (body.images.length > MAX_IMAGES_PER_PROPERTY) {
      errors.images = `Maximum ${MAX_IMAGES_PER_PROPERTY} images allowed per submission.`;
    } else {
      for (let i = 0; i < body.images.length; i++) {
        const image = body.images[i];
        const imageErrors = {};

        if (!image.publicId || typeof image.publicId !== "string") {
          imageErrors.publicId = `Image ${i + 1}: Public ID is required.`;
        }
        if (!image.secureUrl || typeof image.secureUrl !== "string") {
          imageErrors.secureUrl = `Image ${i + 1}: Secure URL is required.`;
        }
        if (!image.format || typeof image.format !== "string") {
          imageErrors.format = `Image ${i + 1}: Format is required.`;
        } else if (!SUPPORTED_IMAGE_FORMATS.includes(image.format.toLowerCase())) {
          imageErrors.format = `Image ${i + 1}: Format "${image.format}" is not allowed.`;
        }
        if (image.width === undefined || image.width === null || typeof image.width !== "number" || !Number.isInteger(image.width) || image.width <= 0) {
          imageErrors.width = `Image ${i + 1}: Width must be a positive integer.`;
        }
        if (image.height === undefined || image.height === null || typeof image.height !== "number" || !Number.isInteger(image.height) || image.height <= 0) {
          imageErrors.height = `Image ${i + 1}: Height must be a positive integer.`;
        }
        if (image.bytes === undefined || image.bytes === null || typeof image.bytes !== "number" || !Number.isInteger(image.bytes) || image.bytes <= 0) {
          imageErrors.bytes = `Image ${i + 1}: File size must be a positive integer.`;
        }
        if (image.resourceType !== "image") {
          imageErrors.resourceType = `Image ${i + 1}: Resource type must be "image".`;
        }

        if (Object.keys(imageErrors).length > 0) {
          errors[`images[${i}]`] = imageErrors;
        } else {
          images.push({
            publicId: image.publicId,
            secureUrl: image.secureUrl,
            format: image.format.toLowerCase(),
            width: image.width,
            height: image.height,
            bytes: image.bytes,
            resourceType: image.resourceType,
            uploadedAt: image.uploadedAt || new Date().toISOString()
          });
        }
      }
    }
  }
  const submitterName = trimString(body.sellerName);
  if (!submitterName) {
    errors.sellerName = "Full name is required.";
  } else if (!isSafeString(submitterName)) {
    errors.sellerName = "Full name contains invalid characters.";
  } else if (submitterName.length > MAX_LENGTHS.submitterName) {
    errors.sellerName = `Full name must be at most ${MAX_LENGTHS.submitterName} characters.`;
  }

  const submitterPhone = trimString(body.sellerPhone);
  if (!submitterPhone) {
    errors.sellerPhone = "Phone number is required.";
  } else if (!isValidPhone(submitterPhone)) {
    errors.sellerPhone = "Enter a valid phone number.";
  }

  let submitterEmail = trimString(body.sellerEmail);
  if (!submitterEmail) {
    errors.sellerEmail = "Email address is required.";
  } else if (!isValidEmail(submitterEmail)) {
    errors.sellerEmail = "Enter a valid email address.";
  } else if (submitterEmail.length > MAX_LENGTHS.submitterEmail) {
    errors.sellerEmail = "Email address is too long.";
  } else {
    // Normalize email to lowercase
    submitterEmail = submitterEmail.toLowerCase();
  }

  const relationship = trimString(body.relationship);
  if (!relationship) {
    errors.relationship = "Relationship to property is required.";
  } else if (!SUPPORTED_RELATIONSHIPS.includes(relationship)) {
    errors.relationship = "Invalid relationship to property.";
  }

  const agreement = body.agreement;
  if (agreement !== true && agreement !== "true" && agreement !== "on") {
    errors.agreement = "You must confirm the authorisation agreement.";
  }

  if (Object.keys(errors).length > 0) {
    return {
      valid: false,
      errors,
      data: null
    };
  }

  return {
    valid: true,
    errors: {},
    data: {
      title,
      purpose: purpose.toLowerCase(),
      propertyType,
      description,
      state,
      lga,
      address,
      price,
      bedrooms: bedrooms !== null ? bedrooms : undefined,
      bathrooms: bathrooms !== null ? bathrooms : undefined,
      toilets: toilets !== null ? toilets : undefined,
      area: area || undefined,
      condition: condition || undefined,
      amenities,
      images,
      sellerName: submitterName,
      sellerPhone: submitterPhone,
      sellerEmail: submitterEmail,
      relationship
    }
  };
}

export {
  NIGERIAN_STATES,
  SUPPORTED_PURPOSES,
  SUPPORTED_PROPERTY_TYPES,
  SUPPORTED_RELATIONSHIPS,
  SUPPORTED_CONDITIONS,
  MAX_IMAGES_PER_PROPERTY,
  MAX_IMAGE_SIZE_BYTES,
  SUPPORTED_IMAGE_FORMATS,
  ALLOWED_FIELDS
};
