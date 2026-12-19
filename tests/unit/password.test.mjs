import assert from "node:assert/strict";
import {
  hashPassword,
  verifyPassword,
  generateToken,
  signValue,
  safeCompare,
} from "../../src/security/password.mjs";

/**
 * Unit tests for password security module.
 *
 * These tests do not require a database connection. They verify
 * Argon2id hashing, verification, token generation, signing, and
 * constant-time comparison.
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
  console.log("\n=== Password Security Unit Tests ===\n");

  // Argon2id hashing and verification
  test("hashPassword produces a valid PHC-format hash", async () => {
    const hash = await hashPassword("testPassword123");
    assert.ok(
      hash.startsWith("$argon2id$v=19$m="),
      `Hash should start with $argon2id$v=19$, got: ${hash.substring(0, 30)}`
    );
    const parts = hash.split("$");
    assert.strictEqual(parts.length, 6, "PHC hash should have 6 parts");
  });

  test("verifyPassword returns true for correct password", async () => {
    const hash = await hashPassword("correctPassword123");
    const result = await verifyPassword("correctPassword123", hash);
    assert.strictEqual(result, true, "verifyPassword should return true for correct password");
  });

  test("verifyPassword returns false for wrong password", async () => {
    const hash = await hashPassword("correctPassword123");
    const result = await verifyPassword("wrongPassword123", hash);
    assert.strictEqual(result, false, "verifyPassword should return false for wrong password");
  });

  test("verifyPassword throws on invalid hash format", async () => {
    let threw = false;
    try {
      await verifyPassword("password", "invalid-hash");
    } catch (error) {
      threw = true;
      assert.ok(error.message.includes("Invalid hash format"), "Should throw invalid hash format");
    }
    assert.ok(threw, "Should throw on invalid hash format");
  });

  test("verifyPassword throws on empty password", async () => {
    let threw = false;
    try {
      await hashPassword("");
    } catch (error) {
      threw = true;
    }
    assert.ok(threw, "hashPassword should throw on empty password");
  });

  test("hashing same password twice produces different hashes (salting)", async () => {
    const hash1 = await hashPassword("samePassword123");
    const hash2 = await hashPassword("samePassword123");
    assert.notStrictEqual(hash1, hash2, "Same password should produce different hashes due to random salt");
  });

  test("hash parameters are within recommended ranges", async () => {
    const hash = await hashPassword("paramTest123");
    const parts = hash.split("$");
    const paramStr = parts[3]; // m=...,t=...,p=...
    const params = {};
    for (const param of paramStr.split(",")) {
      const [k, v] = param.split("=");
      params[k] = Number(v);
    }
    assert.ok(params.m >= 65536, "Memory cost should be >= 65536 KiB");
    assert.ok(params.t >= 3, "Time cost should be >= 3 passes");
    assert.ok(params.p >= 1, "Parallelism should be >= 1");
  });

  // Token generation
  test("generateToken produces unique tokens", () => {
    const token1 = generateToken();
    const token2 = generateToken();
    assert.notStrictEqual(token1, token2, "Tokens should be unique");
    assert.ok(/^[a-zA-Z0-9_-]+$/.test(token1), "Token should be base64url-safe");
  });

  test("generateToken with custom length", () => {
    const token = generateToken(16);
    assert.ok(token.length > 0, "Token should not be empty");
  });

  // Signing
  test("signValue produces deterministic signatures", () => {
    const sig1 = signValue("secret123", "value123");
    const sig2 = signValue("secret123", "value123");
    assert.strictEqual(sig1, sig2, "Same inputs should produce same signature");
    assert.ok(/^[0-9a-f]+$/.test(sig1), "Signature should be hex-encoded");
  });

  test("signValue produces different signatures for different secrets", () => {
    const sig1 = signValue("secretA", "value");
    const sig2 = signValue("secretB", "value");
    assert.notStrictEqual(sig1, sig2, "Different secrets should produce different signatures");
  });

  // Constant-time comparison
  test("safeCompare returns true for equal values", () => {
    assert.strictEqual(safeCompare("abc", "abc"), true, "Equal strings should compare true");
  });

  test("safeCompare returns false for different values", () => {
    assert.strictEqual(safeCompare("abc", "abd"), false, "Different strings should compare false");
  });

  test("safeCompare returns false for different lengths", () => {
    assert.strictEqual(safeCompare("abc", "abcd"), false, "Different lengths should compare false");
  });

  test("safeCompare handles buffers", () => {
    const buf1 = Buffer.from("hello");
    const buf2 = Buffer.from("hello");
    assert.strictEqual(safeCompare(buf1, buf2), true, "Equal buffers should compare true");
  });

  console.log(`\nPassword tests: ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

main().then(({ passed, failed }) => {
  process.exit(failed > 0 ? 1 : 0);
});
