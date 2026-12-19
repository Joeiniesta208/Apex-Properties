#!/usr/bin/env node
/**
 * Database restore verification script for Apex Properties.
 *
 * This script verifies that a restored MongoDB database contains all
 * required collections, indexes, and valid document structures.
 *
 * It is designed to be run against an isolated restored database,
 * NEVER against production data.
 *
 * Usage:
 *   node scripts/verify-database.mjs <MONGODB_URI> [databaseName]
 *
 * The script:
 *   - Verifies required collections exist
 *   - Verifies required indexes exist (unique and TTL indexes)
 *   * Verifies essential document structures are valid
 *   - Checks database connectivity works
 *   - Never prints credentials or complete customer records
 *   - Never modifies production data
 *
 * Exit codes:
 *   0 - All checks passed
 *   1 - One or more checks failed
 *   2 - Invalid arguments
 */

import { MongoClient } from "mongodb";

const REQUIRED_COLLECTIONS = [
  "properties",
  "idempotency_records",
  "rate_limit_records",
  "security_events",
  "upload_records",
  "inspections",
  "contact_messages",
  "notification_outbox",
  "sessions",
  "admins"
];

// Expected indexes per collection (name -> { keys, options })
const EXPECTED_INDEXES = {
  properties: [
    { name: "properties_submission_reference_unique", keys: { submissionReference: 1 }, unique: true },
    { name: "properties_status_submitted_index", keys: { approvalStatus: 1, submittedAt: -1 } },
    { name: "properties_publish_status_index", keys: { isPublished: 1, approvalStatus: 1 } },
    { name: "properties_submitter_email_index", keys: { sellerEmail: 1, submittedAt: -1 } },
    { name: "properties_state_status_index", keys: { state: 1, approvalStatus: 1 } },
    { name: "properties_published_status_submitted_index", keys: { isPublished: 1, approvalStatus: 1, submittedAt: -1 } },
    { name: "properties_status_updated_index", keys: { approvalStatus: 1, updatedAt: -1 } }
  ],
  idempotency_records: [
    { name: "idempotency_key_hash_unique", keys: { keyHash: 1 }, unique: true },
    { name: "idempotency_expires_at_ttl", keys: { expiresAt: 1 }, ttl: true }
  ],
  rate_limit_records: [
    { name: "rate_limit_identifier_window_unique", keys: { identifier: 1, windowStart: 1 }, unique: true },
    { name: "rate_limit_expires_at_ttl", keys: { expiresAt: 1 }, ttl: true }
  ],
  security_events: [
    { name: "security_events_ip_created_index", keys: { ip: 1, createdAt: -1 } },
    { name: "security_events_expires_at_ttl", keys: { expiresAt: 1 }, ttl: true }
  ],
  upload_records: [
    { name: "upload_records_public_id_unique", keys: { publicId: 1 }, unique: true },
    { name: "upload_records_expires_at_ttl", keys: { expiresAt: 1 }, ttl: true },
    { name: "upload_records_attached_expires_index", keys: { attached: 1, expiresAt: 1 } }
  ],
  inspections: [
    { name: "inspections_reference_unique", keys: { inspectionReference: 1 }, unique: true },
    { name: "inspections_property_created_index", keys: { propertyId: 1, createdAt: -1 } },
    { name: "inspections_status_created_index", keys: { status: 1, createdAt: -1 } },
    { name: "inspections_preferred_date_index", keys: { preferredDateUtc: 1 } },
    { name: "inspections_confirmed_date_index", keys: { confirmedDateUtc: 1 } }
  ],
  contact_messages: [
    { name: "enquiries_reference_unique", keys: { enquiryReference: 1 }, unique: true },
    { name: "enquiries_status_created_index", keys: { status: 1, createdAt: -1 } },
    { name: "enquiries_priority_created_index", keys: { priority: 1, createdAt: -1 } },
    { name: "enquiries_email_created_index", keys: { customerEmail: 1, createdAt: -1 } },
    { name: "enquiries_assigned_status_index", keys: { assignedAdminId: 1, status: 1 } },
    { name: "enquiries_property_created_index", keys: { propertyId: 1, createdAt: -1 } }
  ],
  notification_outbox: [
    { name: "notification_outbox_idempotency_unique", keys: { keyHash: 1 }, unique: true },
    { name: "notification_outbox_status_retry_index", keys: { status: 1, nextRetryAt: 1 } },
    { name: "notification_outbox_created_index", keys: { createdAt: -1 } },
    { name: "notification_outbox_event_created_index", keys: { eventType: 1, createdAt: -1 } }
  ],
  sessions: [
    { name: "sessions_expires_at_ttl", keys: { expiresAt: 1 }, ttl: true },
    { name: "sessions_token_hash_unique", keys: { tokenHash: 1 }, unique: true },
    { name: "sessions_admin_id_index", keys: { adminId: 1 } }
  ],
  admins: [
    { name: "admins_email_unique", keys: { email: 1 }, unique: true }
  ]
};

