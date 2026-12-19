import assert from "node:assert/strict";
import { resolveRateLimitSalt } from "../../src/services/submission-service.mjs";

/**
 * Unit tests for RATE_LIMIT_SALT validation.
 *
 * Verifies that the application fails securely when RATE_LIMIT_SALT is
 * missing, empty, or set to an insecure placeholder value.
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
  console.log("\n=== RATE_LIMIT_SALT Validation Tests ===\n");

  test("resolveRateLimitSalt throws when RATE_LIMIT_SALT env var is unset", () => {
    const originalSalt = process.env.RATE_LIMIT_SALT;
    delete process.env.RATE_LIMIT_SALT;
    assert.throws(
      () => resolveRateLimitSalt(),
      /RATE_LIMIT_SALT environment variable is required/
    );
    if (originalSalt !== undefined) {
      process.env.RATE_LIMIT_SALT = originalSalt;
    } else {
      delete process.env.RATE_LIMIT_SALT;
    }
  });

  test("resolveRateLimitSalt throws when salt is null", () => {
    assert.throws(
      () => resolveRateLimitSalt(null),
      /RATE_LIMIT_SALT environment variable is required/
    );
  });

  test("resolveRateLimitSalt throws when salt is empty string", () => {
    assert.throws(
      () => resolveRateLimitSalt(""),
      /RATE_LIMIT_SALT environment variable is required/
    );
  });

  test("resolveRateLimitSalt throws when salt is whitespace only", () => {
    assert.throws(
      () => resolveRateLimitSalt("   "),
      /RATE_LIMIT_SALT environment variable is required/
    );
  });

  test("resolveRateLimitSalt rejects placeholder 'default-salt-change-me'", () => {
    assert.throws(
      () => resolveRateLimitSalt("default-salt-change-me"),
      /must not be a default or placeholder value/
    );
  });

  test("resolveRateLimitSalt rejects placeholder 'change-me-immediately'", () => {
    assert.throws(
      () => resolveRateLimitSalt("change-me-immediately"),
      /must not be a default or placeholder value/
    );
  });

  test("resolveRateLimitSalt rejects placeholder 'change-me'", () => {
    assert.throws(
      () => resolveRateLimitSalt("change-me"),
      /must not be a default or placeholder value/
    );
  });

  test("resolveRateLimitSalt rejects placeholder 'default'", () => {
    assert.throws(
      () => resolveRateLimitSalt("default"),
      /must not be a default or placeholder value/
    );
  });

  test("resolveRateLimitSalt rejects placeholder 'salt'", () => {
    assert.throws(
      () => resolveRateLimitSalt("salt"),
      /must not be a default or placeholder value/
    );
  });

  test("resolveRateLimitSalt rejects placeholder '1234567890'", () => {
    assert.throws(
      () => resolveRateLimitSalt("1234567890"),
      /must not be a default or placeholder value/
    );
  });

  test("resolveRateLimitSalt accepts valid strong salt", () => {
    const result = resolveRateLimitSalt(
      "strong-random-salt-32-chars-minimum-abcdef123456"
    );
    assert.strictEqual(
      result,
      "strong-random-salt-32-chars-minimum-abcdef123456"
    );
  });

  test("resolveRateLimitSalt trims whitespace from valid salt", () => {
    const result = resolveRateLimitSalt("  strong-random-salt-32-chars-minimum-abcdef123456  ");
    assert.strictEqual(
      result,
      "strong-random-salt-32-chars-minimum-abcdef123456"
    );
  });

  test("resolveRateLimitSalt is case-insensitive for placeholder detection", () => {
    assert.throws(
      () => resolveRateLimitSalt("DEFAULT-SALT-CHANGE-ME"),
      /must not be a default or placeholder value/
    );
    assert.throws(
      () => resolveRateLimitSalt("Change-Me-Immediately"),
      /must not be a default or placeholder value/
    );
  });

  console.log(`\nRATE_LIMIT_SALT tests: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error("Test runner failed:", error.message);
  process.exit(1);
});
