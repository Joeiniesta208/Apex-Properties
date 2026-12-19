import assert from "node:assert/strict";
import { ObjectId } from "mongodb";

/**
 * Integration tests for property inspection booking service.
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
  console.log("\n=== Inspection Integration Tests (SKIPPED - no MONGODB_URI) ===\n");
  skip("All integration tests", "MONGODB_URI not configured");
  console.log(`\nInspection integration tests: ${passed} passed, ${failed} failed, ${skipped} skipped\n`);
  process.exit(0);
}

import { getDb } from "../../src/database/connection.mjs";
import {
  createInspectionRequest,
  getInspections,
  getInspectionById,
  confirmInspection,
  rescheduleInspection,
  cancelInspection,
  completeInspection
} from "../../src/services/inspection-service.mjs";

const collections = {
  inspections: [],
  properties: [],
  rate_limit_records: [],
  security_events: []
};

let db;

async function main() {
  console.log("\n=== Inspection Integration Tests ===\n");

  try {
    db = await getDb();
  } catch (error) {
    console.log(`  SKIP: All tests — Database connection failed: ${error.message}`);
    process.exit(0);
  }

  const validProperty = {
    _id: new ObjectId(),
    submissionReference: "APX-A1B2C3D4",
    title: "Test Property",
    state: "Lagos",
    city: "Ikeja",
    neighbourhood: "GRA",
    approvalStatus: "approved",
    isPublished: true
  };

  // Clean up collections
  await db.collection("properties").deleteMany({});
  await db.collection("inspections").deleteMany({});
  await db.collection("rate_limit_records").deleteMany({});
  await db.collection("security_events").deleteMany({});

  // Insert test property
  await db.collection("properties").insertOne(validProperty);

  const propertyId = validProperty._id.toString();

  // --- createInspectionRequest ---

  test("createInspectionRequest creates a pending inspection", async () => {
    const result = await createInspectionRequest({
      propertyId,
      visitorName: "John Doe",
      visitorEmail: "john@example.com",
      visitorPhone: "08012345678",
      preferredDate: "2026-12-25",
      preferredTime: "10:00",
      message: "Please show me the property.",
      ip: "192.168.1.1"
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.status, 201);
    assert.match(result.data.inspectionReference, /^APX-INS-[0-9A-F]{8}$/);
    assert.strictEqual(result.data.status, "pending");
    assert.ok(result.data.preferredDate);
    assert.ok(result.data.preferredTime);
  });

  test("createInspectionRequest rejects unpublished property", async () => {
    // Insert an unpublished property
    const unpublishedProperty = {
      _id: new ObjectId(),
      submissionReference: "APX-UNPUBLISHED",
      title: "Unpublished Property",
      state: "Lagos",
      approvalStatus: "approved",
      isPublished: false
    };
    await db.collection("properties").insertOne(unpublishedProperty);

    const result = await createInspectionRequest({
      propertyId: unpublishedProperty._id.toString(),
      visitorName: "Jane Doe",
      visitorEmail: "jane@example.com",
      visitorPhone: "08012345678",
      preferredDate: "2026-12-25",
      preferredTime: "10:00",
      ip: "192.168.1.2"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 409);
  });

  test("createInspectionRequest rejects pending property", async () => {
    const pendingProperty = {
      _id: new ObjectId(),
      submissionReference: "APX-PENDING",
      title: "Pending Property",
      state: "Lagos",
      approvalStatus: "pending",
      isPublished: false
    };
    await db.collection("properties").insertOne(pendingProperty);

    const result = await createInspectionRequest({
      propertyId: pendingProperty._id.toString(),
      visitorName: "Bob Smith",
      visitorEmail: "bob@example.com",
      visitorPhone: "08012345678",
      preferredDate: "2026-12-25",
      preferredTime: "10:00",
      ip: "192.168.1.3"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 409);
  });

  test("createInspectionRequest rejects nonexistent property", async () => {
    const result = await createInspectionRequest({
      propertyId: new ObjectId().toString(),
      visitorName: "Test User",
      visitorEmail: "test@example.com",
      visitorPhone: "08012345678",
      preferredDate: "2026-12-25",
      preferredTime: "10:00",
      ip: "192.168.1.4"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 404);
  });

  test("createInspectionRequest rejects past date", async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yStr = yesterday.toISOString().split("T")[0];

    const result = await createInspectionRequest({
      propertyId,
      visitorName: "Test User",
      visitorEmail: "test@example.com",
      visitorPhone: "08012345678",
      preferredDate: yStr,
      preferredTime: "10:00",
      ip: "192.168.1.5"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 400);
  });

  test("createInspectionRequest rejects invalid email", async () => {
    const result = await createInspectionRequest({
      propertyId,
      visitorName: "Test User",
      visitorEmail: "not-an-email",
      visitorPhone: "08012345678",
      preferredDate: "2026-12-25",
      preferredTime: "10:00",
      ip: "192.168.1.6"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 400);
  });

  test("createInspectionRequest rejects invalid phone", async () => {
    const result = await createInspectionRequest({
      propertyId,
      visitorName: "Test User",
      visitorEmail: "test@example.com",
      visitorPhone: "invalid-phone",
      preferredDate: "2026-12-25",
      preferredTime: "10:00",
      ip: "192.168.1.7"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 400);
  });

  // Get the created inspection for further tests
  const inspectionResult = await createInspectionRequest({
    propertyId,
    visitorName: "Alice Johnson",
    visitorEmail: "alice@example.com",
    visitorPhone: "08012345678",
    preferredDate: "2026-12-26",
    preferredTime: "14:00",
    message: "Viewing request",
    ip: "192.168.1.8"
  });

  const inspectionRef = inspectionResult.data.inspectionReference;
  const inspectionDoc = await db.collection("inspections").findOne({
    inspectionReference: inspectionRef
  });
  const inspectionId = inspectionDoc._id.toString();

  // --- getInspections ---

  test("getInspections returns created inspection", async () => {
    const result = await getInspections({ page: 1, limit: 10 });

    assert.strictEqual(result.total, 1);
    assert.strictEqual(result.inspections.length, 1);
    assert.strictEqual(result.inspections[0].inspectionReference, inspectionRef);
    assert.strictEqual(result.inspections[0].status, "pending");
  });

  test("getInspections filters by status", async () => {
    const result = await getInspections({
      page: 1,
      limit: 10,
      filters: { status: "pending" }
    });

    assert.strictEqual(result.total, 1);

    const result2 = await getInspections({
      page: 1,
      limit: 10,
      filters: { status: "confirmed" }
    });

    assert.strictEqual(result2.total, 0);
  });

  test("getInspections searches by reference", async () => {
    const result = await getInspections({
      page: 1,
      limit: 10,
      filters: { search: inspectionRef.substring(0, 8) }
    });

    assert.strictEqual(result.total, 1);
  });

  test("getInspections paginates", async () => {
    const result = await getInspections({ page: 1, limit: 5 });
    assert.strictEqual(result.totalPages, 1);
    assert.strictEqual(result.page, 1);
  });

  // --- getInspectionById ---

  test("getInspectionById returns inspection details", async () => {
    const result = await getInspectionById(inspectionId);

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.data.inspectionReference, inspectionRef);
    assert.strictEqual(result.data.visitorName, "Alice Johnson");
    assert.strictEqual(result.data.status, "pending");
  });

  test("getInspectionById returns 404 for nonexistent inspection", async () => {
    const result = await getInspectionById(new ObjectId().toString());
    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 404);
  });

  // --- confirmInspection ---

  test("confirmInspection confirms a pending inspection", async () => {
    const result = await confirmInspection(inspectionId, "admin-123", {
      confirmedDate: "2026-12-26",
      confirmedTime: "14:00",
      notes: "Confirmed for Saturday viewing."
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.data.status, "confirmed");
    assert.strictEqual(result.data.confirmedDate, "2026-12-26");
    assert.strictEqual(result.data.confirmedTime, "14:00");
    assert.strictEqual(result.data.confirmedBy, "admin-123");
  });

  test("confirmInspection rejects already confirmed inspection", async () => {
    const result = await confirmInspection(inspectionId, "admin-123", {
      confirmedDate: "2026-12-27",
      confirmedTime: "10:00"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 409);
  });

  // --- rescheduleInspection ---

  test("rescheduleInspection reschedules a confirmed inspection", async () => {
    const result = await rescheduleInspection(inspectionId, "admin-123", {
      newDate: "2026-12-27",
      newTime: "11:00",
      notes: "Rescheduled to Sunday morning."
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.data.status, "rescheduled");
    assert.strictEqual(result.data.confirmedDate, "2026-12-27");
    assert.strictEqual(result.data.confirmedTime, "11:00");
  });

  test("rescheduleInspection rejects completed inspection", async () => {
    // First complete a different inspection
    const completedResult = await createInspectionRequest({
      propertyId,
      visitorName: "Temp User",
      visitorEmail: "temp@example.com",
      visitorPhone: "08012345678",
      preferredDate: "2026-12-28",
      preferredTime: "09:00",
      ip: "192.168.1.9"
    });
    const completedDoc = await db.collection("inspections").findOne({
      inspectionReference: completedResult.data.inspectionReference
    });

    await confirmInspection(completedDoc._id.toString(), "admin-123", {
      confirmedDate: "2026-12-28",
      confirmedTime: "09:00"
    });
    await completeInspection(completedDoc._id.toString(), "admin-123");

    const result = await rescheduleInspection(completedDoc._id.toString(), "admin-123", {
      newDate: "2026-12-29",
      newTime: "10:00"
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 409);
  });

  // --- cancelInspection ---

  test("cancelInspection cancels a rescheduled inspection", async () => {
    const result = await cancelInspection(inspectionId, "admin-123", {
      reason: "Client no longer interested.",
      notes: "Property sold to another buyer."
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.data.status, "cancelled");
  });

  test("cancelInspection requires reason", async () => {
    // Create a new pending inspection
    const pendingResult = await createInspectionRequest({
      propertyId,
      visitorName: "Temp Cancel",
      visitorEmail: "cancel@example.com",
      visitorPhone: "08012345678",
      preferredDate: "2026-12-29",
      preferredTime: "10:00",
      ip: "192.168.1.10"
    });
    const pendingDoc = await db.collection("inspections").findOne({
      inspectionReference: pendingResult.data.inspectionReference
    });

    const result = await cancelInspection(pendingDoc._id.toString(), "admin-123", {
      reason: ""
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 400);
  });

  // --- completeInspection ---

  test("completeInspection completes a confirmed inspection", async () => {
    // Create and confirm a fresh inspection
    const confirmResult = await createInspectionRequest({
      propertyId,
      visitorName: "To Complete",
      visitorEmail: "complete@example.com",
      visitorPhone: "08012345678",
      preferredDate: "2026-12-30",
      preferredTime: "10:00",
      ip: "192.168.1.11"
    });
    const confirmDoc = await db.collection("inspections").findOne({
      inspectionReference: confirmResult.data.inspectionReference
    });

    await confirmInspection(confirmDoc._id.toString(), "admin-123", {
      confirmedDate: "2026-12-30",
      confirmedTime: "10:00"
    });

    const result = await completeInspection(confirmDoc._id.toString(), "admin-123");

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.data.status, "completed");
  });

  test("completeInspection rejects already completed inspection", async () => {
    // Create, confirm, and complete an inspection
    const completeResult = await createInspectionRequest({
      propertyId,
      visitorName: "Double Complete",
      visitorEmail: "double@example.com",
      visitorPhone: "08012345678",
      preferredDate: "2026-12-31",
      preferredTime: "10:00",
      ip: "192.168.1.12"
    });
    const completeDoc = await db.collection("inspections").findOne({
      inspectionReference: completeResult.data.inspectionReference
    });

    await confirmInspection(completeDoc._id.toString(), "admin-123", {
      confirmedDate: "2026-12-31",
      confirmedTime: "10:00"
    });
    await completeInspection(completeDoc._id.toString(), "admin-123");

    const result = await completeInspection(completeDoc._id.toString(), "admin-123");

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.status, 409);
  });

  // Clean up
  await db.collection("properties").deleteMany({});
  await db.collection("inspections").deleteMany({});
  await db.collection("rate_limit_records").deleteMany({});
  await db.collection("security_events").deleteMany({});

  console.log(`\nInspection integration tests: ${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(error => {
  console.error("Test suite error:", error.message);
  process.exit(1);
});
