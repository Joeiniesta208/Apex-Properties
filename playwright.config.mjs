/**
 * Playwright configuration for Apex Properties end-to-end acceptance tests.
 *
 * These tests run against a live staging deployment and exercise the real
 * application through a browser. They are NOT mocked frontend tests.
 *
 * Usage:
 *   BASE_URL=https://apex-staging.netlify.app npx playwright test
 *
 * Viewports are configured as projects so the same suite runs at
 * desktop, laptop, tablet, mobile, and small mobile sizes.
 */

import { defineConfig, devices } from '@playwright/test';

const BASE_URL = process.env.BASE_URL || 'http://localhost:8888';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /.*\.test\.mjs$/,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,

  reporter: process.env.CI ? 'github' : 'list',

  // Maximum time each test can take.
  timeout: 30000,
  expect: {
    timeout: 5000,
  },

  use: {
    baseURL: BASE_URL,
    // Capture screenshot and trace only on failure to keep output small.
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    // Navigation/action timeouts.
    navigationTimeout: 30000,
    actionTimeout: 10000,
    // Do not send real administrator credentials in tests; they must come
    // from ADMIN_EMAIL / ADMIN_PASSWORD environment variables.
    ignoreHTTPSErrors: true,
  },

  // Run the suite at multiple viewports to verify responsive design.
  projects: [
    {
      name: 'desktop-1440',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'laptop-1280',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'tablet-768',
      use: { ...devices['iPad Air'], viewport: { width: 768, height: 1024 } },
    },
    {
      name: 'mobile-390',
      use: { ...devices['iPhone 12'], viewport: { width: 390, height: 844 } },
    },
    {
      name: 'small-mobile-360',
      use: { ...devices['iPhone SE'], viewport: { width: 360, height: 640 } },
    },
  ],

  webServer: undefined, // Tests require an externally deployed staging URL.
});
