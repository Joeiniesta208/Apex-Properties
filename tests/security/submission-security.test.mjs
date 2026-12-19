import assert from "node:assert/strict";
import {
  hashIdempotencyKey,
  createRequestFingerprint,
  hashIp,
  checkRateLimit,
  processSubmission,
  logSecurityEvent
} from "../../src/services/submission-service.mjs";

/**
 * Security tests for property submission:
 * - Rate limiting
 * - Idempotency
 * - Duplicate detection
 * - Security event logging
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
      for (const [op, opVal] of Object.entries(value)) {
        if (op === "$gte") {
          if (!(docValue >= opVal)) return false;
        } else if (op === "$eq") {
          if (docValue.equals ? !docValue.equals(opVal) : docValue !== opVal) return false;
        } else if (op === "$lte") {
          if (!(docValue <= opVal)) return false;
        } else if (op === "$or") {
          // Handle $or operator
          const orMatches = opVal.some((subFilter) => matchesFilter(doc, subFilter));
          if (!orMatches) return false;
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
  console.log("\n=== Submission Security Tests ===\n");

  // --- Rate limiting ---
  test("rate limiting allows submissions within configured limit", async () => {
    collections.rate_limit_records.length = 0;
    const identifier = hashIp("10.0.0.1");
    for (let i = 0; i < 5; i++) {
      const result = await checkRateLimit(mockDb, identifier, "submission");
      assert.strictEqual(result.allowed, true, `Submission ${i + 1} should be allowed`);
    }
  });

  test("rate limiting rejects submissions exceeding limit", async () => {
    const identifier = hashIp("10.0.0.2");
    // Clear rate limit records for this IP first
    for (let i = 0; i < 5; i++) {
      await checkRateLimit(mockDb, identifier, "submission");
    }
    const result = await checkRateLimit(mockDb, identifier, "submission");
    assert.strictEqual(result.allowed, false, "Over limit should be rejected");
    assert.ok(result.resetAt, "Reset time should be provided");
  });

  test("rate limiting allows different IPs independently", async () => {
    const result1 = await checkRateLimit(mockDb, hashIp("10.0.0.3"), "submission");
    const result2 = await checkRateLimit(mockDb, hashIp("10.0.0.4"), "submission");
    assert.strictEqual(result1.allowed, true, "IP 1 should be allowed");
    assert.strictEqual(result2.allowed, true, "IP 2 should be allowed");
  });

  // --- Idempotency ---
  test("idempotency key hashing produces consistent results", () => {
    const h1 = hashIdempotencyKey("my-key");
    const h2 = hashIdempotencyKey("my-key");
    assert.strictEqual(h1, h2, "Same key should produce same hash");
    assert.notStrictEqual(h1, "my-key", "Raw key should not be exposed");
  });

  test("same key same payload creates one property (idempotent)", async () => {
    collections.properties.length = 0;
    collections.idempotency_records.length = 0;

    const submissionData = {
      title: "Idempotent Test Property",
      purpose: "sale",
      propertyType: "Apartment",
      description: "A test property for idempotency testing.",
      state: "Lagos",
      lga: "Ikeja",
      address: "123 Idempotency Street",
      price: 1000000,
      bedrooms: 2,
      bathrooms: 2,
      toilets: 2,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "idempotent@example.com",
      relationship: "Owner"
    };

    const key = "idempotent-key-123";

    // First submission
    const result1 = await processSubmission({
      data: submissionData,
      idempotencyKey: key,
      ip: "10.0.0.5",
      userAgent: "test-agent"
    });
    assert.strictEqual(result1.success, true, "First submission should succeed");
    assert.strictEqual(result1.status, 201, "First submission should be 201");

    // Second submission with same key and payload
    const result2 = await processSubmission({
      data: submissionData,
      idempotencyKey: key,
      ip: "10.0.0.5",
      userAgent: "test-agent"
    });
    assert.strictEqual(result2.success, true, "Replay should succeed");
    assert.strictEqual(result2.status, 200, "Replay should be 200");
    assert.strictEqual(result2.replayed, true, "Should be marked as replayed");

    // Only one property should exist
    assert.strictEqual(collections.properties.length, 1, "Only one property should exist");
    assert.strictEqual(collections.idempotency_records.length, 1, "One idempotency record should exist");
  });

  test("same key different payload returns 409 conflict", async () => {
    const key = "idempotent-key-conflict";
    const data1 = {
      title: "Original Title",
      purpose: "sale",
      propertyType: "Apartment",
      description: "Original description with enough text here.",
      state: "Lagos",
      lga: "Ikeja",
      address: "123 Conflict Street",
      price: 1000000,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "conflict@example.com",
      relationship: "Owner"
    };
    const data2 = {
      title: "Changed Title",
      purpose: "sale",
      propertyType: "Apartment",
      description: "Changed description with enough text here.",
      state: "Lagos",
      lga: "Ikeja",
      address: "123 Conflict Street",
      price: 2000000,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "conflict@example.com",
      relationship: "Owner"
    };

    // First submission
    await processSubmission({
      data: data1,
      idempotencyKey: key,
      ip: "10.0.0.6",
      userAgent: "test-agent"
    });

    // Second submission with same key but different payload
    const result = await processSubmission({
      data: data2,
      idempotencyKey: key,
      ip: "10.0.0.6",
      userAgent: "test-agent"
    });
    assert.strictEqual(result.success, false, "Conflict should fail");
    assert.strictEqual(result.status, 409, "Status should be 409");
  });

  // --- Duplicate detection ---
  test("likely duplicate submission is detected", async () => {
    collections.properties.length = 0;
    collections.idempotency_records.length = 0;

    const submissionData = {
      title: "Duplicate Test Property",
      purpose: "sale",
      propertyType: "Apartment",
      description: "A test property for duplicate detection.",
      state: "Lagos",
      lga: "Ikeja",
      address: "123 Duplicate Street",
      price: 1000000,
      bedrooms: 2,
      bathrooms: 2,
      toilets: 2,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "duplicate@example.com",
      relationship: "Owner"
    };

    // First submission
    const result1 = await processSubmission({
      data: submissionData,
      idempotencyKey: "duplicate-key-1",
      ip: "10.0.0.7",
      userAgent: "test-agent"
    });
    assert.strictEqual(result1.success, true, "First submission should succeed");

    // Second submission with same email and address (likely duplicate)
    const result2 = await processSubmission({
      data: { ...submissionData, title: "Different Title Same Location" },
      idempotencyKey: "duplicate-key-2", // Different key
      ip: "10.0.0.8",
      userAgent: "test-agent"
    });
    assert.strictEqual(result2.success, false, "Likely duplicate should fail");
    assert.strictEqual(result2.status, 409, "Status should be 409");
    assert.strictEqual(result2.duplicate, true, "Should be flagged as duplicate");
  });

  test("legitimate different properties are not rejected as duplicates", async () => {
    const data1 = {
      title: "Property One",
      purpose: "sale",
      propertyType: "Apartment",
      description: "First property description with enough text here.",
      state: "Lagos",
      lga: "Ikeja",
      address: "123 Unique Street One",
      price: 1000000,
      bedrooms: 2,
      bathrooms: 2,
      toilets: 2,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "unique@example.com",
      relationship: "Owner"
    };

    const data2 = {
      title: "Property Two",
      purpose: "rent",
      propertyType: "Duplex",
      description: "Second property description with enough text here.",
      state: "Abuja",
      lga: "AMAC",
      address: "456 Unique Street Two",
      price: 2000000,
      bedrooms: 3,
      bathrooms: 2,
      toilets: 3,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "unique@example.com",
      relationship: "Owner"
    };

    // First submission
    const result1 = await processSubmission({
      data: data1,
      idempotencyKey: "legit-key-1",
      ip: "10.0.0.9",
      userAgent: "test-agent"
    });
    assert.strictEqual(result1.success, true, "First submission should succeed");

    // Second submission with same email but different property
    const result2 = await processSubmission({
      data: data2,
      idempotencyKey: "legit-key-2",
      ip: "10.0.0.9",
      userAgent: "test-agent"
    });
    assert.strictEqual(result2.success, true, "Different property should not be rejected");
  });

  // --- Security event logging ---
  test("security events are logged for rate limit violations", async () => {
    collections.security_events.length = 0;
    collections.rate_limit_records.length = 0;

    const identifier = hashIp("10.0.0.10");
    // Exhaust rate limit
    for (let i = 0; i < 5; i++) {
      await checkRateLimit(mockDb, identifier, "submission");
    }
    await checkRateLimit(mockDb, identifier, "submission"); // This should trigger logging

    assert.ok(collections.security_events.length > 0, "Security event should be logged");
    assert.strictEqual(collections.security_events[0].eventType, "rate_limit_exceeded", "Event type should be rate_limit_exceeded");
  });

  test("security event logging does not expose raw IP", async () => {
    collections.security_events.length = 0;

    await logSecurityEvent(mockDb, {
      eventType: "test_event",
      ip: hashIp("10.0.0.11"),
      userAgent: "test-agent",
      action: "test_action"
    });

    const event = collections.security_events[0];
    assert.notStrictEqual(event.ip, "10.0.0.11", "Raw IP should not be stored");
    assert.strictEqual(event.ip.length, 64, "Hashed IP should be 64 chars");
  });

  console.log(`\nSecurity tests: ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

main().then(({ passed, failed }) => {
  process.exit(failed > 0 ? 1 : 0);
});
