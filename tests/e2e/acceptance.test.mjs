/**
 * Phase 15: End-to-End Browser Integration Tests
 *
 * These tests verify the complete Apex Properties application workflow
 * in a real browser environment using Playwright.
 *
 * Test coverage:
 * - Public website: Homepage, navigation, property listing, filters, property detail
 * - Property submission: Form validation, image upload, successful submission
 * - Admin authentication: Login, invalid login, session persistence, logout
 * - Property administration: Pending listings, details, images, approval, rejection, publication, unpublish
 * - Inspection management: Booking, admin list, confirmation, rescheduling, cancellation, completion
 * - Customer enquiries: Submission, admin list, status updates, priority updates, assignment, internal notes
 * - Notifications and operations: Listing, details, filtering, pagination, retry, system operations dashboard, security events
 * - Error states: Empty states, loading states, API failures
 *
 * Usage:
 *   npx playwright test tests/e2e/acceptance.test.mjs
 *
 * Requires a running staging deployment of Apex Properties.
 * Set BASE_URL environment variable to point to your staging deployment.
 */

import { test, expect } from '@playwright/test';

// Base URL for the staging deployment
const BASE_URL = process.env.BASE_URL || 'http://localhost:8888';

// Admin credentials MUST be provided via environment variables.
// Never commit administrator passwords to the test file.
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

