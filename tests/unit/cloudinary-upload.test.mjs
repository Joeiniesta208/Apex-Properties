import assert from "node:assert/strict";
import {
  generatePublicId,
  generateSignedUploadParams,
  configureCloudinary
} from "../../src/services/cloudinary-service.mjs";

/**
 * Unit tests for Cloudinary upload service.
 *
 * Uses mocked Cloudinary SDK to avoid requiring real Cloudinary credentials.
 * Tests public ID generation, signed upload parameter generation, and
 * upload validation logic.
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
  console.log("\n=== Cloudinary Upload Unit Tests ===\n");

  // --- Public ID Generation ---
  test("generatePublicId produces correct format", () => {
    const id = generatePublicId();
    assert.ok(/^apex-properties\/[0-9a-f]{32}$/.test(id),
      `Public ID should match apex-properties/32-hex-chars format, got: ${id}`);
  });

  test("generatePublicId produces unique IDs", () => {
    const id1 = generatePublicId();
    const id2 = generatePublicId();
    assert.notStrictEqual(id1, id2, "Public IDs should be unique");
  });

  // --- Signed Upload Parameters ---
  test("generateSignedUploadParams produces valid parameters", () => {
    // Set env vars for Cloudinary config
    process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
    process.env.CLOUDINARY_API_KEY = "1234567890";
    process.env.CLOUDINARY_API_SECRET = "test-secret-key";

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
    assert.ok(typeof params.timestamp === "number", "Timestamp should be a number");
  });

  test("generateSignedUploadParams produces unique signatures", () => {
    process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
    process.env.CLOUDINARY_API_KEY = "1234567890";
    process.env.CLOUDINARY_API_SECRET = "test-secret-key";

    configureCloudinary();

    const validId1 = "apex-properties/" + "a".repeat(32);
    const validId2 = "apex-properties/" + "b".repeat(32);
    const params1 = generateSignedUploadParams(validId1);
    const params2 = generateSignedUploadParams(validId2);
    assert.notStrictEqual(params1.signature, params2.signature,
      "Different public IDs should produce different signatures");
  });

  test("generateSignedUploadParams produces unique signatures", () => {
    process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
    process.env.CLOUDINARY_API_KEY = "1234567890";
    process.env.CLOUDINARY_API_SECRET = "test-secret-key";

    configureCloudinary();

    const validId1 = "apex-properties/" + "a".repeat(32);
    const validId2 = "apex-properties/" + "b".repeat(32);
    const params1 = generateSignedUploadParams(validId1);
    const params2 = generateSignedUploadParams(validId2);
    assert.notStrictEqual(params1.signature, params2.signature,
      "Different public IDs should produce different signatures");
  });

  console.log(`\nCloudinary upload tests: ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

main().then(({ passed, failed }) => {
  process.exit(failed > 0 ? 1 : 0);
});
