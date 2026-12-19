import assert from "node:assert/strict";
import { getEmailTemplate } from "../../src/services/notification-templates.mjs";

/**
 * Unit tests for notification service queue functions.
 *
 * Tests input validation for queue functions that don't require
 * database access. Database-dependent tests are in integration tests.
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
  console.log("\n=== Notification Service Unit Tests ===\n");

  // We test the queue functions' input validation by importing
  // the module and checking that invalid inputs are rejected.
  // Since queueNotification and other functions require a database,
  // we test the template-related and validation logic indirectly.

  // --- Template validation ---

  test("getEmailTemplate throws for unknown event type", () => {
    assert.throws(() => {
      getEmailTemplate("unknown_event", {});
    }, Error);
  });

  test("getEmailTemplate returns template for known event", () => {
    const template = getEmailTemplate("property_submission_ack", {
      submissionReference: "APX-A1B2C3D4",
      propertyTitle: "Test Property",
      submitterName: "John Doe"
    });
    assert.ok(template.subject);
    assert.ok(template.html);
    assert.ok(template.text);
    assert.ok(template.subject.includes("APX-A1B2C3D4"));
  });

  test("getEmailTemplate returns template for inspection_request_ack", () => {
    const template = getEmailTemplate("inspection_request_ack", {
      inspectionReference: "APX-INS-A1B2C3D4",
      propertyTitle: "Test Property",
      visitorName: "John Doe",
      preferredDate: "2026-12-25",
      preferredTime: "10:00"
    });
    assert.ok(template.subject);
    assert.ok(template.html);
    assert.ok(template.text);
    assert.ok(template.subject.includes("APX-INS-A1B2C3D4"));
  });

  test("getEmailTemplate returns template for inspection_confirmed", () => {
    const template = getEmailTemplate("inspection_confirmed", {
      inspectionReference: "APX-INS-A1B2C3D4",
      propertyTitle: "Test Property",
      propertyLocation: "Lagos, Nigeria",
      visitorName: "John Doe",
      confirmedDate: "2026-12-26",
      confirmedTime: "14:00"
    });
    assert.ok(template.subject);
    assert.ok(template.html);
    assert.ok(template.text);
    assert.ok(template.subject.includes("Confirmed"));
  });

  test("getEmailTemplate returns template for inspection_rescheduled", () => {
    const template = getEmailTemplate("inspection_rescheduled", {
      inspectionReference: "APX-INS-A1B2C3D4",
      propertyTitle: "Test Property",
      visitorName: "John Doe",
      previousDate: "2026-12-25",
      previousTime: "10:00",
      newDate: "2026-12-27",
      newTime: "11:00"
    });
    assert.ok(template.subject);
    assert.ok(template.html);
    assert.ok(template.text);
    assert.ok(template.subject.includes("Rescheduled"));
  });

  test("getEmailTemplate returns template for inspection_cancelled", () => {
    const template = getEmailTemplate("inspection_cancelled", {
      inspectionReference: "APX-INS-A1B2C3D4",
      propertyTitle: "Test Property",
      visitorName: "John Doe"
    });
    assert.ok(template.subject);
    assert.ok(template.html);
    assert.ok(template.text);
    assert.ok(template.subject.includes("Cancelled"));
  });

  test("getEmailTemplate returns template for enquiry_ack", () => {
    const template = getEmailTemplate("enquiry_ack", {
      enquiryReference: "APX-ENQ-A1B2C3D4",
      customerName: "John Doe",
      category: "General enquiry"
    });
    assert.ok(template.subject);
    assert.ok(template.html);
    assert.ok(template.text);
    assert.ok(template.subject.includes("APX-ENQ-A1B2C3D4"));
  });

  test("getEmailTemplate returns template for admin_new_property", () => {
    const template = getEmailTemplate("admin_new_property", {
      submissionReference: "APX-A1B2C3D4",
      propertyTitle: "Test Property",
      submitterName: "John Doe",
      submitterEmail: "john@example.com"
    });
    assert.ok(template.subject);
    assert.ok(template.html);
    assert.ok(template.text);
    assert.ok(template.subject.includes("New Property Submission"));
  });

  test("getEmailTemplate returns template for admin_new_inspection", () => {
    const template = getEmailTemplate("admin_new_inspection", {
      inspectionReference: "APX-INS-A1B2C3D4",
      propertyTitle: "Test Property",
      visitorName: "John Doe",
      visitorEmail: "john@example.com",
      preferredDate: "2026-12-25",
      preferredTime: "10:00"
    });
    assert.ok(template.subject);
    assert.ok(template.html);
    assert.ok(template.text);
    assert.ok(template.subject.includes("New Inspection Request"));
  });

  test("getEmailTemplate returns template for admin_new_enquiry", () => {
    const template = getEmailTemplate("admin_new_enquiry", {
      enquiryReference: "APX-ENQ-A1B2C3D4",
      customerName: "John Doe",
      customerEmail: "john@example.com",
      category: "General enquiry",
      propertyTitle: "Test Property"
    });
    assert.ok(template.subject);
    assert.ok(template.html);
    assert.ok(template.text);
    assert.ok(template.subject.includes("New Customer Enquiry"));
  });

  // --- Email content security ---

  test("Email templates escape HTML in user-supplied text", () => {
    const template = getEmailTemplate("property_submission_ack", {
      submissionReference: "APX-A1B2C3D4",
      propertyTitle: "<script>alert('xss')</script>",
      submitterName: "<img onerror='alert(1)'>"
    });
    // HTML content should not contain raw <script> or <img tags
    assert.ok(!template.html.includes("<script>"));
    assert.ok(!template.html.includes("<img"));
    assert.ok(!template.html.includes("alert('xss')"));
    assert.ok(template.html.includes("&lt;script&gt;"));
    // Plain text should also escape
    assert.ok(!template.text.includes("<script>"));
    assert.ok(!template.text.includes("<img"));
  });

  test("Email templates include submission reference", () => {
    const template = getEmailTemplate("property_submission_ack", {
      submissionReference: "APX-A1B2C3D4",
      propertyTitle: "Test Property",
      submitterName: "John Doe"
    });
    assert.ok(template.html.includes("APX-A1B2C3D4"));
    assert.ok(template.text.includes("APX-A1B2C3D4"));
  });

  test("Email templates include property title", () => {
    const template = getEmailTemplate("property_submission_ack", {
      submissionReference: "APX-A1B2C3D4",
      propertyTitle: "Luxury Duplex in Ikoyi",
      submitterName: "John Doe"
    });
    assert.ok(template.html.includes("Luxury Duplex in Ikoyi"));
    assert.ok(template.text.includes("Luxury Duplex in Ikoyi"));
  });

  test("Email templates include submission warning about approval", () => {
    const template = getEmailTemplate("property_submission_ack", {
      submissionReference: "APX-A1B2C3D4",
      propertyTitle: "Test Property",
      submitterName: "John Doe"
    });
    assert.ok(template.html.includes("does not mean approval"));
    assert.ok(template.text.includes("does not mean approval"));
  });

  test("Email templates include inspection reference", () => {
    const template = getEmailTemplate("inspection_request_ack", {
      inspectionReference: "APX-INS-A1B2C3D4",
      propertyTitle: "Test Property",
      visitorName: "John Doe",
      preferredDate: "2026-12-25",
      preferredTime: "10:00"
    });
    assert.ok(template.html.includes("APX-INS-A1B2C3D4"));
    assert.ok(template.text.includes("APX-INS-A1B2C3D4"));
  });

  test("Email templates warn that preferred time is not confirmed", () => {
    const template = getEmailTemplate("inspection_request_ack", {
      inspectionReference: "APX-INS-A1B2C3D4",
      propertyTitle: "Test Property",
      visitorName: "John Doe",
      preferredDate: "2026-12-25",
      preferredTime: "10:00"
    });
    assert.ok(template.html.includes("not yet confirmed"));
    assert.ok(template.text.includes("not yet confirmed"));
  });

  test("Email templates include enquiry reference", () => {
    const template = getEmailTemplate("enquiry_ack", {
      enquiryReference: "APX-ENQ-A1B2C3D4",
      customerName: "John Doe",
      category: "Buying a property"
    });
    assert.ok(template.html.includes("APX-ENQ-A1B2C3D4"));
    assert.ok(template.text.includes("APX-ENQ-A1B2C3D4"));
  });

  console.log(`\nNotification service tests: ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

main().then(({ passed, failed }) => {
  process.exit(failed > 0 ? 1 : 0);
});
