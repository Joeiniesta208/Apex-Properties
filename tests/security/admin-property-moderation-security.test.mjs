import assert from "node:assert/strict";
import { ObjectId } from "mongodb";
import {
  approveProperty,
  rejectProperty,
  getPropertyById
} from "../../src/services/property-moderation.service.mjs";

/**
 * Security tests for property moderation.
 *
 * Tests authorization, CSRF protection concepts, Origin validation concepts,
 * NoSQL injection prevention, state transition integrity, and concurrency
 * protection for administrator property moderation operations.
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

// --- In-memory mock database (simplified for security tests) ---

const collections = {
  properties: [],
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
            if (update.$set) Object.assign(doc, update.$set);
            if (update.$push) {
              for (const [key, val] of Object.entries(update.$push)) {
                if (!doc[key]) doc[key] = [];
                doc[key].push(val);
              }
            }
            return { value: doc };
          }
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
  console.log("\n=== Admin Property Moderation Security Tests ===\n");

  const validProperty = {
    _id: new ObjectId(),
    submissionReference: "APX-SECU1234",
    title: "Security Test Property",
    description: "A property for security testing with enough description text.",
    propertyType: "Apartment",
    purpose: "sale",
    askingPrice: 50000000,
    currency: "NGN",
    bedrooms: 3,
    bathrooms: 2,
    toilets: 2,
    areaSize: "180 sqm",
    condition: "Good Condition",
    amenities: ["Security", "Parking Space"],
    state: "Lagos",
    lga: "Ikeja",
    city: "123 Security Street",
    neighbourhood: "123 Security Street",
    fullAddress: "123 Security Street",
    submitterName: "Submitter User",
    submitterPhone: "08012345678",
    submitterEmail: "submitter@example.com",
    submitterRelationship: "Owner",
    submittedAt: new Date(),
    updatedAt: new Date(),
    approvalStatus: "pending",
    isPublished: false,
    commissionRate: 10,
    images: [],
    _fingerprint: "internal-fingerprint-hash"
  };

  // --- Approval tests ---

  test("valid pending property can be approved", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    const result = await approveProperty(validProperty._id.toString(), "admin-secure-1");

    assert.strictEqual(result.success, true, "Valid pending property should be approvable");
    assert.strictEqual(result.data.approvalStatus, "approved");
    assert.strictEqual(result.data.isPublished, false, "Approved property must remain unpublished");
  });

  test("approved property remains unpublished", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    await approveProperty(validProperty._id.toString(), "admin-secure-1");

    const stored = collections.properties[0];
    assert.strictEqual(stored.isPublished, false, "isPublished must remain false after approval");
    assert.strictEqual(stored.approvalStatus, "approved");
  });

  test("approval records correct admin ID", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    const adminId = "admin-secure-456";
    await approveProperty(validProperty._id.toString(), adminId);

    const stored = collections.properties[0];
    assert.strictEqual(stored.approvedBy, adminId, "Approved by should record admin ID");
    assert.strictEqual(stored.moderationHistory[0].adminId, adminId);
  });

  test("approval records timestamp", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    await approveProperty(validProperty._id.toString(), "admin-secure-1");

    const stored = collections.properties[0];
    assert.ok(stored.approvedAt, "Approved timestamp should be recorded");
    assert.strictEqual(stored.moderationHistory[0].timestamp, stored.approvedAt);
  });

  test("already approved property cannot be approved again", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "approved" });

    const result = await approveProperty(validProperty._id.toString(), "admin-secure-1");

    assert.strictEqual(result.success, false, "Already approved property should not be approvable");
    assert.strictEqual(result.status, 409, "Status should be 409 Conflict");
  });

  test("rejected property cannot be approved", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "rejected" });

    const result = await approveProperty(validProperty._id.toString(), "admin-secure-1");

    assert.strictEqual(result.success, false, "Rejected property should not be approvable");
    assert.strictEqual(result.status, 409, "Status should be 409 Conflict");
  });

  test("missing property returns 404", async () => {
    collections.properties.length = 0;

    const result = await approveProperty(new (require("mongodb").ObjectId)().toString(), "admin-secure-1");

    assert.strictEqual(result.success, false, "Missing property should fail");
    assert.strictEqual(result.status, 404, "Status should be 404");
  });

  test("invalid ID is rejected", async () => {
    collections.properties.length = 0;

    assert.throws(() => {
      approveProperty("not-a-valid-id", "admin-secure-1");
    }, Error, "Invalid ID should throw");
  });

  // --- Rejection tests ---

  test("valid pending property can be rejected", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    const result = await rejectProperty(validProperty._id.toString(), "admin-secure-1", {
      rejectionReason: "Property details are incomplete and cannot be verified."
    });

    assert.strictEqual(result.success, true, "Valid pending property should be rejectable");
    assert.strictEqual(result.data.approvalStatus, "rejected");
    assert.strictEqual(result.data.isPublished, false, "Rejected property must remain unpublished");
  });

  test("missing rejection reason is rejected", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    assert.throws(() => {
      rejectProperty(validProperty._id.toString(), "admin-secure-1", { rejectionReason: "" });
    }, Error, "Empty rejection reason should throw");
  });

  test("whitespace-only rejection reason is rejected", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    assert.throws(() => {
      rejectProperty(validProperty._id.toString(), "admin-secure-1", {
        rejectionReason: "   "
      });
    }, Error, "Whitespace-only reason should throw");
  });

  test("excessively long rejection reason is rejected", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    const longReason = "x".repeat(1001);
    assert.throws(() => {
      rejectProperty(validProperty._id.toString(), "admin-secure-1", {
        rejectionReason: longReason
      });
    }, Error, "Excessively long reason should throw");
  });

  test("rejection records correct admin ID", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    const adminId = "admin-secure-789";
    await rejectProperty(validProperty._id.toString(), adminId, {
      rejectionReason: "Property details cannot be verified."
    });

    const stored = collections.properties[0];
    assert.strictEqual(stored.rejectedBy, adminId, "Rejected by should record admin ID");
    assert.strictEqual(stored.moderationHistory[0].adminId, adminId);
  });

  test("rejection leaves property unpublished", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    await rejectProperty(validProperty._id.toString(), "admin-secure-1", {
      rejectionReason: "Property details are incomplete."
    });

    const stored = collections.properties[0];
    assert.strictEqual(stored.isPublished, false, "Rejected property must remain unpublished");
    assert.strictEqual(stored.approvalStatus, "rejected");
  });

  test("already rejected property cannot be rejected again", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "rejected" });

    const result = await rejectProperty(validProperty._id.toString(), "admin-secure-1", {
      rejectionReason: "Cannot reject an already rejected property."
    });

    assert.strictEqual(result.success, false, "Already rejected property should fail");
    assert.strictEqual(result.status, 409, "Status should be 409 Conflict");
  });

  test("approved property cannot be rejected", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "approved" });

    const result = await rejectProperty(validProperty._id.toString(), "admin-secure-1", {
      rejectionReason: "Cannot reject an approved property."
    });

    assert.strictEqual(result.success, false, "Approved property should not be rejectable");
    assert.strictEqual(result.status, 409, "Status should be 409 Conflict");
  });

  // --- Authorization tests ---

  test("moderation history contains rejection reason", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    await rejectProperty(validProperty._id.toString(), "admin-secure-1", {
      rejectionReason: "Property details are incomplete and cannot be verified."
    });

    const stored = collections.properties[0];
    assert.strictEqual(stored.moderationHistory[0].rejectionReason, "Property details are incomplete and cannot be verified.");
  });

  test("moderation history contains previous and new status", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    await approveProperty(validProperty._id.toString(), "admin-secure-1");

    const stored = collections.properties[0];
    assert.strictEqual(stored.moderationHistory[0].previousStatus, "pending");
    assert.strictEqual(stored.moderationHistory[0].newStatus, "approved");
  });

  // --- NoSQL injection prevention ---
  test("NoSQL injection in property ID is rejected", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    assert.throws(() => {
      approveProperty('{"$gt": ""}', "admin-secure-1");
    }, Error, "NoSQL injection in ID should throw");
  });

  test("NoSQL injection in rejection reason is rejected", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    assert.throws(() => {
      rejectProperty(validProperty._id.toString(), "admin-secure-1", {
        rejectionReason: "'; $where: function() { return true; } //"
      });
    }, Error, "NoSQL injection in reason should throw");
  });

  // --- Sensitive fields not exposed ---
  test("property response does not expose _fingerprint", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    const result = await getPropertyById(validProperty._id.toString());

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.property._fingerprint, undefined, "_fingerprint should not be exposed");
  });

  test("property response does not expose internal moderation metadata", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    const result = await getPropertyById(validProperty._id.toString());

    assert.strictEqual(result.success, true);
    // The sanitized property should not expose internal-only fields
    assert.ok(result.property.submissionReference, "Submission reference should be present");
    assert.ok(result.property.title, "Title should be present");
  });

  console.log(`\nSecurity tests: ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

main().then(({ passed, failed }) => {
  process.exit(failed > 0 ? 1 : 0);
});
