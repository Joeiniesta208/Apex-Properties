import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readdir } from "node:fs/promises";
import { test } from "node:test";

process.env.SESSION_SECRET = randomBytes(32).toString("hex");
process.env.RATE_LIMIT_SALT = randomBytes(32).toString("hex");
delete process.env.MONGODB_URI;

const functionsDirectory = new URL("../../netlify/functions/", import.meta.url);

test("all Netlify function modules load with their dependencies", async (context) => {
  const files = await readdir(functionsDirectory, { recursive: true });
  for (const file of files.filter((name) => name.endsWith(".mjs")).sort()) {
    await context.test(file, async () => {
      await import(new URL(file, functionsDirectory));
    });
  }
});

test("health returns JSON without a database and rejects unsupported methods", async () => {
  const { default: health } = await import(new URL("health.mjs", functionsDirectory));
  const url = "https://example.test/api/health";
  const response = await health(new Request(url));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.equal((await response.json()).services.database, "unavailable");

  const rejected = await health(new Request(url, { method: "POST" }));
  assert.equal(rejected.status, 405);
  assert.equal((await rejected.json()).success, false);
});
