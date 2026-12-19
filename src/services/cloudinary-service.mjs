/**
 * Cloudinary service module for Apex Properties.
 *
 * Handles all Cloudinary media operations:
 * - Generate signed upload parameters for direct browser-to-Cloudinary uploads
 * * Verify uploaded assets against Cloudinary (server-side)
 * - Track upload records for orphaned upload cleanup
 * - Delete orphaned/unattached images
 *
 * All Cloudinary API credentials are kept server-side only.
 * The frontend never sees the Cloudinary API secret.
 */

import { v2 as cloudinary } from "cloudinary";
import { createHash, randomBytes } from "node:crypto";
import { getDb } from "../database/connection.mjs";

const UPLOAD_RECORDS_COLLECTION = "upload_records";

// Cloudinary configuration is validated on first use
let cloudinaryConfigured = false;

/**
 * Configure Cloudinary with environment variables.
 * Throws if required credentials are missing.
 */
export function configureCloudinary() {
  if (cloudinaryConfigured) return;

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error(
      "Cloudinary credentials not configured. Set CLOUDINARY_CLOUD_NAME, " +
      "CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET environment variables."
    );
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true
  });

  cloudinaryConfigured = true;
}

/**
 * Get the configured Cloudinary instance.
 * Throws if not configured.
 */
export function getCloudinary() {
  if (!cloudinaryConfigured) {
    configureCloudinary();
  }
  return cloudinary;
}

/**
 * Cloudinary folder for Apex Properties uploads.
 * Read from environment or use default.
 */
const CLOUDINARY_FOLDER = process.env.CLOUDINARY_UPLOAD_FOLDER || "apex-properties";

// Upload restrictions
const MAX_IMAGES_PER_PROPERTY = 8;
const MAX_IMAGE_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB
const ALLOWED_IMAGE_FORMATS = ["jpg", "jpeg", "png", "webp"];
const UPLOAD_RECORD_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Generate a unique, unpredictable public ID for Cloudinary uploads.
 * Format: apex-properties/<random-hex>
 *
 * @returns {string} Cloudinary public ID
 */
export function generatePublicId() {
  const randomPart = randomBytes(16).toString("hex");
  return `${CLOUDINARY_FOLDER}/${randomPart}`;
}

/**
 * Generate signed upload parameters for direct browser-to-Cloudinary upload.
 *
 * @param {string} publicId - The Cloudinary public ID for the upload
 * @param {object} [options] - Optional upload parameters
 * @returns {object} Signed upload parameters including timestamp, signature, etc.
 */
export function generateSignedUploadParams(publicId, options = {}) {
  configureCloudinary();

  // Validate public ID format
  if (!publicId || typeof publicId !== "string") {
    throw new Error("Public ID is required.");
  }
  if (!publicId.startsWith(`${CLOUDINARY_FOLDER}/`)) {
    throw new Error("Public ID must belong to the Apex Properties folder.");
  }
  const publicIdParts = publicId.split("/");
  if (publicIdParts.length !== 2 || !/^[0-9a-f]{32}$/.test(publicIdParts[1])) {
    throw new Error("Invalid public ID format.");
  }

  const timestamp = Math.round(new Date().getTime() / 1000);

  const uploadParams = {
    folder: CLOUDINARY_FOLDER,
    public_id: publicId,
    timestamp,
    resource_type: "image",
    ...options
  };

  const signature = cloudinary.uploader.signed_upload_params
    ? cloudinary.uploader.signed_upload_params(uploadParams).signature
    : cloudinary.utils.api_sign_request(
        { ...uploadParams, timestamp },
        process.env.CLOUDINARY_API_SECRET
      );

  return {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    timestamp,
    publicId,
    folder: CLOUDINARY_FOLDER,
    resourceType: "image",
    signature
  };
}

/**
 * Verify an uploaded asset against Cloudinary.
 *
 * Confirms:
 * - The asset exists in Cloudinary
 * - It belongs to the expected Apex Properties folder
 * - Its resource type is image
 * - Its format is allowed (jpg, jpeg, png, webp)
 * - Its size is within the allowed limit
 * - Its public ID matches the expected server-generated ID
 *
 * @param {object} image - Image metadata from client
 * @param {string} image.publicId - Cloudinary public ID
 * @param {string} image.secureUrl - Cloudinary secure URL
 * @param {string} image.format - Image format
 * @param {number} image.width - Image width
 * @param {number} image.height - Image height
 * @param {number} image.bytes - Image file size in bytes
 * @returns {object} { valid: boolean, error?: string, verifiedData?: object }
 */
