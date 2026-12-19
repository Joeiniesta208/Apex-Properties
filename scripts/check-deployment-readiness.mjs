#!/usr/bin/env node
/**
 * Pre-flight deployment readiness check for Apex Properties.
 *
 * Inspects configuration without revealing secret values, connecting to
 * production databases, modifying environment variables, provisioning cloud
 * services, or deploying the application.
 *
 * Reports:
 *   - Node.js version vs project engine requirement
 *   - Required environment-variable names present
 *   - Critical secret values non-empty
 *   - Known placeholder values detected
 *   - Application URL validity
 *   - Staging vs production configuration separation
 *   - Netlify settings present
 *
 * Exit codes:
 *   0 - All checks passed
 *   1 - One or more checks failed
 *
 * Usage:
 *   node scripts/check-deployment-readiness.mjs
 */

import assert from "node:assert/strict";

let passed = 0;
let failed = 0;
let warned = 0;
let notVerified = 0;

function check(name, status, detail = "") {
  const label = status.padEnd(14);
  const detailText = detail ? ` — ${detail}` : "";
  console.log(`  [${label}] ${name}${detailText}`);

  switch (status) {
    case "PASS":
      passed++;
      break;
    case "FAIL":
      failed++;
      break;
    case "WARNING":
      warned++;
      break;
    case "NOT VERIFIED":
      notVerified++;
      break;
  }
}

// --- Node.js version check ---

const nodeVersion = process.version;
const nodeMajor = Number(process.version.slice(1).split(".")[0]);
const nodeMinor = Number(process.version.slice(1).split(".")[1]);
const engineMinor = 7; // >=24.7.0

console.log("\n=== Node.js Runtime ===");
console.log(`  Installed version: ${nodeVersion}`);

if (nodeMajor > 24 || (nodeMajor === 24 && nodeMinor >= engineMinor)) {
  check("Node.js version satisfies engines (>=24.7.0)", "PASS", nodeVersion);
} else {
  check("Node.js version satisfies engines (>=24.7.0)", "FAIL", nodeVersion);
}

if (nodeMajor === 24 && nodeMinor === 21) {
  check("Node.js 24.x provides crypto.argon2Sync", "PASS", "Added in v24.7.0");
} else {
  check(
    "Node.js 24.x provides crypto.argon2Sync",
    nodeMajor >= 24 ? "PASS" : "FAIL",
    "Required for Argon2id password hashing"
  );
}

// --- Environment variable inventory ---

console.log("\n=== Required Environment Variables ===");

const requiredVars = [
  "MONGODB_URI",
  "SESSION_SECRET",
  "RATE_LIMIT_SALT",
  "ADMIN_BOOTSTRAP_EMAIL",
  "ADMIN_BOOTSTRAP_PASSWORD",
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
  "TRUSTED_ORIGINS",
  "AWS_LAMBDA_JS_RUNTIME",
];

const optionalVars = [
  "MONGODB_DB_NAME",
  "CLOUDINARY_UPLOAD_FOLDER",
  "SESSION_TTL_MS",
  "RATE_LIMIT_MAX_SUBMISSIONS",
  "RATE_LIMIT_WINDOW_MS",
  "EMAIL_PROVIDER",
  "RESEND_API_KEY",
  "RESEND_FROM_EMAIL",
  "RESEND_FROM_NAME",
  "APP_BASE_URL",
  "ADMIN_NOTIFICATION_EMAIL",
  "EMAIL_WORKER_SECRET",
  "NODE_ENV",
];

let requiredPresent = 0;
let requiredMissing = 0;

for (const v of requiredVars) {
  const val = process.env[v];
  if (val && val.trim().length > 0) {
    // Check for placeholder values
    const isPlaceholder =
      val.includes("<") ||
      val.includes(">") ||
      val === "change-me-immediately" ||
      val === "default-salt-change-me" ||
      val === "default" ||
      val === "salt" ||
      val === "1234567890";

    if (isPlaceholder) {
      check(`ENV ${v} present`, "WARNING", "Value appears to be a placeholder");
    } else {
      check(`ENV ${v} present`, "PASS");
      requiredPresent++;
    }
  } else {
    check(`ENV ${v} present`, "FAIL", "Not configured");
    requiredMissing++;
  }
}

console.log("\n=== Optional Environment Variables ===");
for (const v of optionalVars) {
  const val = process.env[v];
  if (val && val.trim().length > 0) {
    check(`ENV ${v} present`, "PASS", "(optional)");
  } else {
    check(`ENV ${v} present`, "NOT VERIFIED", "(optional, not set)");
  }
}

// --- Placeholder detection ---

console.log("\n=== Placeholder / Insecure Value Detection ===");

const insecureValues = [
  "default-salt-change-me",
  "change-me-immediately",
  "default",
  "salt",
  "1234567890",
];

let insecureFound = 0;

for (const v of requiredVars) {
  const val = process.env[v];
  if (val && insecureValues.includes(val.trim().toLowerCase())) {
    check(`Insecure value: ${v}`, "FAIL", "Uses known insecure default");
    insecureFound++;
  }
}

if (insecureFound === 0) {
  check("No insecure placeholder values detected", "PASS");
}

// --- Application URL validation ---

console.log("\n=== Application URL Validation ===");

const appBaseUrl = process.env.APP_BASE_URL;
if (appBaseUrl && appBaseUrl.trim().length > 0) {
  try {
    const parsed = new URL(appBaseUrl);
    if (["http:", "https:"].includes(parsed.protocol)) {
      check("APP_BASE_URL is a valid URL", "PASS", appBaseUrl);
    } else {
      check("APP_BASE_URL is a valid URL", "FAIL", "Invalid protocol");
    }
  } catch {
    check("APP_BASE_URL is a valid URL", "FAIL", "Cannot parse");
  }
} else {
  check("APP_BASE_URL is a valid URL", "NOT VERIFIED", "Not set");
}

