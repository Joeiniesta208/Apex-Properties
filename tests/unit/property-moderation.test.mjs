import assert from "node:assert/strict";
import { ObjectId } from "mongodb";
import {
  getPropertyById,
  approveProperty,
  rejectProperty,
  publishProperty,
  unpublishProperty,
  getPublishedProperties,
  getPublishedPropertyById,
  validateObjectId,
  sanitizePropertyForResponse
} from "../../src/services/property-moderation.service.mjs";

/**
 * Unit tests for property moderation service.
 *
 * Uses an in-memory mock database to avoid requiring a real MongoDB
 * connection. Tests property details retrieval, approval, rejection,
 * moderation history, and concurrency protection.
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
        let matchedIndex = -1;
        for (let i = 0; i < collections[name].length; i++) {
          if (matchesFilter(collections[name][i], filter)) {
            matchedIndex = i;
            break;
          }
        }
        if (matchedIndex === -1) {
          return { value: null };
        }
        const doc = collections[name][matchedIndex];
        if (update.$set) {
          Object.assign(doc, update.$set);
        }
        if (update.$push) {
          for (const [key, val] of Object.entries(update.$push)) {
            if (!doc[key]) doc[key] = [];
            doc[key].push(val);
          }
        }
        return { value: doc };
      },
      async find(filter, opts) {
        let results = collections[name].filter(doc => matchesFilter(doc, filter));

        // Apply sort
        if (opts && opts.sort) {
          const sortFields = Object.entries(opts.sort);
          results.sort((a, b) => {
            for (const [field, direction] of sortFields) {
              const aVal = a[field];
              const bVal = b[field];
              if (aVal < bVal) return direction === 1 ? -1 : 1;
              if (aVal > bVal) return direction === 1 ? 1 : -1;
            }
            return 0;
          });
        }

        // Apply skip
        if (opts && opts.skip) {
          results = results.slice(opts.skip);
        }

        // Apply limit
        if (opts && opts.limit) {
          results = results.slice(0, opts.limit);
        }

        // Apply projection
        if (opts && opts.project) {
          results = results.map(doc => {
            const projected = {};
            for (const [key, include] of Object.entries(opts.project)) {
              if (include === 1) {
                projected[key] = doc[key];
              }
            }
            return projected;
          });
        }

        return {
          async toArray() {
            return results;
          }
        };
      },
      async countDocuments(filter) {
        return collections[name].filter(doc => matchesFilter(doc, filter)).length;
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
  console.log("\n=== Property Moderation Service Unit Tests ===\n");

  const validProperty = {
    _id: new ObjectId(),
    submissionReference: "APX-A1B2C3D4",
    title: "Test Property",
    description: "A test property description with enough text.",
    propertyType: "Apartment",
    purpose: "sale",
    askingPrice: 1000000,
    currency: "NGN",
    bedrooms: 2,
    bathrooms: 2,
    toilets: 2,
    areaSize: "200 sqm",
    areaUnit: "sqm",
    condition: "Good Condition",
    amenities: ["Security"],
    state: "Lagos",
    lga: "Ikeja",
    city: "123 Test Street",
    neighbourhood: "123 Test Street",
    fullAddress: "123 Test Street",
    submitterName: "Test User",
    submitterPhone: "08012345678",
    submitterEmail: "test@example.com",
    submitterRelationship: "Owner",
    submittedAt: new Date(),
    updatedAt: new Date(),
    approvalStatus: "pending",
    isPublished: false,
    commissionRate: 10,
    images: [],
    _fingerprint: "fake-fingerprint-hash"
  };

  // --- ObjectId validation ---
  test("validateObjectId accepts valid ObjectId strings", () => {
    const oid = new ObjectId();
    const result = validateObjectId(oid.toString());
    assert.ok(result instanceof ObjectId, "Should return ObjectId");
  });

  test("validateObjectId rejects invalid strings", () => {
    assert.throws(() => validateObjectId("not-an-id"), Error);
    assert.throws(() => validateObjectId(""), Error);
    assert.throws(() => validateObjectId(null), Error);
  });

  // --- getPropertyById ---
  test("getPropertyById returns property details", async () => {
    collections.properties.length = 0;
    collections.properties.push(validProperty);

    const result = await getPropertyById(validProperty._id.toString());
    assert.strictEqual(result.success, true, "Property retrieval should succeed");
    assert.ok(result.property, "Property should be returned");
    assert.strictEqual(result.property.submissionReference, "APX-A1B2C3D4");
    assert.strictEqual(result.property.approvalStatus, "pending");
    assert.strictEqual(result.property.isPublished, false);
    assert.strictEqual(result.property._fingerprint, undefined, "Internal fingerprint should be excluded");
  });

  test("getPropertyById returns 404 for non-existent property", async () => {
    collections.properties.length = 0;
    const fakeId = new ObjectId().toString();
    const result = await getPropertyById(fakeId);
    assert.strictEqual(result.success, false, "Non-existent property should fail");
    assert.strictEqual(result.status, 404, "Status should be 404");
    assert.ok(result.error, "Error message should be present");
  });

  test("getPropertyById returns 400 for invalid ID", async () => {
    const result = await getPropertyById("not-a-valid-id");
    assert.strictEqual(result.success, false, "Invalid ID should fail");
    assert.strictEqual(result.status, 400, "Status should be 400");
  });

  // --- approveProperty ---
  test("approveProperty approves a pending property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    const result = await approveProperty(validProperty._id.toString(), "admin-123");

    assert.strictEqual(result.success, true, "Approval should succeed");
    assert.strictEqual(result.status, 200, "Status should be 200");
    assert.strictEqual(result.data.approvalStatus, "approved", "Status should be approved");
    assert.strictEqual(result.data.isPublished, false, "isPublished should remain false");
    assert.ok(result.data.approvedAt, "Approved timestamp should be set");
    assert.strictEqual(result.data.approvedBy, "admin-123", "Admin ID should be recorded");

    // Verify property was updated
    const stored = collections.properties[0];
    assert.strictEqual(stored.approvalStatus, "approved");
    assert.strictEqual(stored.isPublished, false);
    assert.strictEqual(stored.approvedBy, "admin-123");
    assert.ok(stored.approvedAt, "Approved timestamp should be stored");
    assert.strictEqual(stored.moderationHistory.length, 1, "One moderation entry should exist");
    assert.strictEqual(stored.moderationHistory[0].action, "approved");
    assert.strictEqual(stored.moderationHistory[0].adminId, "admin-123");
    assert.strictEqual(stored.moderationHistory[0].previousStatus, "pending");
    assert.strictEqual(stored.moderationHistory[0].newStatus, "approved");
  });

  test("approveProperty records administrative note", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    const result = await approveProperty(validProperty._id.toString(), "admin-123", {
      note: "Property details verified and look correct."
    });

    assert.strictEqual(result.success, true);
    const stored = collections.properties[0];
    assert.strictEqual(stored.moderationHistory[0].note, "Property details verified and look correct.");
  });

  test("approveProperty rejects already approved property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "approved" });

    const result = await approveProperty(validProperty._id.toString(), "admin-123");

    assert.strictEqual(result.success, false, "Already approved property should fail");
    assert.strictEqual(result.status, 409, "Status should be 409");
  });

  test("approveProperty rejects already rejected property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "rejected" });

    const result = await approveProperty(validProperty._id.toString(), "admin-123");

    assert.strictEqual(result.success, false, "Rejected property should not be approvable");
    assert.strictEqual(result.status, 409, "Status should be 409");
  });

  // --- rejectProperty ---
  test("rejectProperty rejects a pending property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    const result = await rejectProperty(validProperty._id.toString(), "admin-123", {
      rejectionReason: "Property details are incomplete and location cannot be verified."
    });

    assert.strictEqual(result.success, true, "Rejection should succeed");
    assert.strictEqual(result.status, 200, "Status should be 200");
    assert.strictEqual(result.data.approvalStatus, "rejected", "Status should be rejected");
    assert.strictEqual(result.data.isPublished, false, "isPublished should remain false");
    assert.strictEqual(result.data.rejectionReason, "Property details are incomplete and location cannot be verified.");
    assert.ok(result.data.rejectedAt, "Rejected timestamp should be set");
    assert.strictEqual(result.data.rejectedBy, "admin-123", "Admin ID should be recorded");

    const stored = collections.properties[0];
    assert.strictEqual(stored.approvalStatus, "rejected");
    assert.strictEqual(stored.rejectionReason, "Property details are incomplete and location cannot be verified.");
    assert.strictEqual(stored.moderationHistory[0].action, "rejected");
    assert.strictEqual(stored.moderationHistory[0].rejectionReason, "Property details are incomplete and location cannot be verified.");
  });

  test("rejectProperty requires a rejection reason", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    assert.throws(() => {
      rejectProperty(validProperty._id.toString(), "admin-123", { rejectionReason: "" });
    }, Error, "Empty rejection reason should throw");
  });

  test("rejectProperty requires a sufficiently long rejection reason", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    assert.throws(() => {
      rejectProperty(validProperty._id.toString(), "admin-123", {
        rejectionReason: "Too short"
      });
    }, Error, "Short rejection reason should throw");
  });

  test("rejectProperty rejects already rejected property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "rejected" });

    const result = await rejectProperty(validProperty._id.toString(), "admin-123", {
      rejectionReason: "This property should not be rejected again."
    });

    assert.strictEqual(result.success, false, "Already rejected property should fail");
    assert.strictEqual(result.status, 409, "Status should be 409");
  });

  test("rejectProperty rejects already approved property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "approved" });

    const result = await rejectProperty(validProperty._id.toString(), "admin-123", {
      rejectionReason: "This property is already approved."
    });

    assert.strictEqual(result.success, false, "Approved property should not be rejectable");
    assert.strictEqual(result.status, 409, "Status should be 409");
  });

  // --- publishProperty ---
  test("publishProperty publishes an approved unpublished property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "approved", isPublished: false });

    const result = await publishProperty(validProperty._id.toString(), "admin-123");

    assert.strictEqual(result.success, true, "Publish should succeed");
    assert.strictEqual(result.status, 200, "Status should be 200");
    assert.strictEqual(result.data.isPublished, true, "isPublished should be true");
    assert.ok(result.data.publishedAt, "Published timestamp should be set");
    assert.strictEqual(result.data.publishedBy, "admin-123", "Admin ID should be recorded");

    const stored = collections.properties[0];
    assert.strictEqual(stored.isPublished, true);
    assert.strictEqual(stored.publishedBy, "admin-123");
    assert.ok(stored.publishedAt, "Published timestamp should be stored");
    assert.strictEqual(stored.approvalStatus, "approved", "approvalStatus should remain approved");
    assert.strictEqual(stored.moderationHistory.length, 1, "One moderation entry should exist");
    assert.strictEqual(stored.moderationHistory[0].action, "published");
  });

  test("publishProperty records administrative note", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "approved", isPublished: false });

    const result = await publishProperty(validProperty._id.toString(), "admin-123", {
      note: "Property verified and ready for public listing."
    });

    assert.strictEqual(result.success, true);
    const stored = collections.properties[0];
    assert.strictEqual(stored.moderationHistory[0].note, "Property verified and ready for public listing.");
  });

  test("publishProperty rejects non-approved property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "pending", isPublished: false });

    const result = await publishProperty(validProperty._id.toString(), "admin-123");

    assert.strictEqual(result.success, false, "Non-approved property should not be publishable");
    assert.strictEqual(result.status, 409, "Status should be 409");
  });

  test("publishProperty rejects already published property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "approved", isPublished: true });

    const result = await publishProperty(validProperty._id.toString(), "admin-123");

    assert.strictEqual(result.success, false, "Already published property should not be publishable again");
    assert.strictEqual(result.status, 409, "Status should be 409");
  });

  test("publishProperty returns 404 for non-existent property", async () => {
    collections.properties.length = 0;
    const fakeId = new ObjectId().toString();

    const result = await publishProperty(fakeId, "admin-123");

    assert.strictEqual(result.success, false, "Non-existent property should fail");
    assert.strictEqual(result.status, 404, "Status should be 404");
  });

  test("publishProperty returns 400 for invalid ID", async () => {
    const result = await publishProperty("not-a-valid-id", "admin-123");

    assert.strictEqual(result.success, false, "Invalid ID should fail");
    assert.strictEqual(result.status, 400, "Status should be 400");
  });

  // --- unpublishProperty ---
  test("unpublishProperty unpublishes an approved published property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "approved", isPublished: true });

    const result = await unpublishProperty(validProperty._id.toString(), "admin-123");

    assert.strictEqual(result.success, true, "Unpublish should succeed");
    assert.strictEqual(result.status, 200, "Status should be 200");
    assert.strictEqual(result.data.isPublished, false, "isPublished should be false");
    assert.ok(result.data.unpublishedAt, "Unpublished timestamp should be set");
    assert.strictEqual(result.data.unpublishedBy, "admin-123", "Admin ID should be recorded");

    const stored = collections.properties[0];
    assert.strictEqual(stored.isPublished, false);
    assert.strictEqual(stored.unpublishedBy, "admin-123");
    assert.ok(stored.unpublishedAt, "Unpublished timestamp should be stored");
    assert.strictEqual(stored.approvalStatus, "approved", "approvalStatus should remain approved");
    assert.strictEqual(stored.moderationHistory.length, 1, "One moderation entry should exist");
    assert.strictEqual(stored.moderationHistory[0].action, "unpublished");
  });

  test("unpublishProperty records administrative note", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "approved", isPublished: true });

    const result = await unpublishProperty(validProperty._id.toString(), "admin-123", {
      note: "Temporarily removing from public listing."
    });

    assert.strictEqual(result.success, true);
    const stored = collections.properties[0];
    assert.strictEqual(stored.moderationHistory[0].note, "Temporarily removing from public listing.");
  });

  test("unpublishProperty rejects non-published property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "approved", isPublished: false });

    const result = await unpublishProperty(validProperty._id.toString(), "admin-123");

    assert.strictEqual(result.success, false, "Non-published property should not be unpublishable");
    assert.strictEqual(result.status, 409, "Status should be 409");
  });

  test("unpublishProperty rejects unapproved property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, approvalStatus: "pending", isPublished: true });

    const result = await unpublishProperty(validProperty._id.toString(), "admin-123");

    assert.strictEqual(result.success, false, "Unapproved property should not be unpublishable");
    assert.strictEqual(result.status, 409, "Status should be 409");
  });

  test("unpublishProperty returns 404 for non-existent property", async () => {
    collections.properties.length = 0;
    const fakeId = new ObjectId().toString();

    const result = await unpublishProperty(fakeId, "admin-123");

    assert.strictEqual(result.success, false, "Non-existent property should fail");
    assert.strictEqual(result.status, 404, "Status should be 404");
  });

  test("unpublishProperty returns 400 for invalid ID", async () => {
    const result = await unpublishProperty("not-a-valid-id", "admin-123");

    assert.strictEqual(result.success, false, "Invalid ID should fail");
    assert.strictEqual(result.status, 400, "Status should be 400");
  });

  // --- getPublishedProperties ---
  test("getPublishedProperties returns only approved published properties", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, submissionReference: "APX-001", approvalStatus: "approved", isPublished: true, state: "Lagos" });
    collections.properties.push({ ...validProperty, submissionReference: "APX-002", approvalStatus: "approved", isPublished: false, state: "Lagos" });
    collections.properties.push({ ...validProperty, submissionReference: "APX-003", approvalStatus: "pending", isPublished: true, state: "Lagos" });
    collections.properties.push({ ...validProperty, submissionReference: "APX-004", approvalStatus: "approved", isPublished: true, state: "Abuja" });

    const result = await getPublishedProperties({ page: 1, limit: 10 });

    assert.strictEqual(result.properties.length, 2, "Should return only approved + published properties");
    assert.strictEqual(result.total, 2, "Total should be 2");
    assert.strictEqual(result.page, 1);
    assert.strictEqual(result.totalPages, 1);
    assert.ok(result.properties.every(p => p.approvalStatus === "approved" && p.isPublished === true));
  });

  test("getPublishedProperties supports pagination", async () => {
    collections.properties.length = 0;
    for (let i = 1; i <= 15; i++) {
      collections.properties.push({ ...validProperty, submissionReference: `APX-${String(i).padStart(3, "0")}`, approvalStatus: "approved", isPublished: true, state: "Lagos" });
    }

    const page1 = await getPublishedProperties({ page: 1, limit: 5 });
    const page2 = await getPublishedProperties({ page: 2, limit: 5 });
    const page3 = await getPublishedProperties({ page: 3, limit: 5 });

    assert.strictEqual(page1.properties.length, 5, "Page 1 should have 5 properties");
    assert.strictEqual(page1.totalPages, 3, "Should have 3 total pages");
    assert.strictEqual(page2.properties.length, 5, "Page 2 should have 5 properties");
    assert.strictEqual(page3.properties.length, 5, "Page 3 should have 5 properties");
  });

  test("getPublishedProperties supports state filter", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, submissionReference: "APX-001", approvalStatus: "approved", isPublished: true, state: "Lagos" });
    collections.properties.push({ ...validProperty, submissionReference: "APX-002", approvalStatus: "approved", isPublished: true, state: "Abuja" });

    const result = await getPublishedProperties({ page: 1, limit: 10, filters: { state: "Lagos" } });

    assert.strictEqual(result.properties.length, 1, "Should return only Lagos properties");
    assert.strictEqual(result.properties[0].state, "Lagos");
  });

  test("getPublishedProperties supports purpose filter", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, submissionReference: "APX-001", approvalStatus: "approved", isPublished: true, purpose: "sale" });
    collections.properties.push({ ...validProperty, submissionReference: "APX-002", approvalStatus: "approved", isPublished: true, purpose: "rent" });

    const result = await getPublishedProperties({ page: 1, limit: 10, filters: { purpose: "sale" } });

    assert.strictEqual(result.properties.length, 1, "Should return only sale properties");
    assert.strictEqual(result.properties[0].purpose, "sale");
  });

  test("getPublishedProperties supports price range filter", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, submissionReference: "APX-001", approvalStatus: "approved", isPublished: true, askingPrice: 50000000 });
    collections.properties.push({ ...validProperty, submissionReference: "APX-002", approvalStatus: "approved", isPublished: true, askingPrice: 150000000 });

    const result = await getPublishedProperties({
      page: 1,
      limit: 10,
      filters: { minPrice: 60000000, maxPrice: 140000000 }
    });

    assert.strictEqual(result.properties.length, 0, "Should return no properties outside price range");

    const result2 = await getPublishedProperties({
      page: 1,
      limit: 10,
      filters: { minPrice: 40000000, maxPrice: 100000000 }
    });

    assert.strictEqual(result2.properties.length, 1, "Should return properties within price range");
    assert.strictEqual(result2.properties[0].askingPrice, 50000000);
  });

  test("getPublishedProperties supports minBedrooms filter", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, submissionReference: "APX-001", approvalStatus: "approved", isPublished: true, bedrooms: 2 });
    collections.properties.push({ ...validProperty, submissionReference: "APX-002", approvalStatus: "approved", isPublished: true, bedrooms: 4 });

    const result = await getPublishedProperties({ page: 1, limit: 10, filters: { minBedrooms: 3 } });

    assert.strictEqual(result.properties.length, 1, "Should return only properties with 3+ bedrooms");
    assert.strictEqual(result.properties[0].bedrooms, 4);
  });

  test("getPublishedProperties excludes internal fields", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, submissionReference: "APX-001", approvalStatus: "approved", isPublished: true, _fingerprint: "secret-hash" });

    const result = await getPublishedProperties({ page: 1, limit: 10 });

    assert.strictEqual(result.properties[0]._fingerprint, undefined, "_fingerprint should be excluded");
    assert.strictEqual(result.properties[0]._id, undefined, "_id should be excluded");
  });

  // --- getPublishedPropertyById ---
  test("getPublishedPropertyById returns published property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, submissionReference: "APX-001", approvalStatus: "approved", isPublished: true });

    const result = await getPublishedPropertyById(validProperty._id.toString());

    assert.strictEqual(result.success, true, "Published property should be found");
    assert.ok(result.property, "Property should be returned");
    assert.strictEqual(result.property.submissionReference, "APX-001");
    assert.strictEqual(result.property._fingerprint, undefined, "Internal fingerprint should be excluded");
  });

  test("getPublishedPropertyById returns 404 for unpublished property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, submissionReference: "APX-001", approvalStatus: "approved", isPublished: false });

    const result = await getPublishedPropertyById(validProperty._id.toString());

    assert.strictEqual(result.success, false, "Unpublished property should not be found");
    assert.strictEqual(result.status, 404, "Status should be 404");
  });

  test("getPublishedPropertyById returns 404 for non-approved property", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty, submissionReference: "APX-001", approvalStatus: "pending", isPublished: true });

    const result = await getPublishedPropertyById(validProperty._id.toString());

    assert.strictEqual(result.success, false, "Non-approved property should not be found");
    assert.strictEqual(result.status, 404, "Status should be 404");
  });

  test("getPublishedPropertyById returns 404 for non-existent property", async () => {
    collections.properties.length = 0;
    const fakeId = new ObjectId().toString();

    const result = await getPublishedPropertyById(fakeId);

    assert.strictEqual(result.success, false, "Non-existent property should fail");
    assert.strictEqual(result.status, 404, "Status should be 404");
  });

  test("getPublishedPropertyById returns 400 for invalid ID", async () => {
    const result = await getPublishedPropertyById("not-a-valid-id");

    assert.strictEqual(result.success, false, "Invalid ID should fail");
    assert.strictEqual(result.status, 400, "Status should be 400");
  });

  // --- Moderation history integrity ---
  test("moderation history preserves previous entries", async () => {
    collections.properties.length = 0;
    collections.properties.push({ ...validProperty });

    // First approve
    await approveProperty(validProperty._id.toString(), "admin-1", { note: "First look." });

    // Then reject (should fail since already approved)
    const rejectResult = await rejectProperty(validProperty._id.toString(), "admin-2", {
      rejectionReason: "Cannot reject an already approved property."
    });
    assert.strictEqual(rejectResult.success, false, "Rejecting approved property should fail");

    const stored = collections.properties[0];
    assert.strictEqual(stored.moderationHistory.length, 1, "Only one moderation entry should exist");
    assert.strictEqual(stored.moderationHistory[0].action, "approved");
  });

  // --- sanitizePropertyForResponse ---
  test("sanitizePropertyForResponse excludes _fingerprint", () => {
    const prop = { ...validProperty, _fingerprint: "secret-hash" };
    const sanitized = sanitizePropertyForResponse(prop);
    assert.strictEqual(sanitized._fingerprint, undefined, "Internal fingerprint should be excluded");
    assert.strictEqual(sanitized.submissionReference, "APX-A1B2C3D4", "Other fields should be preserved");
  });

  console.log(`\nModeration service tests: ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

main().then(({ passed, failed }) => {
  process.exit(failed > 0 ? 1 : 0);
});