export async function verifyCloudinaryAsset(image) {
  const { publicId, secureUrl, format, width, height, bytes } = image;

  // Validate required fields
  if (!publicId || typeof publicId !== "string") {
    return { valid: false, error: "Image public ID is required." };
  }
  if (!secureUrl || typeof secureUrl !== "string") {
    return { valid: false, error: "Image secure URL is required." };
  }

  // Verify public ID belongs to Apex Properties folder
  if (!publicId.startsWith(`${CLOUDINARY_FOLDER}/`)) {
    return {
      valid: false,
      error: "Image public ID does not belong to the Apex Properties folder."
    };
  }

  // Verify public ID format (should be folder/random-hex)
  const publicIdParts = publicId.split("/");
  if (publicIdParts.length !== 2 || !/^[0-9a-f]{16}$/.test(publicIdParts[1])) {
    return {
      valid: false,
      error: "Invalid Cloudinary public ID format."
    };
  }

  try {
    // Fetch resource info from Cloudinary using server credentials
    const resource = await cloudinary.api.resource(publicId, {
      resource_type: "image"
    });

    // Verify resource type
    if (resource.resource_type !== "image") {
      return {
        valid: false,
        error: "Asset is not an image."
      };
    }

    // Verify format
    const resourceFormat = (resource.format || "").toLowerCase();
    if (!ALLOWED_IMAGE_FORMATS.includes(resourceFormat)) {
      return {
        valid: false,
        error: `Image format "${resourceFormat}" is not allowed.`
      };
    }

    // Verify size
    if (resource.bytes > MAX_IMAGE_SIZE_BYTES) {
      return {
        valid: false,
        error: `Image size (${resource.bytes} bytes) exceeds maximum allowed size (${MAX_IMAGE_SIZE_BYTES} bytes).`
      };
    }

    // Verify public ID matches
    if (resource.public_id !== publicId) {
      return {
        valid: false,
        error: "Image public ID does not match Cloudinary record."
      };
    }

    // Verify secure URL matches
    if (resource.secure_url !== secureUrl) {
      return {
        valid: false,
        error: "Image secure URL does not match Cloudinary record."
      };
    }

    return {
      valid: true,
      verifiedData: {
        publicId: resource.public_id,
        secureUrl: resource.secure_url,
        format: resource.format,
        width: resource.width,
        height: resource.height,
        bytes: resource.bytes,
        resourceType: resource.resource_type,
        uploadedAt: new Date(resource.created_at).toISOString()
      }
    };
  } catch (error) {
    if (error.http_code === 404) {
      return {
        valid: false,
        error: "Image not found in Cloudinary. It may have been deleted or never uploaded."
      };
    }
    return {
      valid: false,
      error: "Unable to verify image with Cloudinary."
    };
  }
}

/**
 * Track an upload reservation in MongoDB.
 * Used for orphaned upload cleanup.
 *
 * @param {object} params - Upload record parameters
 * @param {string} params.publicId - Cloudinary public ID
 * @param {string} params.secureUrl - Cloudinary secure URL
 * @param {string} params.resourceType - Cloudinary resource type
 * @param {string} params.format - Image format
 * @param {number} params.bytes - Image size in bytes
 * @returns {Promise<void>}
 */
export async function trackUploadRecord(params) {
  const db = await getDb();
  const now = new Date();
  const expiresAt = new Date(Date.now() + UPLOAD_RECORD_TTL_MS);

  await db.collection(UPLOAD_RECORDS_COLLECTION).insertOne({
    publicId: params.publicId,
    secureUrl: params.secureUrl,
    resourceType: params.resourceType,
    format: params.format,
    bytes: params.bytes,
    createdAt: now,
    expiresAt,
    attached: false,
    propertyId: null
  });
}

/**
 * Mark an upload record as attached to a property submission.
 *
 * @param {string} publicId - Cloudinary public ID
 * @param {string} propertyId - MongoDB ObjectId string
 * @returns {Promise<void>}
 */
export async function markUploadAttached(publicId, propertyId) {
  const db = await getDb();
  await db.collection(UPLOAD_RECORDS_COLLECTION).updateOne(
    { publicId },
    {
      $set: {
        attached: true,
        propertyId,
        attachedAt: new Date()
      }
    }
  );
}

/**
 * Clean up orphaned upload records (unattached uploads past their expiration).
 * Returns the list of public IDs that were cleaned up from Cloudinary.
 *
 * @returns {object} { cleanedUp: number, cleanedPublicIds: string[] }
 */
export async function cleanupOrphanedUploads() {
  const db = await getDb();
  const now = new Date();

  // Find unattached uploads past their expiration
  const expiredUploads = await db.collection(UPLOAD_RECORDS_COLLECTION).find({
    attached: false,
    expiresAt: { $lte: now }
  }).toArray();

  if (expiredUploads.length === 0) {
    return { cleanedUp: 0, cleanedPublicIds: [] };
  }

  const publicIds = expiredUploads.map(u => u.publicId);

  // Delete from Cloudinary
  for (const publicId of publicIds) {
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
    } catch (error) {
      // Log but don't fail - the record cleanup should still proceed
      console.error(`Failed to delete orphaned Cloudinary asset ${publicId}:`, error.message);
    }
  }

  // Remove from tracking collection
  await db.collection(UPLOAD_RECORDS_COLLECTION).deleteMany({
    publicId: { $in: publicIds }
  });

  return { cleanedUp: publicIds.length, cleanedPublicIds: publicIds };
}

export {
  UPLOAD_RECORDS_COLLECTION,
  MAX_IMAGES_PER_PROPERTY,
  MAX_IMAGE_SIZE_BYTES,
  ALLOWED_IMAGE_FORMATS,
  CLOUDINARY_FOLDER
};