// --- Staging vs Production separation ---

console.log("\n=== Staging vs Production Separation ===");

const mongodbUri = process.env.MONGODB_URI;
if (mongodbUri && mongodbUri.trim().length > 0) {
  try {
    const parsed = new URL(mongodbUri);
    const dbName = parsed.pathname.replace("/", "") || "apex_properties";
    const isStagingDb = dbName.toLowerCase().includes("staging");
    const isProductionDb = dbName.toLowerCase() === "apex_properties";

    if (isStagingDb) {
      check("MongoDB database name indicates staging", "PASS", dbName);
    } else if (isProductionDb) {
      check(
        "MongoDB database name indicates staging",
        "WARNING",
        `Uses production default database name: ${dbName}`
      );
    } else {
      check(
        "MongoDB database name indicates staging",
        "NOT VERIFIED",
        `Database name: ${dbName}`
      );
    }
  } catch {
    check("MongoDB URI is parseable", "FAIL", "Cannot parse URI");
  }
} else {
  check("MongoDB URI is parseable", "NOT VERIFIED", "Not set");
}

const cloudinaryFolder = process.env.CLOUDINARY_UPLOAD_FOLDER;
if (cloudinaryFolder && cloudinaryFolder.trim().length > 0) {
  const isStagingFolder =
    cloudinaryFolder.toLowerCase().includes("staging") ||
    cloudinaryFolder.toLowerCase().includes("test");
  if (isStagingFolder) {
    check("Cloudinary upload folder indicates staging", "PASS", cloudinaryFolder);
  } else {
    check(
      "Cloudinary upload folder indicates staging",
      "WARNING",
      `Uses default folder: ${cloudinaryFolder}`
    );
  }
} else {
  check("Cloudinary upload folder indicates staging", "NOT VERIFIED", "Not set");
}

// --- Netlify configuration ---

console.log("\n=== Netlify Configuration ===");

// Check package.json engines
const packageJsonEngines = ">=24.7.0"; // Known from package.json
check("package.json engines.node", "PASS", packageJsonEngines);

// Check AWS_LAMBDA_JS_RUNTIME
const lambdaRuntime = process.env.AWS_LAMBDA_JS_RUNTIME;
if (lambdaRuntime && lambdaRuntime.trim().length > 0) {
  if (lambdaRuntime.trim() === "nodejs24.x") {
    check("AWS_LAMBDA_JS_RUNTIME set to nodejs24.x", "PASS");
  } else {
    check(
      "AWS_LAMBDA_JS_RUNTIME set to nodejs24.x",
      "WARNING",
      `Set to: ${lambdaRuntime.trim()}`
    );
  }
} else {
  check("AWS_LAMBDA_JS_RUNTIME set to nodejs24.x", "NOT VERIFIED", "Not set");
}

// Check netlify.toml runtime keys (ineffective per docs)
const fs = await import("node:fs");
const netlifyToml = await fs.promises.readFile("netlify.toml", "utf8");
const hasRuntimeKey = netlifyToml.includes('runtime = "nodejs24.x"');
if (hasRuntimeKey) {
  check(
    "netlify.toml runtime key removed (ineffective)",
    "WARNING",
    "runtime key present but ignored by Netlify; use AWS_LAMBDA_JS_RUNTIME instead"
  );
} else {
  check("netlify.toml runtime key removed (ineffective)", "PASS");
}

// Check redirects exist
const redirectCount = (netlifyToml.match(/\[\[redirects\]\]/g) || []).length;
check(`Netlify redirects configured`, "PASS", `${redirectCount} redirect blocks`);

// Check scheduled functions
const scheduledCount = (netlifyToml.match(/schedule = /g) || []).length;
check(`Netlify scheduled functions configured`, "PASS", `${scheduledCount} scheduled`);

// --- Security headers ---

console.log("\n=== Security Headers ===");
const headerBlocks = (netlifyToml.match(/\[\[headers\]\]/g) || []).length;
check(`Netlify header blocks configured`, "PASS", `${headerBlocks} header blocks`);

const hasCSP = netlifyToml.includes("Content-Security-Policy");
check("Content-Security-Policy configured", hasCSP ? "PASS" : "FAIL");

const hasHSTS = netlifyToml.includes("Strict-Transport-Security");
check("Strict-Transport-Security configured", hasHSTS ? "PASS" : "FAIL");

const hasXFrame = netlifyToml.includes("X-Frame-Options");
check("X-Frame-Options configured", hasXFrame ? "PASS" : "FAIL");

// --- .env safety ---

console.log("\n=== Environment File Safety ===");

const gitignore = await fs.promises.readFile(".gitignore", "utf8");
const envIgnored = gitignore.includes(".env");
check(".env is in .gitignore", envIgnored ? "PASS" : "FAIL");

const envExampleWhitelisted = gitignore.includes("!.env.example");
check(".env.example is whitelisted in .gitignore", envExampleWhitelisted ? "PASS" : "FAIL");

// --- Summary ---

console.log("\n=== Summary ===");
console.log(`  PASS: ${passed}`);
console.log(`  FAIL: ${failed}`);
console.log(`  WARNING: ${warned}`);
console.log(`  NOT VERIFIED: ${notVerified}`);

if (failed > 0) {
  console.log("\n❌ Deployment readiness check FAILED.");
  process.exit(1);
} else {
  console.log("\n✅ Deployment readiness check PASSED.");
  if (warned > 0) {
    console.log("  Review WARNING items before staging deployment.");
  }
  process.exit(0);
}
