import assert from "node:assert/strict";
import { ObjectId } from "mongodb";

/**
 * Integration tests for customer enquiry service.
 *
 * These tests require a MongoDB connection (MONGODB_URI environment variable).
 * If MONGODB_URI is not set, tests are skipped.
 */

let passed = 0;
let failed = 0;
let skipped = 0;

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

function skip(name, reason) {
  skipped++;
  console.log(`  SKIP: ${name} — ${reason}`);
}

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.log("\n=== Enquiry Integration Tests (SKIPPED - no MONGODB_URI) ===\n");
  skip("All integration tests", "MONGODB_URI not configured");
  console.log(`\nEnquiry integration tests: ${passed} passed, ${failed} failed, ${skipped} skipped\n`);
  process.exit(0);
}

import { getDb } from "../../src/database/connection.mjs";
import {
  createEnquiry,
  getEnquiries,
  getEnquiryById,
  updateEnquiryStatus,
  updateEnquiryPriority,
  assignEnquiry,
  addEnquiryNote
} from "../../src/services/enquiry-service.mjs";

const collections = {
  contact_messages: [],
  properties: [],
  admins: [],
  rate_limit_records: [],
  security_events: []
};

let db;

async function main() {
  console.log("\n=== Enquiry Integration Tests ===\n");

  try {
    db = await getDb();
  } catch (error) {
    console.log(`  SKIP: All tests — Database connection failed: ${error.message}`);
    process.exit(0);
  }

  // Clean up collections
  await db.collection("contact_messages").deleteMany({});
  await db.collection("properties").deleteMany({});
  await db.collection("admins").deleteMany({});
  await db.collection("rate_limit_records").deleteMany({});
  await db.collection("security_events").deleteMany({});

  // Insert test property (published)
  const publishedProperty = {
    _id: new ObjectId(),
    submissionReference: "APX-A1B2C3D4",
    title: "Test Published Property",
    state: "Lagos",
    city: "Ikeja",
    neighbourhood: "GRA",
    approvalStatus: "approved",
    isPublished: true
  };
  await db.collection("properties").insertOne(publishedProperty);

  // Insert test property (unpublished)
  const unpublishedProperty = {
    _id: new ObjectId(),
    submissionReference: "APX-UNPUBLISHED",
    title: "Unpublished Property",
    state: "Lagos",
    approvalStatus: "approved",
    isPublished: false
  };
  await db.collection("properties").insertOne(unpublishedProperty);

  // Insert test property (pending)
  const pendingProperty = {
    _id: new ObjectId(),
    submissionReference: "APX-PENDING",
    title: "Pending Property",
    state: "Lagos",
    approvalStatus: "pending",
    isPublished: false
  };
  await db.collection("properties").insertOne(pendingProperty);

  // Insert test admin
  const testAdmin = {
    _id: new ObjectId(),
    email: "admin@example.com",
    role: "administrator",
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date()
  };
  await db.collection("admins").insertOne(testAdmin);

  const adminId = testAdmin._id.toString();
  const propertyId = publishedProperty._id.toString();

  // --- createEnquiry ---

  test("createEnquiry creates a new enquiry", async () => {
    const result = await createEnquiry({
      fullName: "John Doe",
      email: "john@example.com",
      phone: "08012345678",
      category: "General enquiry",
      message: "I would like to know more about your properties.",
      ip: "192.168.1.1"
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.status, 201);
    assert.match(result.data.enquiryReference, /^APX-ENQ-[0-9A-F]{8}$/);
    assert.strictEqual(result.data.status, "new");
    assert.strictEqual(result.data.priority, "normal");
  });

  test("createEnquiry rejects missing required fields", async () => {
    const result = await createEnquiry({
      fullName: "",
      email: "john@example.com",
      phone: "08012345678",
      category: "General enquiry",
      message: "Test message",
      ip: "192.168.1.2"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 400);
  });

  test("createEnquiry rejects invalid email", async () => {
    const result = await createEnquiry({
      fullName: "John Doe",
      email: "not-an-email",
      phone: "08012345678",
      category: "General enquiry",
      message: "Test message",
      ip: "192.168.1.3"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 400);
  });

  test("createEnquiry rejects invalid phone", async () => {
    const result = await createEnquiry({
      fullName: "John Doe",
      email: "john@example.com",
      phone: "invalid-phone",
      category: "General enquiry",
      message: "Test message",
      ip: "192.168.1.4"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 400);
  });

  test("createEnquiry rejects empty message", async () => {
    const result = await createEnquiry({
      fullName: "John Doe",
      email: "john@example.com",
      phone: "08012345678",
      category: "General enquiry",
      message: "   ",
      ip: "192.168.1.5"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 400);
  });

  test("createEnquiry rejects invalid property ID", async () => {
    const result = await createEnquiry({
      fullName: "John Doe",
      email: "john@example.com",
      phone: "08012345678",
      category: "Buying a property",
      message: "Interested in this property.",
      propertyId: "invalid-id",
      ip: "192.168.1.6"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 400);
  });

  test("createEnquiry rejects unpublished property", async () => {
    const result = await createEnquiry({
      fullName: "John Doe",
      email: "john@example.com",
      phone: "08012345678",
      category: "Buying a property",
      message: "Interested in this property.",
      propertyId: unpublishedProperty._id.toString(),
      ip: "192.168.1.7"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 409);
  });

  test("createEnquiry rejects pending property", async () => {
    const result = await createEnquiry({
      fullName: "John Doe",
      email: "john@example.com",
      phone: "08012345678",
      category: "Buying a property",
      message: "Interested in this property.",
      propertyId: pendingProperty._id.toString(),
      ip: "192.168.1.8"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 409);
  });

  test("createEnquiry accepts published property", async () => {
    const result = await createEnquiry({
      fullName: "Jane Smith",
      email: "jane@example.com",
      phone: "08012345678",
      category: "Buying a property",
      message: "Interested in this published property.",
      propertyId: propertyId,
      ip: "192.168.1.9"
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.status, 201);
  });

  // Get the first created enquiry for further tests
  const enquiryResult = await createEnquiry({
    fullName: "Alice Johnson",
    email: "alice@example.com",
    phone: "08012345678",
    category: "Renting a property",
    message: "Looking for a 2-bedroom apartment.",
    propertyId: propertyId,
    ip: "192.168.1.10"
  });

  const enquiryRef = enquiryResult.data.enquiryReference;
  const enquiryDoc = await db.collection("contact_messages").findOne({
    enquiryReference: enquiryRef
  });
  const enquiryId = enquiryDoc._id.toString();

  // --- getEnquiries ---

  test("getEnquiries returns created enquiries", async () => {
    const result = await getEnquiries({ page: 1, limit: 10 });

    assert.ok(result.total >= 2);
    assert.ok(result.enquiries.length >= 1);
    assert.ok(result.enquiries.some(e => e.enquiryReference === enquiryRef));
  });

  test("getEnquiries filters by status", async () => {
    const result = await getEnquiries({
      page: 1,
      limit: 10,
      filters: { status: "new" }
    });

    assert.ok(result.total >= 1);
    assert.ok(result.enquiries.every(e => e.status === "new"));
  });

  test("getEnquiries filters by category", async () => {
    const result = await getEnquiries({
      page: 1,
      limit: 10,
      filters: { category: "Renting a property" }
    });

    assert.ok(result.total >= 1);
    assert.ok(result.enquiries.every(e => e.category === "Renting a property"));
  });

  test("getEnquiries filters by priority", async () => {
    const result = await getEnquiries({
      page: 1,
      limit: 10,
      filters: { priority: "normal" }
    });

    assert.ok(result.total >= 1);
    assert.ok(result.enquiries.every(e => e.priority === "normal"));
  });

  test("getEnquiries searches by reference", async () => {
    const result = await getEnquiries({
      page: 1,
      limit: 10,
      filters: { search: enquiryRef.substring(0, 8) }
    });

    assert.ok(result.total >= 1);
    assert.ok(result.enquiries.some(e => e.enquiryReference === enquiryRef));
  });

  test("getEnquiries paginates", async () => {
    const result = await getEnquiries({ page: 1, limit: 5 });
    assert.ok(result.totalPages >= 1);
    assert.strictEqual(result.page, 1);
  });

  // --- getEnquiryById ---

  test("getEnquiryById returns enquiry details", async () => {
    const result = await getEnquiryById(enquiryId);

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.data.enquiryReference, enquiryRef);
    assert.strictEqual(result.data.customerName, "Alice Johnson");
    assert.strictEqual(result.data.status, "new");
  });

  test("getEnquiryById returns 404 for nonexistent enquiry", async () => {
    const result = await getEnquiryById(new ObjectId().toString());
    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 404);
  });

  // --- updateEnquiryStatus ---

  test("updateEnquiryStatus changes new to in_progress", async () => {
    const result = await updateEnquiryStatus(enquiryId, adminId, {
      newStatus: "in_progress"
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.data.status, "in_progress");
    assert.strictEqual(result.data.previousStatus, "new");
    assert.strictEqual(result.data.updatedBy, adminId);
  });

  test("updateEnquiryStatus rejects invalid transition", async () => {
    // Try to go from in_progress to closed (not allowed directly)
    const result = await updateEnquiryStatus(enquiryId, adminId, {
      newStatus: "closed"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 409);
  });

  test("updateEnquiryStatus returns 404 for nonexistent enquiry", async () => {
    const result = await updateEnquiryStatus(new ObjectId().toString(), adminId, {
      newStatus: "resolved"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 404);
  });

  // --- updateEnquiryPriority ---

  test("updateEnquiryPriority updates priority", async () => {
    const result = await updateEnquiryPriority(enquiryId, adminId, {
      newPriority: "high"
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.data.priority, "high");
    assert.strictEqual(result.data.previousPriority, "normal");
  });

  test("updateEnquiryPriority rejects invalid priority", async () => {
    const result = await updateEnquiryPriority(enquiryId, adminId, {
      newPriority: "critical"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 400);
  });

  // --- assignEnquiry ---

  test("assignEnquiry assigns to existing admin", async () => {
    const result = await assignEnquiry(enquiryId, adminId, {
      assignedAdminId: adminId
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.data.assignedAdminId, adminId);
    assert.strictEqual(result.data.assignedBy, adminId);
  });

  test("assignEnquiry rejects nonexistent admin", async () => {
    const result = await assignEnquiry(enquiryId, adminId, {
      assignedAdminId: new ObjectId().toString()
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 404);
  });

  // --- addEnquiryNote ---

  test("addEnquiryNote adds internal note", async () => {
    const result = await addEnquiryNote(enquiryId, adminId, {
      note: "Customer called back, interested in viewing."
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.data.note, "Customer called back, interested in viewing.");
    assert.strictEqual(result.data.addedBy, adminId);
  });

  test("addEnquiryNote rejects empty note", async () => {
    const result = await addEnquiryNote(enquiryId, adminId, {
      note: ""
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 400);
  });

  // Complete the status flow: in_progress -> resolved -> closed
  await updateEnquiryStatus(enquiryId, adminId, {
    newStatus: "awaiting_customer"
  });
  await updateEnquiryStatus(enquiryId, adminId, {
    newStatus: "in_progress"
  });
  await updateEnquiryStatus(enquiryId, adminId, {
    newStatus: "resolved"
  });
  await updateEnquiryStatus(enquiryId, adminId, {
    newStatus: "closed"
  });

  test("updateEnquiryStatus rejects changes to closed enquiry", async () => {
    const result = await updateEnquiryStatus(enquiryId, adminId, {
      newStatus: "in_progress"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 409);
  });

  // Clean up
  await db.collection("contact_messages").deleteMany({});
  await db.collection("properties").deleteMany({});
  await db.collection("admins").deleteMany({});
  await db.collection("rate_limit_records").deleteMany({});
  await db.collection("security_events").deleteMany({});

  console.log(`\nEnquiry integration tests: ${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(error => {
  console.error("Test suite error:", error.message);
  process.exit(1);
});
