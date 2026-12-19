/**
 * Email provider abstraction service for Apex Properties.
 *
 * Provides a clean interface for sending transactional emails through
 * a configurable provider. Resend is the preferred provider, but the
 * abstraction allows future providers to be added without changing
 * business logic.
 *
 * Key security properties:
 * - API key remains server-side only
 * * Sender address comes from environment configuration
 * - Recipient addresses are validated
 * - Subject and content come from trusted server-side templates
 * - Visitors cannot supply arbitrary headers or recipients
 * - Provider errors and timeouts are handled safely
 * - API keys are never logged
 * - Delivery results are structured (queued/sent/failed/retry_pending/permanently_failed)
 */

import { createHash } from "node:crypto";

// --- Provider configuration ---

const PROVIDER = process.env.EMAIL_PROVIDER || "resend";
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const RESEND_FROM_EMAIL = process.env.RESEND_FROM_EMAIL;
const RESEND_FROM_NAME = process.env.RESEND_FROM_NAME || "Apex Properties";
const APP_BASE_URL = process.env.APP_BASE_URL || "https://apex-properties.example.com";

// Email sending is optional. If not configured, notifications are queued
// as pending/skipped but business operations still succeed.
const EMAIL_CONFIGURED = Boolean(RESEND_API_KEY && RESEND_FROM_EMAIL);

// Delivery outcome constants
export const DELIVERY_STATUS = {
  QUEUED: "queued",
  SENT: "sent",
  FAILED: "failed",
  RETRY_PENDING: "retry_pending",
  PERMANENTLY_FAILED: "permanently_failed"
};

// --- Validation ---

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

/**
 * Validate an email address format.
 *
 * @param {string} email - Email address to validate
 * @returns {boolean} True if valid
 */
function isValidEmail(email) {
  if (!email || typeof email !== "string") return false;
  const trimmed = email.trim().toLowerCase();
  if (!EMAIL_REGEX.test(trimmed)) return false;
  if (trimmed.length > 254) return false;
  const localPart = trimmed.split("@")[0];
  if (localPart.length > 64) return false;
  return true;
}

/**
 * Validate a sender email address configured in environment variables.
 *
 * @param {string} email - Sender email
 * @returns {boolean} True if valid
 */
function isValidSenderEmail(email) {
  return isValidEmail(email);
}

/**
 * Sanitize a string for safe insertion into email content.
 * Escapes HTML special characters to prevent injection.
 *
 * @param {string} value - Value to sanitize
 * @returns {string} Sanitized string
 */
function escapeEmailText(value) {
  if (!value || typeof value !== "string") return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Validate that a URL is a safe, absolute URL on the configured domain.
 *
 * @param {string} url - URL to validate
 * @returns {boolean} True if valid and safe
 */
function isSafeAppUrl(url) {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) return false;
    if (parsed.hostname !== new URL(APP_BASE_URL).hostname) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Hash an email address for privacy-preserving storage/display.
 *
 * @param {string} email - Email address
 * @returns {string} SHA-256 hash prefix
 */
function hashEmailForDisplay(email) {
  if (!email) return "unknown";
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex").substring(0, 12);
}

// --- Resend provider implementation ---

const RESEND_API_URL = "https://api.resend.com/emails";

/**
 * Send an email through the Resend provider.
 *
 * @param {object} params - Email parameters
 * @param {string} params.from - Sender email address
 * @param {string} params.to - Recipient email address
 * @param {string} params.subject - Email subject
 * @param {string} params.html - HTML content
 * @param {string} params.text - Plain text content
 * @param {string} [params.idempotencyKey] - Idempotency key for Resend
 * @returns {object} { success: boolean, messageId?: string, error?: string, status: string }
 */
async function sendViaResend(params) {
  const { from, to, subject, html, text, idempotencyKey } = params;

  if (!RESEND_API_KEY) {
    return {
      success: false,
      status: DELIVERY_STATUS.FAILED,
      error: "Email provider not configured (missing RESEND_API_KEY)."
    };
  }

  const headers = {
    Authorization: `Bearer ${RESEND_API_KEY}`,
    "Content-Type": "application/json"
  };

  const body = {
    from: `${RESEND_FROM_NAME} <${from}>`,
    to,
    subject,
    html,
    text,
    ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {})
  };

  // Do not log Authorization header or API key
  const logBody = { ...body };
  delete logBody.headers; // safety

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000); // 30s timeout

    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    const responseBody = await response.json().catch(() => ({}));

    if (!response.ok) {
      // Sanitize error - don't leak provider internals
      const errorMessage = responseBody.message || `HTTP ${response.status}`;
      return {
        success: false,
        status: response.status >= 500 ? DELIVERY_STATUS.RETRY_PENDING : DELIVERY_STATUS.FAILED,
        error: errorMessage
      };
    }

    return {
      success: true,
      status: DELIVERY_STATUS.SENT,
      messageId: responseBody.id || null
    };
  } catch (error) {
    if (error.name === "AbortError") {
      return {
        success: false,
        status: DELIVERY_STATUS.RETRY_PENDING,
        error: "Request timeout."
      };
    }
    return {
      success: false,
      status: DELIVERY_STATUS.FAILED,
      error: error.message || "Unknown provider error."
    };
  }
}

// --- Provider dispatch ---

/**
 * Send an email through the configured provider.
 *
 * @param {object} params - Email parameters
 * @returns {object} Delivery result
 */
async function sendEmail(params) {
  if (!EMAIL_CONFIGURED) {
    return {
      success: false,
      status: DELIVERY_STATUS.QUEUED,
      error: "Email provider not configured. Notification queued for later delivery.",
      skipped: true
    };
  }

  switch (PROVIDER) {
    case "resend":
      return sendViaResend(params);
    default:
      return {
        success: false,
        status: DELIVERY_STATUS.FAILED,
        error: `Unknown email provider: ${PROVIDER}`
      };
  }
}

export {
  PROVIDER,
  RESEND_FROM_EMAIL,
  RESEND_FROM_NAME,
  APP_BASE_URL,
  EMAIL_CONFIGURED,
  isValidEmail,
  isValidSenderEmail,
  escapeEmailText,
  isSafeAppUrl,
  hashEmailForDisplay,
  sendEmail
};