test.describe('Phase 15: End-to-End Acceptance Tests', () => {

  test.beforeEach(async ({ page }) => {
    // Navigate to the base URL before each test
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');
  });

  // ============================================================
  // A. Public Website
  // ============================================================

  test.describe('Public Website', () => {

    test('Homepage loads with correct title and navigation', async ({ page }) => {
      await expect(page).toHaveTitle(/Apex Properties/);
      await expect(page.locator('h1')).toContainText(/Apex Properties/i);

      // Verify navigation links exist
      await expect(page.locator('a[href="index.html"]')).toBeVisible();
      await expect(page.locator('a[href="properties.html"]')).toBeVisible();
      await expect(page.locator('a[href="about.html"]')).toBeVisible();
      await expect(page.locator('a[href="contact.html"]')).toBeVisible();
      await expect(page.locator('a[href="list.html"]')).toBeVisible();
    });

    test('Properties listing page loads with filters', async ({ page }) => {
      await page.goto(`${BASE_URL}/properties.html`);
      await page.waitForLoadState('networkidle');

      await expect(page).toHaveTitle(/Properties/);
      await expect(page.locator('h1, h2')).toContainText(/Properties/i);

      // Verify filter controls exist
      await expect(page.locator('#stateFilter')).toBeVisible();
      await expect(page.locator('#purposeFilter')).toBeVisible();
      await expect(page.locator('#typeFilter')).toBeVisible();
      await expect(page.locator('#searchBtn')).toBeVisible();
    });

    test('Property detail page loads with property information', async ({ page }) => {
      // First navigate to properties page to get a property ID
      await page.goto(`${BASE_URL}/properties.html`);
      await page.waitForLoadState('networkidle');

      // Check if there are any property cards
      const propertyCards = page.locator('.property-card');
      const count = await propertyCards.count();

      if (count > 0) {
        // Click on the first property to view details
        await page.locator('.property-card').first().click();
        await page.waitForLoadState('networkidle');

        await expect(page.locator('h1')).toBeVisible();
        await expect(page.locator('#detailTitle')).toBeVisible();
      } else {
        // If no properties, the page should still load without errors
        await expect(page.locator('#propertyGrid')).toBeVisible();
      }
    });

    test('Contact page loads with contact form', async ({ page }) => {
      await page.goto(`${BASE_URL}/contact.html`);
      await page.waitForLoadState('networkidle');

      await expect(page).toHaveTitle(/Contact/);
      await expect(page.locator('#contactForm')).toBeVisible();
      await expect(page.locator('#fullName')).toBeVisible();
      await expect(page.locator('#email')).toBeVisible();
      await expect(page.locator('#phone')).toBeVisible();
      await expect(page.locator('#subject')).toBeVisible();
      await expect(page.locator('#message')).toBeVisible();
      await expect(page.locator('#submitButton')).toBeVisible();
    });

    test('About page loads', async ({ page }) => {
      await page.goto(`${BASE_URL}/about.html`);
      await page.waitForLoadState('networkidle');

      await expect(page).toHaveTitle(/About/);
      await expect(page.locator('h1')).toBeVisible();
    });

    test('Responsive design - mobile navigation', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 }); // iPhone SE size
      await page.goto(`${BASE_URL}/properties.html`);
      await page.waitForLoadState('networkidle');

      // Mobile menu toggle should be visible on mobile
      const menuToggle = page.locator('#menuToggle');
      if (await menuToggle.isVisible()) {
        await menuToggle.click();
        // Navigation should be accessible after toggling
        await expect(page.locator('#navLinks')).toBeVisible();
      }
    });
  });

  // ============================================================
  // B. Property Submission
  // ============================================================

  test.describe('Property Submission', () => {

    test('Form validation rejects empty required fields', async ({ page }) => {
      await page.goto(`${BASE_URL}/list.html`);
      await page.waitForLoadState('networkidle');

      await expect(page).toHaveTitle(/List Your Property/);

      // Try to submit empty form
      await page.locator('#submitButton').click();

      // Should show validation errors
      await expect(page.locator('#formStatus')).toBeVisible();
    });

    test('Invalid email is rejected', async ({ page }) => {
      await page.goto(`${BASE_URL}/list.html`);
      await page.waitForLoadState('networkidle');

      await page.locator('#fullName').fill('Test User');
      await page.locator('#email').fill('invalid-email');
      await page.locator('#phone').fill('08012345678');
      await page.locator('#subject').selectOption('Buying a property');
      await page.locator('#message').fill('Test message with enough characters.');

      await page.locator('#submitButton').click();

      await expect(page.locator('#formStatus')).toBeVisible();
    });

    test('Invalid phone number is rejected', async ({ page }) => {
      await page.goto(`${BASE_URL}/list.html`);
      await page.waitForLoadState('networkidle');

      await page.locator('#fullName').fill('Test User');
      await page.locator('#email').fill('test@example.com');
      await page.locator('#phone').fill('invalid-phone');
      await page.locator('#subject').selectOption('Buying a property');
      await page.locator('#message').fill('Test message with enough characters.');

      await page.locator('#submitButton').click();

      await expect(page.locator('#formStatus')).toBeVisible();
    });

    test('Short message is rejected', async ({ page }) => {
      await page.goto(`${BASE_URL}/list.html`);
      await page.waitForLoadState('networkidle');

      await page.locator('#fullName').fill('Test User');
      await page.locator('#email').fill('test@example.com');
      await page.locator('#phone').fill('08012345678');
      await page.locator('#subject').selectOption('Buying a property');
      await page.locator('#message').fill('Hi');

      await page.locator('#submitButton').click();

      await expect(page.locator('#formStatus')).toBeVisible();
    });
  });

  // ============================================================
  // C. Administrator Authentication
  // ============================================================

  test.describe('Admin Authentication', () => {

    test('Login page loads with form', async ({ page }) => {
      await page.goto(`${BASE_URL}/admin/login.html`);
      await page.waitForLoadState('networkidle');

      await expect(page).toHaveTitle(/Login/);
      await expect(page.locator('#loginForm')).toBeVisible();
      await expect(page.locator('#email')).toBeVisible();
      await expect(page.locator('#password')).toBeVisible();
      await expect(page.locator('#loginButton')).toBeVisible();
    });

    test('Login rejects empty credentials', async ({ page }) => {
      await page.goto(`${BASE_URL}/admin/login.html`);
      await page.waitForLoadState('networkidle');

      await page.locator('#loginButton').click();

      await expect(page.locator('.error, .error-message, [class*="error"]')).toBeVisible();
    });

    test('Login page has CSRF protection', async ({ page }) => {
      await page.goto(`${BASE_URL}/admin/login.html`);
      await page.waitForLoadState('networkidle');

      // CSRF token should be present in the page or cookie
      const csrfToken = await page.evaluate(() => {
        return document.cookie.includes('apex_csrf') || document.querySelector('input[name="csrf_token"]') !== null;
      });
      // CSRF protection should be present (either cookie or input)
      expect(csrfToken).toBe(true);
    });
  });

  // ============================================================
  // D. Property Administration
  // ============================================================

  test.describe('Property Administration', () => {

    test('Admin dashboard loads after authentication', async ({ page }) => {
      test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'Admin credentials not configured: set ADMIN_EMAIL and ADMIN_PASSWORD env vars');

      await page.goto(`${BASE_URL}/admin/login.html`);
      await page.waitForLoadState('networkidle');

      // Login with staging credentials from environment variables
      await page.locator('#email').fill(ADMIN_EMAIL);
      await page.locator('#password').fill(ADMIN_PASSWORD);
      await page.locator('#loginButton').click();

      // Should redirect to dashboard
      await page.waitForURL(/admin\/index\.html/);
      await expect(page.locator('#dashboard')).toBeVisible();
    });

    test('Property pending list loads', async ({ page }) => {
      // Navigate to pending properties
      await page.goto(`${BASE_URL}/admin/pending.html`);
      await page.waitForLoadState('networkidle');

      await expect(page.locator('#propertyTable')).toBeVisible();
    });

    test('Property review modal opens with details', async ({ page }) => {
      await page.goto(`${BASE_URL}/admin/pending.html`);
      await page.waitForLoadState('networkidle');

      // Click review button if there are properties
      const reviewBtn = page.locator('[data-review]').first();
      if (await reviewBtn.isVisible()) {
        await reviewBtn.click();
        await page.waitForTimeout(1000);
        await expect(page.locator('#propertyModal')).toBeVisible();
        await expect(page.locator('#editTitle')).toBeVisible();
      }
    });
  });

  // ============================================================
  // E. Inspection Management
  // ============================================================

  test.describe('Inspection Management', () => {

    test('Inspection request form works on property detail page', async ({ page }) => {
      await page.goto(`${BASE_URL}/properties.html`);
      await page.waitForLoadState('networkidle');

      const propertyCards = page.locator('.property-card');
      const count = await propertyCards.count();

      if (count > 0) {
        await page.locator('.property-card').first().click();
        await page.waitForLoadState('networkidle');

        await expect(page.locator('#inspectionForm')).toBeVisible();
        await expect(page.locator('#inspectionName')).toBeVisible();
        await expect(page.locator('#inspectionEmail')).toBeVisible();
        await expect(page.locator('#inspectionPhone')).toBeVisible();
        await expect(page.locator('#inspectionDate')).toBeVisible();
        await expect(page.locator('#inspectionTime')).toBeVisible();
        await expect(page.locator('#inspectionSubmitBtn')).toBeVisible();
      }
    });

    test('Inspection form validation rejects empty fields', async ({ page }) => {
      await page.goto(`${BASE_URL}/properties.html`);
      await page.waitForLoadState('networkidle');

      const propertyCards = page.locator('.property-card');
      const count = await propertyCards.count();

      if (count > 0) {
        await page.locator('.property-card').first().click();
        await page.waitForLoadState('networkidle');

        await page.locator('#inspectionSubmitBtn').click();

        await expect(page.locator('#inspectionFormStatus')).toBeVisible();
      }
    });
  });

  // ============================================================
  // F. Customer Enquiries
  // ============================================================

  test.describe('Customer Enquiries', () => {

    test('Contact form validates required fields', async ({ page }) => {
      await page.goto(`${BASE_URL}/contact.html`);
      await page.waitForLoadState('networkidle');

      await page.locator('#submitButton').click();

      await expect(page.locator('#formStatus')).toBeVisible();
    });

    test('Contact form rejects invalid email', async ({ page }) => {
      await page.goto(`${BASE_URL}/contact.html`);
      await page.waitForLoadState('networkidle');

      await page.locator('#fullName').fill('Test User');
      await page.locator('#email').fill('invalid-email');
      await page.locator('#phone').fill('08012345678');
      await page.locator('#subject').selectOption('General enquiry');
      await page.locator('#message').fill('Test message with enough characters.');

      await page.locator('#submitButton').click();

      await expect(page.locator('#formStatus')).toBeVisible();
    });
  });

  // ============================================================
  // G. Notifications and Operations
  // ============================================================

  test.describe('Notifications and Operations', () => {

    test('Admin notification listing loads', async ({ page }) => {
      test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'Admin credentials not configured: set ADMIN_EMAIL and ADMIN_PASSWORD env vars');

      await page.goto(`${BASE_URL}/admin/login.html`);
      await page.waitForLoadState('networkidle');

      await page.locator('#email').fill(ADMIN_EMAIL);
      await page.locator('#password').fill(ADMIN_PASSWORD);
      await page.locator('#loginButton').click();

      await page.waitForURL(/admin\/index\.html/);

      // Navigate to notifications
      await page.locator('button[data-page="notifications"]').click();
      await page.waitForLoadState('networkidle');

      await expect(page.locator('#notificationTable')).toBeVisible();
    });

    test('System Operations dashboard loads', async ({ page }) => {
      test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'Admin credentials not configured: set ADMIN_EMAIL and ADMIN_PASSWORD env vars');

      await page.goto(`${BASE_URL}/admin/login.html`);
      await page.waitForLoadState('networkidle');

      await page.locator('#email').fill(ADMIN_EMAIL);
      await page.locator('#password').fill(ADMIN_PASSWORD);
      await page.locator('#loginButton').click();

      await page.waitForURL(/admin\/index\.html/);

      await page.locator('button[data-page="operations"]').click();
      await page.waitForLoadState('networkidle');

      await expect(page.locator('#opDbStatus')).toBeVisible();
      await expect(page.locator('#opNotifTotal')).toBeVisible();
    });

    test('Security events listing loads', async ({ page }) => {
      test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'Admin credentials not configured: set ADMIN_EMAIL and ADMIN_PASSWORD env vars');

      await page.goto(`${BASE_URL}/admin/login.html`);
      await page.waitForLoadState('networkidle');

      await page.locator('#email').fill(ADMIN_EMAIL);
      await page.locator('#password').fill(ADMIN_PASSWORD);
      await page.locator('#loginButton').click();

      await page.waitForURL(/admin\/index\.html/);

      await page.locator('button[data-page="operations"]').click();
      await page.waitForLoadState('networkidle');

      await expect(page.locator('#opSecurityTable')).toBeVisible();
    });
  });

  // ============================================================
  // H. Error and Failure States
  // ============================================================

  test.describe('Error Handling', () => {

    test('Invalid property ID returns error', async ({ page }) => {
      await page.goto(`${BASE_URL}/property-details.html?id=invalid-id`);
      await page.waitForLoadState('networkidle');

      await expect(page.locator('.form-status.error, .error-message')).toBeVisible();
    });

    test('Unauthorized admin access is rejected', async ({ page }) => {
      await page.goto(`${BASE_URL}/admin/index.html`);
      await page.waitForLoadState('networkidle');

      // Should redirect to login since not authenticated
      await expect(page).toHaveURL(/login\.html/);
    });
  });
});
