import assert from "node:assert/strict";
import { ObjectId } from "mongodb";
import {
  generateInspectionReference,
  validateObjectId,
  isValidEmail,
  validatePhoneNumber,
  parseWatDateTime,
  formatWatDate,
  formatWatTime,
  STATUS_TRANSITIONS,
  VALID_STATUSES
} from "../../src/services/inspection-service.mjs";

/**
 * Unit tests for property inspection booking service.
 *
 * Tests pure functions and validation logic that do not require
 * a database connection. Database-dependent functions (createInspectionRequest,
 * confirmInspection, etc.) are tested in integration tests.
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
  console.log("\n=== Inspection Service Unit Tests ===\n");

  // --- Reference generation ---

  test("generateInspectionReference produces correct format", () => {
    const ref = generateInspectionReference();
    assert.match(ref, /^APX-INS-[0-9A-F]{8}$/);
  });

  test("generateInspectionReference produces unique IDs", () => {
    const ref1 = generateInspectionReference();
    const ref2 = generateInspectionReference();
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
    assert.strictEqual(isValidEmail("user@"), false);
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
    assert.strictEqual(validatePhoneNumber("+234801234567"), null);
  });

  // --- WAT date/time conversion ---

  test("parseWatDateTime converts WAT to UTC", () => {
    const dt = parseWatDateTime("2026-12-25", "10:00");
    assert.ok(dt instanceof Date);
    // WAT 10:00 = UTC 09:00
    assert.strictEqual(dt.getUTCHours(), 9);
    assert.strictEqual(dt.getUTCMinutes(), 0);
  });

  test("parseWatDateTime rejects invalid formats", () => {
    assert.throws(() => parseWatDateTime("invalid", "10:00"), Error);
    assert.throws(() => parseWatDateTime("2026-12-25", "invalid"), Error);
    assert.throws(() => parseWatDateTime("", "10:00"), Error);
    assert.throws(() => parseWatDateTime("2026-12-25", ""), Error);
  });

  test("parseWatDateTime rejects invalid dates (Feb 30)", () => {
    assert.throws(() => parseWatDateTime("2026-02-30", "10:00"), Error);
  });

  test("formatWatDate and formatWatTime round-trip", () => {
    const utc = parseWatDateTime("2026-12-25", "10:00");
    assert.strictEqual(formatWatDate(utc), "2026-12-25");
    assert.strictEqual(formatWatTime(utc), "10:00");
  });

  test("formatWatDate handles UTC rollback to previous day", () => {
    // WAT 00:30 = UTC 23:30 previous day
    const utc = parseWatDateTime("2026-12-25", "00:30");
    assert.strictEqual(formatWatDate(utc), "2026-12-25");
    assert.strictEqual(formatWatTime(utc), "00:30");
  });

  // --- Status transitions ---

  test("STATUS_TRANSITIONS defines valid transitions", () => {
    assert.strictEqual(STATUS_TRANSITIONS.pending.confirm, "confirmed");
    assert.strictEqual(STATUS_TRANSITIONS.pending.cancel, "cancelled");
    assert.strictEqual(STATUS_TRANSITIONS.confirmed.reschedule, "rescheduled");
    assert.strictEqual(STATUS_TRANSITIONS.confirmed.complete, "completed");
    assert.strictEqual(STATUS_TRANSITIONS.confirmed.cancel, "cancelled");
    assert.strictEqual(STATUS_TRANSITIONS.rescheduled.confirm, "confirmed");
    assert.strictEqual(STATUS_TRANSITIONS.rescheduled.reschedule, "rescheduled");
    assert.strictEqual(STATUS_TRANSITIONS.rescheduled.cancel, "cancelled");
    assert.deepStrictEqual(STATUS_TRANSITIONS.completed, {});
    assert.deepStrictEqual(STATUS_TRANSITIONS.cancelled, {});
  });

  test("VALID_STATUSES contains all expected statuses", () => {
    assert.ok(VALID_STATUSES.has("pending"));
    assert.ok(VALID_STATUSES.has("confirmed"));
    assert.ok(VALID_STATUSES.has("rescheduled"));
    assert.ok(VALID_STATUSES.has("completed"));
    assert.ok(VALID_STATUSES.has("cancelled"));
    assert.strictEqual(VALID_STATUSES.size, 5);
  });

  console.log(`\nInspection service tests: ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

main().then(({ passed, failed }) => {
  process.exit(failed > 0 ? 1 : 0);
});
