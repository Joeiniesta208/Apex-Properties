import assert from "node:assert/strict";
import { ObjectId } from "mongodb";
import {
  generateEnquiryReference,
  validateObjectId,
  isValidEmail,
  validatePhoneNumber,
  validateCategory,
  validatePriority,
  VALID_STATUSES,
  VALID_PRIORITIES,
  VALID_CATEGORIES,
  STATUS_TRANSITIONS
} from "../../src/services/enquiry-service.mjs";

/**
 * Unit tests for customer enquiry service.
 *
 * Tests pure functions and validation logic that do not require
 * a database connection. Database-dependent functions (createEnquiry,
 * getEnquiries, updateEnquiryStatus, etc.) are tested in integration tests.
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
  console.log("\n=== Enquiry Service Unit Tests ===\n");

  // --- Reference generation ---

  test("generateEnquiryReference produces correct format", () => {
    const ref = generateEnquiryReference();
    assert.match(ref, /^APX-ENQ-[0-9A-F]{8}$/);
  });

  test("generateEnquiryReference produces unique IDs", () => {
    const ref1 = generateEnquiryReference();
    const ref2 = generateEnquiryReference();
    assert.notStrictEqual(ref1, ref2);
  });

  // --- ObjectId validation ---

  test("validateObjectId accepts valid ObjectId strings", () => {
    const oid = new ObjectId();
    const result = validateObjectId(oid.toString());
    assert.ok(result instanceof ObjectId);
  });

  test("validateObjectId rejects invalid strings", () => {
    assert.throws(() => validateObjectId("not-an-id"), Error);
    assert.throws(() => validateObjectId(""), Error);
    assert.throws(() => validateObjectId(null), Error);
  });

  // --- Email validation ---

  test("isValidEmail accepts valid emails", () => {
    assert.strictEqual(isValidEmail("test@example.com"), true);
    assert.strictEqual(isValidEmail("user.name@domain.co.uk"), true);
    assert.strictEqual(isValidEmail("admin+tag@company.org"), true);
  });

  test("isValidEmail rejects invalid emails", () => {
    assert.strictEqual(isValidEmail(""), false);
    assert.strictEqual(isValidEmail("not-an-email"), false);
    assert.strictEqual(isValidEmail("@domain.com"), false);
    assert.strictEqual(isValidEmail(null), false);
    assert.strictEqual(isValidEmail(undefined), false);
  });

  // --- Phone validation ---

  test("validatePhoneNumber accepts Nigerian formats", () => {
    assert.strictEqual(validatePhoneNumber("08012345678"), "+2348012345678");
    assert.strictEqual(validatePhoneNumber("+2348012345678"), "+2348012345678");
    assert.strictEqual(validatePhoneNumber("2348012345678"), "+2348012345678");
    assert.strictEqual(validatePhoneNumber("080 1234 5678"), "+2348012345678");
    assert.strictEqual(validatePhoneNumber("080-1234-5678"), "+2348012345678");
  });

  test("validatePhoneNumber rejects invalid phones", () => {
    assert.strictEqual(validatePhoneNumber(""), null);
    assert.strictEqual(validatePhoneNumber("123"), null);
    assert.strictEqual(validatePhoneNumber("0801234567"), null);
    assert.strictEqual(validatePhoneNumber(null), null);
    assert.strictEqual(validatePhoneNumber(undefined), null);
    assert.strictEqual(validatePhoneNumber("+1234567890"), null);
  });

  // --- Category validation ---

  test("validateCategory accepts valid categories", () => {
    assert.strictEqual(validateCategory("General enquiry"), "General enquiry");
    assert.strictEqual(validateCategory("Buying a property"), "Buying a property");
    assert.strictEqual(validateCategory("Renting a property"), "Renting a property");
    assert.strictEqual(validateCategory("Selling a property"), "Selling a property");
    assert.strictEqual(validateCategory("Listing a property"), "Listing a property");
    assert.strictEqual(validateCategory("Property management"), "Property management");
    assert.strictEqual(validateCategory("Partnership"), "Partnership");
    assert.strictEqual(validateCategory("Other"), "Other");
  });

  test("validateCategory rejects invalid categories", () => {
    assert.throws(() => validateCategory(""), Error);
    assert.throws(() => validateCategory("Invalid Category"), Error);
    assert.throws(() => validateCategory(null), Error);
  });

  // --- Priority validation ---

  test("validatePriority accepts valid priorities", () => {
    assert.strictEqual(validatePriority("low"), "low");
    assert.strictEqual(validatePriority("normal"), "normal");
    assert.strictEqual(validatePriority("high"), "high");
    assert.strictEqual(validatePriority("urgent"), "urgent");
  });

  test("validatePriority rejects invalid priorities", () => {
    assert.throws(() => validatePriority(""), Error);
    assert.throws(() => validatePriority("critical"), Error);
    assert.throws(() => validatePriority(null), Error);
  });

  // --- Status transitions ---

  test("STATUS_TRANSITIONS defines valid transitions", () => {
    // new -> in_progress, spam
    assert.strictEqual(STATUS_TRANSITIONS.new.set_in_progress, "in_progress");
    assert.strictEqual(STATUS_TRANSITIONS.new.set_spam, "spam");

    // in_progress -> awaiting_customer, resolved
    assert.strictEqual(STATUS_TRANSITIONS.in_progress.set_awaiting_customer, "awaiting_customer");
    assert.strictEqual(STATUS_TRANSITIONS.in_progress.set_resolved, "resolved");

    // awaiting_customer -> in_progress, resolved
    assert.strictEqual(STATUS_TRANSITIONS.awaiting_customer.set_in_progress, "in_progress");
    assert.strictEqual(STATUS_TRANSITIONS.awaiting_customer.set_resolved, "resolved");

    // resolved -> closed, in_progress
    assert.strictEqual(STATUS_TRANSITIONS.resolved.set_closed, "closed");
    assert.strictEqual(STATUS_TRANSITIONS.resolved.set_in_progress, "in_progress");

    // closed -> no transitions
    assert.deepStrictEqual(STATUS_TRANSITIONS.closed, {});

    // spam -> no transitions
    assert.deepStrictEqual(STATUS_TRANSITIONS.spam, {});
  });

  test("VALID_STATUSES contains all expected statuses", () => {
    assert.ok(VALID_STATUSES.has("new"));
    assert.ok(VALID_STATUSES.has("in_progress"));
    assert.ok(VALID_STATUSES.has("awaiting_customer"));
    assert.ok(VALID_STATUSES.has("resolved"));
    assert.ok(VALID_STATUSES.has("closed"));
    assert.ok(VALID_STATUSES.has("spam"));
    assert.strictEqual(VALID_STATUSES.size, 6);
  });

  test("VALID_PRIORITIES contains all expected priorities", () => {
    assert.ok(VALID_PRIORITIES.has("low"));
    assert.ok(VALID_PRIORITIES.has("normal"));
    assert.ok(VALID_PRIORITIES.has("high"));
    assert.ok(VALID_PRIORITIES.has("urgent"));
    assert.strictEqual(VALID_PRIORITIES.size, 4);
  });

  test("VALID_CATEGORIES contains all expected categories", () => {
    assert.ok(VALID_CATEGORIES.has("General enquiry"));
    assert.ok(VALID_CATEGORIES.has("Buying a property"));
    assert.ok(VALID_CATEGORIES.has("Renting a property"));
    assert.ok(VALID_CATEGORIES.has("Selling a property"));
    assert.ok(VALID_CATEGORIES.has("Listing a property"));
    assert.ok(VALID_CATEGORIES.has("Property management"));
    assert.ok(VALID_CATEGORIES.has("Partnership"));
    assert.ok(VALID_CATEGORIES.has("Other"));
    assert.strictEqual(VALID_CATEGORIES.size, 8);
  });

  console.log(`\nEnquiry service tests: ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

main().then(({ passed, failed }) => {
  process.exit(failed > 0 ? 1 : 0);
});
