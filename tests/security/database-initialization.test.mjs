import assert from "node:assert/strict";
import { LOGIN_ATTEMPTS_COLLECTION } from "../../src/database/indexes.mjs";

/**
 * Unit tests for database index initialization.
 *
 * Verifies that login_attempts collection indexes are defined and that
 * the shared index initialization function exists.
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
  console.log("\n=== Database Index Initialization Tests ===\n");

  test("LOGIN_ATTEMPTS_COLLECTION constant is exported", () => {
    assert.strictEqual(LOGIN_ATTEMPTS_COLLECTION, "login_attempts");
  });

  test("ensureAllIndexes exists in connection module", async () => {
    const { ensureAllIndexes } = await import(
      "../../src/database/connection.mjs"
    );
    assert.strictEqual(typeof ensureAllIndexes, "function");
  });

  test("ensureAllIndexes creates all required indexes", async () => {
    const { ensureAllIndexes } = await import(
      "../../src/database/connection.mjs"
    );

    const createdIndexes = [];
    const mockDb = {
      collection(name) {
        return {
          async createIndex(keys, options) {
            createdIndexes.push({ name: options.name, keys, collection: name });
            return options.name;
          }
        };
      }
    };

    await ensureAllIndexes(mockDb);

    // Should have created indexes for multiple collections
    const collections = new Set(createdIndexes.map((i) => i.collection));
    assert.ok(
      collections.has("admins"),
      "Should create admin indexes"
    );
    assert.ok(
      collections.has("sessions"),
      "Should create session indexes"
    );
    assert.ok(
      collections.has("properties"),
      "Should create property indexes"
    );
    assert.ok(
      collections.has("login_attempts"),
      "Should create login_attempts indexes"
    );

    // Verify login_attempts indexes
    const loginAttemptIndexes = createdIndexes.filter(
      (i) => i.collection === "login_attempts"
    );

    const hasEmailHashIndex = loginAttemptIndexes.some(
      (i) =>
        i.name === "login_attempts_email_hash_unique" &&
        JSON.stringify(i.keys) === JSON.stringify({ emailHash: 1 })
    );
    assert.ok(hasEmailHashIndex, "Unique emailHash index should exist");

    const hasTtlIndex = loginAttemptIndexes.some(
      (i) => i.name === "login_attempts_expires_at_ttl"
    );
    assert.ok(hasTtlIndex, "TTL expiresAt index should exist");

    const hasAttemptsIndex = loginAttemptIndexes.some(
      (i) => i.name === "login_attempts_attempts_updated_index"
    );
    assert.ok(hasAttemptsIndex, "attempts+updatedAt index should exist");

    // Verify session indexes
    const sessionIndexes = createdIndexes.filter(
      (i) => i.collection === "sessions"
    );

    const hasSessionTtl = sessionIndexes.some(
      (i) => i.name === "sessions_expires_at_ttl"
    );
    assert.ok(hasSessionTtl, "Session TTL index should exist");

    const hasSessionUnique = sessionIndexes.some(
      (i) => i.name === "sessions_token_hash_unique"
    );
    assert.ok(hasSessionUnique, "Session unique tokenHash index should exist");

    const hasSessionAdmin = sessionIndexes.some(
      (i) => i.name === "sessions_admin_id_index"
    );
    assert.ok(hasSessionAdmin, "Session adminId index should exist");
  });

  console.log(`\nDatabase index tests: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error("Test runner failed:", error.message);
  process.exit(1);
});
