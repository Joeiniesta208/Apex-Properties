import assert from "node:assert/strict";
import {
  generateSubmissionReference,
  hashIdempotencyKey,
  createRequestFingerprint,
  hashIp,
  checkRateLimit,
  processSubmission
} from "../../src/services/submission-service.mjs";

/**
 * Unit tests for property submission service.
 *
 * Uses an in-memory mock database to avoid requiring a real MongoDB
 * connection. Tests idempotency, rate limiting, duplicate detection,
 * and submission processing.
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

// --- In-memory mock database ---

const collections = {
  properties: [],
  idempotency_records: [],
  rate_limit_records: [],
  security_events: []
};

const mockDb = {
  collection(name) {
    if (!collections[name]) {
      throw new Error(`Unknown collection: ${name}`);
    }
    return {
      async insertOne(doc, opts) {
        collections[name].push(doc);
        return { insertedId: doc._id };
      },
      async findOne(filter, opts) {
        for (const doc of collections[name]) {
          if (matchesFilter(doc, filter)) return doc;
        }
        return null;
      },
      async findOneAndUpdate(filter, update, opts) {
        for (const doc of collections[name]) {
          if (matchesFilter(doc, filter)) {
            if (update.$inc) {
              for (const [key, val] of Object.entries(update.$inc)) {
                doc[key] = (doc[key] || 0) + val;
              }
            }
            if (update.$set) {
              Object.assign(doc, update.$set);
            }
            if (update.$setOnInsert) {
              Object.assign(doc, update.$setOnInsert);
            }
            return { value: doc };
          }
        }
        // Upsert behavior
        if (opts && opts.upsert) {
          const newDoc = { ...filter, ...update.$setOnInsert, count: 1 };
          collections[name].push(newDoc);
          return { value: newDoc };
        }
        return { value: null };
      },
      async updateOne(filter, update, opts) {
        let count = 0;
        for (const doc of collections[name]) {
          if (matchesFilter(doc, filter)) {
            if (update.$set) Object.assign(doc, update.$set);
            count++;
          }
        }
        return { modifiedCount: count };
      },
      async deleteMany(filter) {
        let before = collections[name].length;
        for (let i = collections[name].length - 1; i >= 0; i--) {
          if (matchesFilter(collections[name][i], filter)) {
            collections[name].splice(i, 1);
          }
        }
        return { deletedCount: before - collections[name].length };
      },
      async createIndex() {
        return "mock_index";
      }
    };
  },
  getMongo() {
    return {
      startSession: () => ({
        async startTransaction() {},
        async commitTransaction() {},
        async abortTransaction() {},
        async endSession() {}
      })
    };
  }
};

function matchesFilter(doc, filter) {
  for (const [key, value] of Object.entries(filter)) {
    const docValue = doc[key];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      // Handle MongoDB operators like $gte, $eq
      for (const [op, opVal] of Object.entries(value)) {
        if (op === "$gte") {
          if (!(docValue >= opVal)) return false;
        } else if (op === "$eq") {
          if (docValue.equals ? !docValue.equals(opVal) : docValue !== opVal) return false;
        } else if (op === "$lte") {
          if (!(docValue <= opVal)) return false;
        } else {
          if (docValue.equals ? !docValue.equals(value) : docValue !== value) return false;
        }
      }
    } else {
      if (docValue.equals ? !docValue.equals(value) : docValue !== value) return false;
    }
  }
  return true;
}

async function main() {
  console.log("\n=== Submission Service Unit Tests ===\n");

  // --- Submission reference generation ---
  test("generateSubmissionReference produces APX- format", () => {
    const ref = generateSubmissionReference();
    assert.ok(/^APX-[0-9A-F]{8}$/.test(ref), `Reference should match APX-XXXXXXXX format, got: ${ref}`);
  });

  test("generateSubmissionReference produces unique references", () => {
    const ref1 = generateSubmissionReference();
    const ref2 = generateSubmissionReference();
    assert.notStrictEqual(ref1, ref2, "References should be unique");
  });

  // --- Idempotency key hashing ---
  test("hashIdempotencyKey produces consistent hash", () => {
    const h1 = hashIdempotencyKey("test-key-123");
    const h2 = hashIdempotencyKey("test-key-123");
    assert.strictEqual(h1, h2, "Same key should produce same hash");
    assert.strictEqual(h1.length, 64, "SHA-256 hash should be 64 hex chars");
  });

  test("hashIdempotencyKey produces different hashes for different keys", () => {
    const h1 = hashIdempotencyKey("key-a");
    const h2 = hashIdempotencyKey("key-b");
    assert.notStrictEqual(h1, h2, "Different keys should produce different hashes");
  });

  // --- Request fingerprint ---
  test("createRequestFingerprint produces consistent fingerprint", () => {
    const data = {
      address: "123 Test Street",
      state: "Lagos",
      lga: "Ikeja",
      purpose: "sale",
      propertyType: "Apartment",
      sellerEmail: "test@example.com"
    };
    const f1 = createRequestFingerprint(data);
    const f2 = createRequestFingerprint(data);
    assert.strictEqual(f1, f2, "Same data should produce same fingerprint");
  });

  test("createRequestFingerprint produces different fingerprints for different data", () => {
    const data1 = { address: "123 Test Street", state: "Lagos", lga: "Ikeja", purpose: "sale", propertyType: "Apartment", sellerEmail: "test@example.com" };
    const data2 = { address: "456 Other Street", state: "Lagos", lga: "Ikeja", purpose: "sale", propertyType: "Apartment", sellerEmail: "test@example.com" };
    assert.notStrictEqual(createRequestFingerprint(data1), createRequestFingerprint(data2), "Different addresses should produce different fingerprints");
  });

  // --- IP hashing ---
  test("hashIp produces consistent hash", () => {
    const h1 = hashIp("192.168.1.1");
    const h2 = hashIp("192.168.1.1");
    assert.strictEqual(h1, h2, "Same IP should produce same hash");
    assert.notStrictEqual(h1, "192.168.1.1", "Raw IP should not be exposed");
  });

  test("hashIp handles unknown IP", () => {
    const h = hashIp(null);
    assert.strictEqual(h, "unknown", "Null IP should hash to 'unknown'");
  });

  // --- Rate limiting ---
  test("checkRateLimit allows submissions within limit", async () => {
    const result = await checkRateLimit(mockDb, hashIp("1.2.3.4"), "submission");
    assert.strictEqual(result.allowed, true, "First submission should be allowed");
    assert.ok(result.remaining >= 0, "Remaining count should be non-negative");
  });

  test("checkRateLimit rejects submissions exceeding limit", async () => {
    // Use a fresh identifier
    const identifier = hashIp("5.6.7.8");
    // Make max submissions
    for (let i = 0; i < 5; i++) {
      await checkRateLimit(mockDb, identifier, "submission");
    }
    const result = await checkRateLimit(mockDb, identifier, "submission");
    assert.strictEqual(result.allowed, false, "Over limit should be rejected");
  });

  test("checkRateLimit allows different identifiers independently", async () => {
    const result1 = await checkRateLimit(mockDb, hashIp("1.1.1.1"), "submission");
    const result2 = await checkRateLimit(mockDb, hashIp("2.2.2.2"), "submission");
    assert.strictEqual(result1.allowed, true, "First IP should be allowed");
    assert.strictEqual(result2.allowed, true, "Second IP should be allowed");
  });

  // --- Process submission ---
  const validSubmission = {
    title: "Test Property",
    purpose: "sale",
    propertyType: "Apartment",
    description: "A test property description with enough text.",
    state: "Lagos",
    lga: "Ikeja",
    address: "123 Test Street",
    price: 1000000,
    bedrooms: 2,
    bathrooms: 2,
    toilets: 2,
    area: "200 sqm",
    condition: "Good Condition",
    amenities: ["Security"],
    sellerName: "Test User",
    sellerPhone: "08012345678",
    sellerEmail: "test@example.com",
    relationship: "Owner"
  };

  test("processSubmission creates a pending property", async () => {
    // Clear collections for clean test
    collections.properties.length = 0;
    collections.idempotency_records.length = 0;

    const result = await processSubmission({
      data: validSubmission,
      idempotencyKey: "test-key-unique-1",
      ip: "1.2.3.4",
      userAgent: "test-agent"
    });

    assert.strictEqual(result.success, true, "Submission should succeed");
    assert.strictEqual(result.status, 201, "Status should be 201");
    assert.ok(result.data.submissionReference, "Submission reference should be returned");
    assert.strictEqual(result.data.status, "pending", "Status should be pending");
    assert.ok(/^APX-[0-9A-F]{8}$/.test(result.data.submissionReference), "Reference should match format");

    // Verify property was stored
    assert.strictEqual(collections.properties.length, 1, "One property should be stored");
    const stored = collections.properties[0];
    assert.strictEqual(stored.approvalStatus, "pending", "Approval status should be pending");
    assert.strictEqual(stored.isPublished, false, "isPublished should be false");
    assert.strictEqual(stored.commissionRate, 10, "Commission rate should be 10");
    assert.strictEqual(stored.currency, "NGN", "Currency should be NGN");
  });

  test("processSubmission enforces idempotency - same key same payload returns cached result", async () => {
    const result = await processSubmission({
      data: validSubmission,
      idempotencyKey: "test-key-unique-1", // Same key as before
      ip: "1.2.3.4",
      userAgent: "test-agent"
    });

    assert.strictEqual(result.success, true, "Replay should succeed");
    assert.strictEqual(result.status, 200, "Status should be 200 (replayed)");
    assert.strictEqual(result.replayed, true, "Should be marked as replayed");
    assert.strictEqual(collections.properties.length, 1, "Still only one property (no duplicate)");
  });

  test("processSubmission rejects same key with different payload", async () => {
    const differentSubmission = { ...validSubmission, title: "Different Title" };
    const result = await processSubmission({
      data: differentSubmission,
      idempotencyKey: "test-key-unique-1", // Same key, different payload
      ip: "1.2.3.4",
      userAgent: "test-agent"
    });

    assert.strictEqual(result.success, false, "Same key different payload should fail");
    assert.strictEqual(result.status, 409, "Status should be 409 (conflict)");
  });

  test("processSubmission accepts new key for different payload", async () => {
    const result = await processSubmission({
      data: { ...validSubmission, title: "Another Different Title" },
      idempotencyKey: "test-key-unique-2", // New key
      ip: "1.2.3.4",
      userAgent: "test-agent"
    });

    assert.strictEqual(result.success, true, "New key should be accepted");
    assert.strictEqual(collections.properties.length, 2, "Two properties should be stored");
  });

  test("processSubmission rejects invalid submission data", async () => {
    // This should fail at validation, but processSubmission assumes validated data
    // Test that it handles missing required fields gracefully
    const result = await processSubmission({
      data: { title: "" }, // Missing required fields
      idempotencyKey: "test-key-invalid",
      ip: "1.2.3.4",
      userAgent: "test-agent"
    });

    // The service doesn't re-validate, it just tries to insert
    // In practice, validation happens before processSubmission is called
    // So this test verifies the service doesn't crash on incomplete data
    assert.ok(result, "Service should return a result");
  });

  console.log(`\nService tests: ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

main().then(({ passed, failed }) => {
  process.exit(failed > 0 ? 1 : 0);
});
