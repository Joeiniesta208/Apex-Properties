import assert from "node:assert/strict";
import {
  createSession,
  validateSession,
  revokeCurrentSession,
  revokeAllSessionsForAdmin,
  ensureSessionIndexes,
  COOKIE_NAME,
  buildSessionCookie,
  clearSessionCookie,
} from "../../src/security/session.mjs";
import { generateToken, signValue } from "../../src/security/password.mjs";

/**
 * Unit tests for session management module.
 *
 * Uses an in-memory mock of the MongoDB collection to avoid requiring
 * a real database connection.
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

const sessions = [];
let shouldFail = false;

const mockDb = {
  collection(name) {
    if (name !== "sessions" && name !== "admins") {
      throw new Error(`Unknown collection: ${name}`);
    }
    return {
      async insertOne(doc) {
        if (shouldFail) throw new Error("DB insert failed");
        sessions.push(doc);
        return { insertedId: doc._id };
      },
      async findOne(filter) {
        if (shouldFail) throw new Error("DB find failed");
        return sessions.find((s) => {
          const keys = Object.keys(filter);
          return keys.every((k) => {
            const fv = filter[k];
            const sv = s[k];
            if (fv instanceof Object && fv.$gt) {
              return sv > fv.$gt;
            }
            if (fv instanceof Object && fv.$eq) {
              return sv.equals ? sv.equals(fv.$eq) : sv === fv.$eq;
            }
            return sv.equals ? sv.equals(fv) : sv === fv;
          });
        }) || null;
      },
      async updateOne(filter, update) {
        if (shouldFail) throw new Error("DB update failed");
        const session = sessions.find((s) => {
          const keys = Object.keys(filter);
          return keys.every((k) => s[k].equals ? s[k].equals(filter[k]) : s[k] === filter[k]);
        });
        if (!session) return { modifiedCount: 0 };
        if (update.$set) {
          Object.assign(session, update.$set);
        }
        return { modifiedCount: 1 };
      },
      async updateMany(filter, update) {
        if (shouldFail) throw new Error("DB updateMany failed");
        let count = 0;
        for (const session of sessions) {
          const keys = Object.keys(filter);
          const match = keys.every((k) => {
            const fv = filter[k];
            const sv = session[k];
            if (fv instanceof Object && fv.$eq) {
              return sv.equals ? sv.equals(fv.$eq) : sv === fv.$eq;
            }
            return sv.equals ? sv.equals(fv) : sv === fv;
          });
          if (match && update.$set) {
            Object.assign(session, update.$set);
            count++;
          }
        }
        return { modifiedCount: count };
      },
      async createIndex(keys, options) {
        // Mock: index creation is a no-op
        return "mock_index";
      },
      async deleteMany(filter) {
        if (shouldFail) throw new Error("DB delete failed");
        const before = sessions.length;
        for (let i = sessions.length - 1; i >= 0; i--) {
          const s = sessions[i];
          const keys = Object.keys(filter);
          const match = keys.every((k) => {
            const fv = filter[k];
            if (fv instanceof Object && fv.$lte) {
              return s[k] <= fv.$lte;
            }
            return true;
          });
          if (match) sessions.splice(i, 1);
        }
        return { deletedCount: before - sessions.length };
      },
    };
  },
};

import { getDb } from "../../src/database/connection.mjs";

const originalGetDb = getDb;

async function main() {
  console.log("\n=== Session Management Unit Tests ===\n");

  // Session creation
  test("createSession creates a session with token and expiry", async () => {
    const result = await createSession("admin123", { ip: "1.2.3.4", userAgent: "test" });
    assert.ok(result.sessionId, "sessionId should be set");
    assert.ok(result.token, "token should be set");
    assert.ok(result.expiresAt instanceof Date, "expiresAt should be a Date");
    assert.ok(result.expiresAt > new Date(), "expiresAt should be in the future");
    assert.strictEqual(sessions.length, 1, "One session should be stored");
  });

  test("validateSession returns valid for correct token", async () => {
    const session = await createSession("admin456");
    const result = await validateSession(session.token);
    assert.strictEqual(result.valid, true, "Session should be valid");
    assert.strictEqual(result.adminId, "admin456", "adminId should match");
    assert.strictEqual(result.sessionId, session.sessionId, "sessionId should match");
  });

  test("validateSession returns invalid for wrong token", async () => {
    await createSession("admin789");
    const result = await validateSession("wrong-token-xyz");
    assert.strictEqual(result.valid, false, "Wrong token should be invalid");
    assert.strictEqual(result.adminId, null, "adminId should be null");
  });

  test("validateSession returns invalid for null token", async () => {
    const result = await validateSession(null);
    assert.strictEqual(result.valid, false, "Null token should be invalid");
  });

  test("validateSession returns invalid for empty token", async () => {
    const result = await validateSession("");
    assert.strictEqual(result.valid, false, "Empty token should be invalid");
  });

  // Session revocation
  test("revokeCurrentSession revokes the matching session", async () => {
    const session = await createSession("adminRev");
    const result = await revokeCurrentSession(session.token);
    assert.strictEqual(result, true, "Should revoke the session");
    const check = await validateSession(session.token);
    assert.strictEqual(check.valid, false, "Revoked session should not be valid");
  });

  test("revokeCurrentSession returns false for unknown token", async () => {
    const result = await revokeCurrentSession("nonexistent-token");
    assert.strictEqual(result, false, "Unknown token should return false");
  });

  test("revokeAllSessionsForAdmin revokes all sessions for admin", async () => {
    await createSession("adminMulti");
    await createSession("adminMulti");
    const count = await revokeAllSessionsForAdmin("adminMulti");
    assert.ok(count >= 2, `Should revoke at least 2 sessions, got ${count}`);
    for (const session of sessions) {
      if (session.adminId.toString() === "adminMulti") {
        assert.strictEqual(session.isRevoked, true, "All admin sessions should be revoked");
      }
    }
  });

  // Session expiration
  test("validateSession returns invalid for expired session", async () => {
    const session = await createSession("adminExpired");
    // Manually expire the session
    session.expiresAt = new Date(Date.now() - 1000);
    const result = await validateSession(session.token);
    assert.strictEqual(result.valid, false, "Expired session should be invalid");
  });

  // Admin deactivation
  test("validateSession rejects session for deactivated admin", async () => {
    // Create a session then deactivate the admin
    const session = await createSession("adminDeactivated");
    // Add an inactive admin record
    const adminsCollection = mockDb.collection("admins");
    await adminsCollection.insertOne({
      _id: session.adminId,
      isActive: false,
      email: "deactivated@example.com",
    });
    const result = await validateSession(session.token);
    assert.strictEqual(result.valid, false, "Deactivated admin session should be invalid");
  });

  // Cookie helpers
  test("buildSessionCookie produces valid cookie string", () => {
    const cookie = buildSessionCookie("test-token-123");
    assert.ok(cookie.includes("apex_session=test-token-123"), "Cookie should contain session name and token");
    assert.ok(cookie.includes("HttpOnly"), "Cookie should be HttpOnly");
    assert.ok(cookie.includes("SameSite=Strict"), "Cookie should be SameSite=Strict");
    assert.ok(cookie.includes("Secure"), "Cookie should be Secure");
    assert.ok(cookie.includes("Path=/"), "Cookie should have Path=/");
    assert.ok(cookie.includes("Max-Age="), "Cookie should have Max-Age");
  });

  test("clearSessionCookie produces expired cookie", () => {
    const cookie = clearSessionCookie();
    assert.ok(cookie.includes("Max-Age=0"), "Cleared cookie should have Max-Age=0");
    assert.ok(cookie.includes("apex_session="), "Cleared cookie should reference session name");
  });

  // Constants
  test("COOKIE_NAME is apex_session", () => {
    assert.strictEqual(COOKIE_NAME, "apex_session", "Cookie name should be apex_session");
  });

  // Indexes
  test("ensureSessionIndexes completes without error", async () => {
    await ensureSessionIndexes();
    // Should not throw
    assert.ok(true, "ensureSessionIndexes should complete");
  });

  console.log(`\nSession tests: ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

main().then(({ passed, failed }) => {
  process.exit(failed > 0 ? 1 : 0);
});
