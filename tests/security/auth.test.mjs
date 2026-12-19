import assert from "node:assert/strict";
import {
  generateCsrfToken,
  validateCsrfToken,
  signCsrfToken,
  isOriginTrusted,
} from "../../src/security/middleware.mjs";

/**
 * Security tests for authentication CSRF and Origin protection.
 *
 * These tests do not require a database connection.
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
  console.log("\n=== Authentication Security Tests ===\n");

  // CSRF token generation
  test("generateCsrfToken produces unique tokens", () => {
    const t1 = generateCsrfToken();
    const t2 = generateCsrfToken();
    assert.notStrictEqual(t1, t2, "CSRF tokens should be unique");
    assert.ok(/^[a-zA-Z0-9_-]+$/.test(t1), "CSRF token should be base64url-safe");
  });

  test("signCsrfToken produces deterministic signatures", () => {
    const s1 = signCsrfToken("token123", "secret123");
    const s2 = signCsrfToken("token123", "secret123");
    assert.strictEqual(s1, s2, "Same inputs should produce same signature");
  });

  test("signCsrfToken produces different signatures for different secrets", () => {
    const s1 = signCsrfToken("token", "secretA");
    const s2 = signCsrfToken("token", "secretB");
    assert.notStrictEqual(s1, s2, "Different secrets should differ");
  });

  // CSRF validation
  test("validateCsrfToken returns true for matching token/signature", () => {
    const token = generateCsrfToken();
    assert.strictEqual(validateCsrfToken(token, token), true, "Matching tokens should validate");
  });

  test("validateCsrfToken returns false for wrong secret", () => {
    const token = generateCsrfToken();
    assert.strictEqual(validateCsrfToken(token, "different-token"), false, "Non-matching tokens should not validate");
  });

  test("validateCsrfToken returns false for empty token", () => {
    assert.strictEqual(validateCsrfToken("", "secret"), false, "Empty token should not validate");
    assert.strictEqual(validateCsrfToken(null, "secret"), false, "Null token should not validate");
    assert.strictEqual(validateCsrfToken(undefined, "secret"), false, "Undefined token should not validate");
  });

  // Origin validation
  test("isOriginTrusted returns true when no trusted origins configured (dev mode)", () => {
    // Save and clear env
    const saved = process.env.TRUSTED_ORIGINS;
    delete process.env.TRUSTED_ORIGINS;
    // Clear the module cache by re-evaluating... 
    // Since isOriginTrusted reads env at call time, this should work
    assert.strictEqual(isOriginTrusted("https://anything.example.com"), true, "Dev mode should allow all origins");
    if (saved !== undefined) process.env.TRUSTED_ORIGINS = saved;
    else delete process.env.TRUSTED_ORIGINS;
  });

  test("isOriginTrusted validates against configured origins", () => {
    const saved = process.env.TRUSTED_ORIGINS;
    process.env.TRUSTED_ORIGINS = "https://apex.example.com,https://www.apex.example.com";
    // Need to re-test with fresh module state. Since the module reads env at call time:
    assert.strictEqual(isOriginTrusted("https://apex.example.com"), true, "Trusted origin should be allowed");
    assert.strictEqual(isOriginTrusted("https://www.apex.example.com"), true, "Second trusted origin should be allowed");
    assert.strictEqual(isOriginTrusted("https://evil.example.com"), false, "Untrusted origin should be rejected");
    assert.strictEqual(isOriginTrusted(null), false, "Null origin should be rejected when origins configured");
    if (saved !== undefined) process.env.TRUSTED_ORIGINS = saved;
    else delete process.env.TRUSTED_ORIGINS;
  });

  test("isOriginTrusted rejects null when origins configured", () => {
    const saved = process.env.TRUSTED_ORIGINS;
    process.env.TRUSTED_ORIGINS = "https://apex.example.com";
    assert.strictEqual(isOriginTrusted(null), false, "Null origin should be rejected");
    if (saved !== undefined) process.env.TRUSTED_ORIGINS = saved;
    else delete process.env.TRUSTED_ORIGINS;
  });

  console.log(`\nSecurity tests: ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

main().then(({ passed, failed }) => {
  process.exit(failed > 0 ? 1 : 0);
});