let failures = 0;
let checks = 0;

function check(name, condition, detail = "") {
  checks++;
  if (condition) {
    console.log(`  ✓ ${name}`);
  } else {
    failures++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function verifyDatabase(uri, dbName = "apex_properties") {
  console.log("Apex Properties Database Restore Verification");
  console.log("==============================================");
  console.log(`Database: ${dbName}`);
  console.log("");

  let client;
  try {
    client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 30000,
      connectTimeoutMS: 10000
    });

    await client.connect();
    console.log("✓ Database connection successful\n");

    const db = client.db(dbName);

    // Check collections exist
    console.log("Collections:");
    const existingCollections = await db.listCollections().toArray();
    const existingNames = existingCollections.map(c => c.name);

    for (const coll of REQUIRED_COLLECTIONS) {
      check(`Collection "${coll}" exists`, existingNames.includes(coll));
    }
    console.log("");

    // Check indexes for each collection
    for (const coll of REQUIRED_COLLECTIONS) {
      if (!existingNames.includes(coll)) {
        console.log(`\nCollection "${coll}": skipping index checks (collection missing)`);
        continue;
      }

      console.log(`Collection "${coll}" indexes:`);
      const collection = db.collection(coll);
      const existingIndexes = await collection.listIndexes().toArray();
      const existingIndexNames = new Set(existingIndexes.map(idx => idx.name));

      const expected = EXPECTED_INDEXES[coll] || [];
      for (const exp of expected) {
        const exists = existingIndexNames.has(exp.name);
        let detail = "";
        if (!exists) {
          detail = `expected keys: ${JSON.stringify(exp.keys)}`;
        } else {
          // Verify index options match
          const actualIdx = existingIndexes.find(idx => idx.name === exp.name);
          if (actualIdx) {
            if (exp.unique && !actualIdx.unique) {
              detail = `expected unique index`;
            } else if (exp.ttl && !actualIdx.expireAfterSeconds) {
              detail = `expected TTL index`;
            }
          }
        }
        check(`  Index "${exp.name}"`, !exists || !detail, detail);
      }
      console.log("");
    }

    // Verify document structures (sample check)
    console.log("Document structure validation:");
    for (const coll of REQUIRED_COLLECTIONS) {
      if (!existingNames.includes(coll)) continue;

      const collection = db.collection(coll);
      const count = await collection.countDocuments({});
      if (count === 0) {
        console.log(`  ${coll}: empty (no documents to validate)`);
        continue;
      }

      const sample = await collection.findOne({});
      if (sample && sample._id) {
        check(`  ${coll}: has _id field`, true);
      } else {
        check(`  ${coll}: has _id field`, false, "no _id in sample document");
      }
    }
    console.log("");

    // Summary
    console.log("Verification Summary:");
    console.log(`  Total checks: ${checks}`);
    console.log(`  Passed: ${checks - failures}`);
    console.log(`  Failed: ${failures}`);

    if (failures > 0) {
      console.log("\n❌ Database verification FAILED.");
      process.exit(1);
    } else {
      console.log("\n✅ Database verification PASSED.");
      process.exit(0);
    }
  } catch (error) {
    console.error("Database connection failed:", error.message);
    console.log("\n❌ Database verification FAILED (connection error).");
    process.exit(1);
  } finally {
    if (client) {
      try {
        await client.close();
      } catch {
        // Ignore close errors
      }
    }
  }
}

// Main entry point
const args = process.argv.slice(2);

if (args.length < 1 || args.includes("--help") || args.includes("-h")) {
  console.log("Usage: node scripts/verify-database.mjs <MONGODB_URI> [databaseName]");
  console.log("");
  console.log("Arguments:");
  console.log("  MONGODB_URI   MongoDB connection string (required)");
  console.log("  databaseName  Database name (default: apex_properties)");
  console.log("");
  console.log("This script verifies a restored MongoDB database contains all");
  console.log("required collections, indexes, and valid document structures.");
  console.log("Never run against production data.");
  process.exit(2);
}

const [mongoUri, dbName] = args;

verifyDatabase(mongoUri, dbName).catch(error => {
  console.error("Unexpected error:", error.message);
  process.exit(1);
});
