import assert from "node:assert/strict";
import {
  generatePublicId,
  generateSignedUploadParams,
  configureCloudinary,
  MAX_IMAGES_PER_PROPERTY,
  MAX_IMAGE_SIZE_BYTES,
  ALLOWED_IMAGE_FORMATS
} from "../../src/services/cloudinary-service.mjs";

/**
 * Security tests for Cloudinary upload functionality.
 *
 * Tests Cloudinary configuration, signed upload parameter generation,
 * public ID validation, and upload parameter security.
 */

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  PASS: ${name}`);
  } catch (error) {
    failed++;
    console.log(`  FAIL: ${name} — ${error.message}`);
  }
}

async function main() {
  console.log("\n=== Cloudinary Upload Security Tests ===\n");

  // --- Public ID Security ---
  test("public ID does not expose predictable patterns", () => {
    const id1 = generatePublicId();
    const id2 = generatePublicId();
    assert.notStrictEqual(id1, id2, "Public IDs should be unpredictable");
    assert.ok(/^apex-properties\/[0-9a-f]{32}$/.test(id1),
      "Public ID should start with apex-properties/ and have 32 hex chars");
  });

  test("configureCloudinary throws when credentials missing", () => {
    // Save and clear env vars
    const savedCloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const savedApiKey = process.env.CLOUDINARY_API_KEY;
    const savedApiSecret = process.env.CLOUDINARY_API_SECRET;

    delete process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_API_KEY;
    delete process.env.CLOUDINARY_API_SECRET;

    assert.throws(() => {
      configureCloudinary();
    }, Error, "Should throw when Cloudinary credentials are missing");

    // Restore
    if (savedCloudName) process.env.CLOUDINARY_CLOUD_NAME = savedCloudName;
    if (savedApiKey) process.env.CLOUDINARY_API_KEY = savedApiKey;
    if (savedApiSecret) process.env.CLOUDINARY_API_SECRET = savedApiSecret;
  });

  test("generateSignedUploadParams requires valid public ID", () => {
    process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
    process.env.CLOUDINARY_API_KEY = "test-key";
    process.env.CLOUDINARY_API_SECRET = "test-secret";

    configureCloudinary();

    // Invalid public ID (wrong format)
    assert.throws(() => {
      generateSignedUploadParams("invalid-public-id");
    }, Error, "Invalid public ID format should throw");
  });

  test("signed upload parameters include all required fields", () => {
    process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
    process.env.CLOUDINARY_API_KEY = "test-key";
    process.env.CLOUDINARY_API_SECRET = "test-secret";

    configureCloudinary();

    const validId = "apex-properties/" + "a".repeat(32);
    const params = generateSignedUploadParams(validId);

    assert.ok(params.cloudName, "Cloud name should be present");
    assert.ok(params.apiKey, "API key should be present");
    assert.ok(params.timestamp, "Timestamp should be present");
    assert.ok(params.signature, "Signature should be present");
    assert.strictEqual(params.publicId, validId);
    assert.strictEqual(params.folder, "apex-properties");
    assert.strictEqual(params.resourceType, "image");
  });

  // --- Upload Limits ---
  test("MAX_IMAGES_PER_PROPERTY is reasonable", () => {
    assert.strictEqual(MAX_IMAGES_PER_PROPERTY, 8,
      "Max images per property should be 8");
  });

  test("MAX_IMAGE_SIZE_BYTES is 8 MB", () => {
    assert.strictEqual(MAX_IMAGE_SIZE_BYTES, 8 * 1024 * 1024,
      "Max image size should be 8 MB");
  });

  test("ALLOWED_IMAGE_FORMATS includes expected formats", () => {
    assert.ok(ALLOWED_IMAGE_FORMATS.includes("jpg"), "jpg should be allowed");
    assert.ok(ALLOWED_IMAGE_FORMATS.includes("jpeg"), "jpeg should be allowed");
    assert.ok(ALLOWED_IMAGE_FORMATS.includes("png"), "png should be allowed");
    assert.ok(ALLOWED_IMAGE_FORMATS.includes("webp"), "webp should be allowed");
    assert.ok(!ALLOWED_IMAGE_FORMATS.includes("svg"), "svg should not be allowed");
    assert.ok(!ALLOWED_IMAGE_FORMATS.includes("gif"), "gif should not be allowed");
  });

  console.log(`\nCloudinary security tests: ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

main().then(({ passed, failed }) => {
  process.exit(failed > 0 ? 1 : 0);
});
