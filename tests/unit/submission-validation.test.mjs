import assert from "node:assert/strict";
import { validateSubmission } from "../../src/validators/property-submission.mjs";

/**
 * Unit tests for property submission validation.
 *
 * Tests valid and invalid submissions, field-specific errors,
 * NoSQL injection prevention, and boundary values.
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
  console.log("\n=== Property Submission Validation Unit Tests ===\n");

  // Valid submission
  test("valid submission passes validation", () => {
    let result = validateSubmission({
      title: "Luxury 4 Bedroom Duplex",
      purpose: "sale",
      propertyType: "Duplex",
      description: "A beautiful luxury duplex in Lekki Phase 1 with modern amenities.",
      state: "Lagos",
      lga: "Eti-Osa",
      address: "123 Adeola Odeku Street, Victoria Island",
      price: 150000000,
      bedrooms: 4,
      bathrooms: 3,
      toilets: 4,
      area: "450 sqm",
      condition: "Good Condition",
      amenities: ["Parking Space", "Security"],
      sellerName: "John Doe",
      sellerPhone: "08012345678",
      sellerEmail: "john@example.com",
      relationship: "Owner",
      agreement: true
    });
    assert.strictEqual(result.valid, true, "Valid submission should pass");
    assert.strictEqual(Object.keys(result.errors).length, 0, "No errors expected");
    assert.ok(result.data, "Data should be returned");
    assert.strictEqual(result.data.state, "Lagos", "State should be preserved");
    assert.strictEqual(result.data.purpose, "sale", "Purpose should be lowercase");
    assert.strictEqual(result.data.sellerEmail, "john@example.com", "Email should be lowercase");
  });

  // Missing required fields
  test("missing required fields returns errors", () => {
    let result = validateSubmission({});
    assert.strictEqual(result.valid, false, "Empty submission should fail");
    assert.ok(result.errors.title, "Title error expected");
    assert.ok(result.errors.purpose, "Purpose error expected");
    assert.ok(result.errors.propertyType, "Property type error expected");
    assert.ok(result.errors.description, "Description error expected");
    assert.ok(result.errors.state, "State error expected");
    assert.ok(result.errors.lga, "LGA error expected");
    assert.ok(result.errors.address, "Address error expected");
    assert.ok(result.errors.price, "Price error expected");
    assert.ok(result.errors.sellerName, "Seller name error expected");
    assert.ok(result.errors.sellerPhone, "Seller phone error expected");
    assert.ok(result.errors.sellerEmail, "Seller email error expected");
    assert.ok(result.errors.relationship, "Relationship error expected");
    assert.ok(result.errors.agreement, "Agreement error expected");
  });

  // Invalid email
  test("invalid email returns error", () => {
    let result = validateSubmission({
      title: "Test Property",
      purpose: "sale",
      propertyType: "Apartment",
      description: "A test property description with enough text.",
      state: "Lagos",
      lga: "Ikeja",
      address: "123 Test Street",
      price: 1000000,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "not-an-email",
      relationship: "Owner",
      agreement: true
    });
    assert.strictEqual(result.valid, false, "Invalid email should fail");
    assert.ok(result.errors.sellerEmail, "Email error expected");
  });

  // Invalid price
  test("invalid price returns error", () => {
    let result = validateSubmission({
      title: "Test Property",
      purpose: "sale",
      propertyType: "Apartment",
      description: "A test property description with enough text.",
      state: "Lagos",
      lga: "Ikeja",
      address: "123 Test Street",
      price: -500000,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "test@example.com",
      relationship: "Owner",
      agreement: true
    });
    assert.strictEqual(result.valid, false, "Negative price should fail");
    assert.ok(result.errors.price, "Price error expected");
  });

  // Invalid state
  test("invalid state returns error", () => {
    let result = validateSubmission({
      title: "Test Property",
      purpose: "sale",
      propertyType: "Apartment",
      description: "A test property description with enough text.",
      state: "Not a State",
      lga: "Ikeja",
      address: "123 Test Street",
      price: 1000000,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "test@example.com",
      relationship: "Owner",
      agreement: true
    });
    assert.strictEqual(result.valid, false, "Invalid state should fail");
    assert.ok(result.errors.state, "State error expected");
  });

  // Invalid purpose
  test("invalid purpose returns error", () => {
    let result = validateSubmission({
      title: "Test Property",
      purpose: "trade",
      propertyType: "Apartment",
      description: "A test property description with enough text.",
      state: "Lagos",
      lga: "Ikeja",
      address: "123 Test Street",
      price: 1000000,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "test@example.com",
      relationship: "Owner",
      agreement: true
    });
    assert.strictEqual(result.valid, false, "Invalid purpose should fail");
    assert.ok(result.errors.purpose, "Purpose error expected");
  });

  // Excessive field lengths
  test("excessive title length returns error", () => {
    const longTitle = "A".repeat(121);
    let result = validateSubmission({
      title: longTitle,
      purpose: "sale",
      propertyType: "Apartment",
      description: "A test property description with enough text.",
      state: "Lagos",
      lga: "Ikeja",
      address: "123 Test Street",
      price: 1000000,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "test@example.com",
      relationship: "Owner",
      agreement: true
    });
    assert.strictEqual(result.valid, false, "Long title should fail");
    assert.ok(result.errors.title, "Title length error expected");
  });

  // Unexpected fields (NoSQL injection prevention)
  test("unexpected fields are rejected", () => {
    let result = validateSubmission({
      title: "Test Property",
      purpose: "sale",
      propertyType: "Apartment",
      description: "A test property description with enough text.",
      state: "Lagos",
      lga: "Ikeja",
      address: "123 Test Street",
      price: 1000000,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "test@example.com",
      relationship: "Owner",
      agreement: true,
      approvalStatus: "approved",
      isPublished: true,
      "$where": "function() { return true; }"
    });
    assert.strictEqual(result.valid, false, "Unexpected fields should fail");
    assert.ok(result.errors._form, "Unexpected fields error expected");
  });

  // Invalid phone
  test("invalid phone number returns error", () => {
    let result = validateSubmission({
      title: "Test Property",
      purpose: "sale",
      propertyType: "Apartment",
      description: "A test property description with enough text.",
      state: "Lagos",
      lga: "Ikeja",
      address: "123 Test Street",
      price: 1000000,
      sellerName: "Test User",
      sellerPhone: "abc",
      sellerEmail: "test@example.com",
      relationship: "Owner",
      agreement: true
    });
    assert.strictEqual(result.valid, false, "Invalid phone should fail");
    assert.ok(result.errors.sellerPhone, "Phone error expected");
  });

  // Invalid relationship
  test("invalid relationship returns error", () => {
    let result = validateSubmission({
      title: "Test Property",
      purpose: "sale",
      propertyType: "Apartment",
      description: "A test property description with enough text.",
      state: "Lagos",
      lga: "Ikeja",
      address: "123 Test Street",
      price: 1000000,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "test@example.com",
      relationship: "God",
      agreement: true
    });
    assert.strictEqual(result.valid, false, "Invalid relationship should fail");
    assert.ok(result.errors.relationship, "Relationship error expected");
  });

  // Agreement not checked
  test("unchecked agreement returns error", () => {
    let result = validateSubmission({
      title: "Test Property",
      purpose: "sale",
      propertyType: "Apartment",
      description: "A test property description with enough text.",
      state: "Lagos",
      lga: "Ikeja",
      address: "123 Test Street",
      price: 1000000,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "test@example.com",
      relationship: "Owner",
      agreement: false
    });
    assert.strictEqual(result.valid, false, "Unchecked agreement should fail");
    assert.ok(result.errors.agreement, "Agreement error expected");
  });

  // International phone format (+234)
  test("international phone format (+234) is accepted", () => {
    let result = validateSubmission({
      title: "Test Property",
      purpose: "sale",
      propertyType: "Apartment",
      description: "A test property description with enough text.",
      state: "Lagos",
      lga: "Ikeja",
      address: "123 Test Street",
      price: 1000000,
      sellerName: "Test User",
      sellerPhone: "+2348012345678",
      sellerEmail: "test@example.com",
      relationship: "Owner",
      agreement: true
    });
    assert.strictEqual(result.valid, true, "Valid international phone should pass");
  });

  // Zero bedrooms allowed for land
  test("zero bedrooms is valid for land", () => {
    let result = validateSubmission({
      title: "Plot of Land",
      purpose: "sale",
      propertyType: "Land",
      description: "A plot of land for sale.",
      state: "Federal Capital Territory",
      lga: "AMAC",
      address: "Plot 123, Cadastral Zone",
      price: 50000000,
      bedrooms: 0,
      bathrooms: 0,
      toilets: 0,
      sellerName: "Test User",
      sellerPhone: "08012345678",
      sellerEmail: "test@example.com",
      relationship: "Owner",
      agreement: true
    });
    assert.strictEqual(result.valid, true, "Zero bedrooms should be valid");
  });

  console.log(`\nValidation tests: ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

main().then(({ passed, failed }) => {
  process.exit(failed > 0 ? 1 : 0);
});
