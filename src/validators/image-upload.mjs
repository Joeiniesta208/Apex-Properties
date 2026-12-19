/**
 * Image upload validation module for Apex Properties.
 *
 * Provides validation logic for property image uploads:
 * - File type validation (JPEG, PNG, WebP)
 * - File size validation (max 8MB per image)
 * - Image count validation (max 8 per submission)
 * - Image metadata validation (public ID, secure URL, dimensions, etc.)
 *
 * All validation is server-side authoritative.
 */

// Supported image MIME types
const SUPPORTED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp"
];

// Supported image file extensions
const SUPPORTED_IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp"];

// Maximum images per property submission
const MAX_IMAGES_PER_PROPERTY = 8;

// Maximum file size per image (8 MB)
const MAX_IMAGE_SIZE_BYTES = 8 * 1024 * 1024;

// Zero-byte file threshold
const MIN_IMAGE_SIZE_BYTES = 1;

/**
 * Validate an array of image upload metadata objects.
 *
 * Each image object should have:
 * - publicId: Cloudinary public ID (string)
 * - secureUrl: Cloudinary secure URL (string)
 * - format: Image format (string, one of jpg/jpeg/png/webp)
 * - width: Image width in pixels (number)
 * - height: Image height in pixels (number)
 * - bytes: Image file size in bytes (number)
 * - resourceType: Cloudinary resource type (string, "image")
 *
 * @param {Array} images - Array of image metadata objects
 * @param {number} maxImages - Maximum allowed images (default: 8)
 * @returns {object} { valid: boolean, errors: object, data: Array|null }
 */
export function validateImageUploads(images, maxImages = MAX_IMAGES_PER_PROPERTY) {
  const errors = {};

  if (!images || !Array.isArray(images)) {
    return {
      valid: true,
      errors: {},
      data: []
    };
  }

  if (images.length > maxImages) {
    return {
      valid: false,
      errors: {
        images: `Maximum ${maxImages} images allowed per submission. Received ${images.length}.`
      },
      data: null
    };
  }

  const validatedImages = [];

  for (let i = 0; i < images.length; i++) {
    const image = images[i];
    const imageErrors = {};

    // Validate public ID
    if (!image.publicId || typeof image.publicId !== "string") {
      imageErrors.publicId = `Image ${i + 1}: Public ID is required.`;
    } else if (!/^[a-z0-9_/-]+$/.test(image.publicId)) {
      imageErrors.publicId = `Image ${i + 1}: Public ID contains invalid characters.`;
    } else if (!image.publicId.startsWith("apex-properties/")) {
      imageErrors.publicId = `Image ${i + 1}: Public ID must belong to the Apex Properties folder.`;
    }

    // Validate secure URL
    if (!image.secureUrl || typeof image.secureUrl !== "string") {
      imageErrors.secureUrl = `Image ${i + 1}: Secure URL is required.`;
    } else if (!image.secureUrl.startsWith("https://res.cloudinary.com/")) {
      imageErrors.secureUrl = `Image ${i + 1}: Secure URL must be a Cloudinary URL.`;
    }

    // Validate format
    const format = (image.format || "").toLowerCase();
    if (!format) {
      imageErrors.format = `Image ${i + 1}: Format is required.`;
    } else if (!SUPPORTED_IMAGE_FORMATS.includes(format)) {
      imageErrors.format = `Image ${i + 1}: Format "${format}" is not allowed. Allowed: ${SUPPORTED_IMAGE_FORMATS.join(", ")}.`;
    }

    // Validate width
    if (image.width === undefined || image.width === null) {
      imageErrors.width = `Image ${i + 1}: Width is required.`;
    } else if (typeof image.width !== "number" || !Number.isInteger(image.width) || image.width <= 0) {
      imageErrors.width = `Image ${i + 1}: Width must be a positive integer.`;
    } else if (image.width > 10000) {
      imageErrors.width = `Image ${i + 1}: Width exceeds maximum (10000px).`;
    }

    // Validate height
    if (image.height === undefined || image.height === null) {
      imageErrors.height = `Image ${i + 1}: Height is required.`;
    } else if (typeof image.height !== "number" || !Number.isInteger(image.height) || image.height <= 0) {
      imageErrors.height = `Image ${i + 1}: Height must be a positive integer.`;
    } else if (image.height > 10000) {
      imageErrors.height = `Image ${i + 1}: Height exceeds maximum (10000px).`;
    }

    // Validate bytes
    if (image.bytes === undefined || image.bytes === null) {
      imageErrors.bytes = `Image ${i + 1}: File size is required.`;
    } else if (typeof image.bytes !== "number" || !Number.isInteger(image.bytes)) {
      imageErrors.bytes = `Image ${i + 1}: File size must be a positive integer.`;
    } else if (image.bytes < MIN_IMAGE_SIZE_BYTES) {
      imageErrors.bytes = `Image ${i + 1}: File appears to be empty (0 bytes).`;
    } else if (image.bytes > MAX_IMAGE_SIZE_BYTES) {
      imageErrors.bytes = `Image ${i + 1}: File size exceeds maximum (8 MB).`;
    }

    // Validate resource type
    if (image.resourceType !== "image") {
      imageErrors.resourceType = `Image ${i + 1}: Resource type must be "image".`;
    }

    if (Object.keys(imageErrors).length > 0) {
      errors[`images[${i}]`] = imageErrors;
    } else {
      validatedImages.push({
        publicId: image.publicId,
        secureUrl: image.secureUrl,
        format,
        width: image.width,
        height: image.height,
        bytes: image.bytes,
        resourceType: image.resourceType,
        uploadedAt: image.uploadedAt || new Date().toISOString()
      });
    }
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
    data: validatedImages
  };
}

// Supported image MIME types
const SUPPORTED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp"
];

// Supported image file extensions
const SUPPORTED_IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp"];

// Supported image formats (lowercase)
const SUPPORTED_IMAGE_FORMATS = ["jpg", "jpeg", "png", "webp"];

export {
  SUPPORTED_IMAGE_MIME_TYPES,
  SUPPORTED_IMAGE_EXTENSIONS,
  SUPPORTED_IMAGE_FORMATS,
  MAX_IMAGES_PER_PROPERTY,
  MAX_IMAGE_SIZE_BYTES
};
