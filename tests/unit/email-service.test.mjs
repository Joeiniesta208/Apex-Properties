import assert from "node:assert/strict";
import {
  isValidEmail,
  isValidSenderEmail,
  escapeEmailText,
  isSafeAppUrl,
  hashEmailForDisplay,
  DELIVERY_STATUS,
  EMAIL_CONFIGURED
} from "../../src/services/email-service.mjs";

/**
 * Unit tests for email provider abstraction service.
 *
 * Tests pure functions and validation logic that do not require
 * a database connection or email provider credentials.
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
  console.log("\n=== Email Service Unit Tests ===\n");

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
    assert.strictEqual(isValidEmail("user@"), false);
  });

  // --- Sender email validation ---

  test("isValidSenderEmail accepts valid sender emails", () => {
    assert.strictEqual(isValidSenderEmail("noreply@example.com"), true);
  });

  test("isValidSenderEmail rejects invalid sender emails", () => {
    assert.strictEqual(isValidSenderEmail(""), false);
    assert.strictEqual(isValidSenderEmail("invalid"), false);
  });

  // --- HTML escaping ---

  test("escapeEmailText escapes HTML special characters", () => {
    assert.strictEqual(escapeEmailText("<script>alert('xss')</script>"), "&lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;");
    assert.strictEqual(escapeEmailText("John & Jane"), "John &amp; Jane");
    assert.strictEqual(escapeEmailText('"quoted"'), "&quot;quoted&quot;");
  });

  test("escapeEmailText returns empty for null/undefined", () => {
    assert.strictEqual(escapeEmailText(null), "");
    assert.strictEqual(escapeEmailText(undefined), "");
  });

  // --- Safe URL validation ---

  test("isSafeAppUrl accepts safe URLs on configured domain", () => {
    assert.strictEqual(isSafeAppUrl("https://apex-properties.example.com/"), true);
    assert.strictEqual(isSafeAppUrl("https://apex-properties.example.com/properties"), true);
  });

  test("isSafeAppUrl rejects unsafe URLs", () => {
    assert.strictEqual(isSafeAppUrl(""), false);
    assert.strictEqual(isSafeAppUrl("javascript:alert(1)"), false);
    assert.strictEqual(isSafeAppUrl("https://evil.com/"), false);
    assert.strictEqual(isSafeAppUrl(null), false);
  });

  // --- Email hash for display ---

  test("hashEmailForDisplay produces consistent hash", () => {
    const hash1 = hashEmailForDisplay("test@example.com");
    const hash2 = hashEmailForDisplay("test@example.com");
    assert.strictEqual(hash1, hash2);
    assert.strictEqual(hash1.length, 12);
  });

  test("hashEmailForDisplay normalizes case", () => {
    assert.strictEqual(
      hashEmailForDisplay("Test@Example.com"),
      hashEmailForDisplay("test@example.com")
    );
  });

  // --- Delivery status constants ---

  test("DELIVERY_STATUS defines all expected states", () => {
    assert.strictEqual(DELIVERY_STATUS.QUEUED, "queued");
    assert.strictEqual(DELIVERY_STATUS.SENT, "sent");
    assert.strictEqual(DELIVERY_STATUS.FAILED, "failed");
    assert.strictEqual(DELIVERY_STATUS.RETRY_PENDING, "retry_pending");
    assert.strictEqual(DELIVERY_STATUS.PERMANENTLY_FAILED, "permanently_failed");
  });

  // --- EMAIL_CONFIGURED ---

  test("EMAIL_CONFIGURED is boolean", () => {
    assert.ok(typeof EMAIL_CONFIGURED === "boolean");
  });

  console.log(`\nEmail service tests: ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

main().then(({ passed, failed }) => {
  process.exit(failed > 0 ? 1 : 0);
});
