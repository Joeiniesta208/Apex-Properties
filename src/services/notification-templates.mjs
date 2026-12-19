/**
 * Email template service for Apex Properties.
 *
 * Provides server-side HTML and plain-text email templates for all
 * transactional notification events. Templates use consistent Apex
 * Properties branding and are designed to be responsive on mobile.
 *
 * Security properties:
 * - All user-supplied text is HTML-escaped before insertion
 * - User-submitted HTML is never rendered
 * - Arbitrary URLs from visitor input are not allowed in templates
 * - Header injection is prevented (subject and content are sanitized)
 * - Plain-text alternative is provided for every HTML email
 * - No internal database identifiers or security metadata exposed
 */

import { escapeEmailText, isSafeAppUrl } from "./email-service.mjs";
import { NOTIFICATION_EVENTS } from "./notification-outbox.mjs";

const APP_NAME = "Apex Properties";
const DEFAULT_FROM_NAME = "Apex Properties";
const APP_BASE_URL = process.env.APP_BASE_URL || "https://apex-properties.example.com";

// --- Template rendering helpers ---

/**
 * Escape a value for safe insertion into HTML email content.
 * @param {string} value - Value to escape
 * @returns {string} Escaped string
 */
function esc(value) {
  return escapeEmailText(value ?? "");
}

/**
 * Get the branded application URL if safe, otherwise return the base URL.
 * @param {string} path - URL path
 * @returns {string} Safe absolute URL
 */
function appUrl(path = "") {
  const url = `${APP_BASE_URL}${path}`;
  return isSafeAppUrl(url) ? url : APP_BASE_URL;
}

/**
 * Base HTML template wrapper with Apex Properties branding.
 *
 * @param {object} params - Template parameters
 * @param {string} params.title - Email title
 * @param {string} params.preheader - Preheader text
 * @param {string} params.content - Main HTML content
 * @param {string} params.footerText - Footer text
 * @returns {string} Complete HTML email
 */
function baseHtmlTemplate({ title, preheader, content, footerText }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
  <style>
    @media (max-width: 600px) {
      .container { width: 100% !important; padding: 16px !important; }
      .header { padding: 24px 16px !important; }
      .body { padding: 24px 16px !important; }
      .footer { padding: 16px !important; }
      .button { display: block !important; width: 100% !important; text-align: center !important; }
    }
    body { margin: 0; padding: 0; font-family: 'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f5f7f5; color: #25332c; }
    .container { max-width: 600px; margin: 0 auto; background-color: #ffffff; }
    .header { background-color: #173f35; padding: 32px 24px; text-align: center; }
    .header h1 { margin: 0; color: #ffffff; font-size: 24px; font-weight: 700; letter-spacing: 2px; }
    .body { padding: 32px 24px; }
    .body h2 { color: #173f35; font-size: 20px; margin-top: 0; }
    .body p { color: #25332c; font-size: 14px; line-height: 1.6; margin: 16px 0; }
    .reference-box { background-color: #e7f5ec; border: 1px solid #c5a36a; border-radius: 6px; padding: 16px; margin: 24px 0; }
    .reference-box .label { color: #829087; font-size: 12px; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px; }
    .reference-box .value { color: #173f35; font-size: 16px; font-weight: 700; }
    .button { display: inline-block; background-color: #c5a36a; color: #102e27; text-decoration: none; padding: 14px 28px; border-radius: 6px; font-weight: 700; font-size: 14px; margin: 24px 0; }
    .footer { background-color: #102e27; color: #ffffff; padding: 24px; font-size: 12px; text-align: center; }
    .footer a { color: #c5a36a; text-decoration: none; }
    .divider { border: none; border-top: 1px solid #e8ece8; margin: 24px 0; }
    .detail-row { display: flex; justify-content: space-between; border-bottom: 1px solid #e8ece8; padding: 8px 0; font-size: 14px; }
    .detail-row .label { color: #829087; }
    .detail-row .value { color: #25332c; font-weight: 600; }
    .warning { color: #c84b4b; font-size: 13px; font-weight: 600; margin: 16px 0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${esc(APP_NAME)}</h1>
    </div>
    <div class="body">
      ${preheader ? `<p style="font-size:12px;color:#829087;font-style:italic;">${esc(preheader)}</p>` : ""}
      ${content}
      <hr class="divider">
      ${footerText ? `<p style="font-size:12px;color:#829087;">${esc(footerText)}</p>` : ""}
    </div>
    <div class="footer">
      <p>${esc(APP_NAME)} &bull; Exceptional properties. Trusted guidance. Lasting value.</p>
      <p><a href="${appUrl("/")}">Visit our website</a></p>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Base plain-text template wrapper.
 *
 * @param {object} params - Template parameters
 * @returns {string} Complete plain-text email
 */
function baseTextTemplate({ title, preheader, content, footerText }) {
  const lines = [
    `${APP_NAME}`,
    "",
    esc(title),
    ""
  ];

  if (preheader) {
    lines.push(esc(preheader), "");
  }

  lines.push(esc(content), "");

  if (footerText) {
    lines.push(esc(footerText), "");
  }

  lines.push(
    `---`,
    `${APP_NAME}`,
    `Visit our website: ${appUrl("/")}`,
    ""
  );

  return lines.join("\n");
}

// --- Template: Property Submission Acknowledgement ---

/**
 * Template for property submission acknowledgement.
 * Sent when a visitor successfully submits a property for review.
 *
 * @param {object} data - Template data
 * @param {string} data.submissionReference - Property submission reference
 * @param {string} data.propertyTitle - Property title
 * @param {string} data.submitterName - Submitter name
 * @returns {object} { html, text, subject }
 */
export function propertySubmissionAck(data) {
  const { submissionReference, propertyTitle, submitterName } = data;
  const subject = `${APP_NAME} — Property Submission Received (${submissionReference})`;

  const htmlContent = `
    <h2>Thank you for submitting your property, ${esc(submitterName)}.</h2>
    <p>We have received your property submission and it is now pending administrator review.</p>
    <div class="reference-box">
      <div class="label">Submission Reference</div>
      <div class="value">${esc(submissionReference)}</div>
    </div>
    <div class="detail-row">
      <span class="label">Property Title</span>
      <span class="value">${esc(propertyTitle)}</div>
    </div>
    <div class="detail-row">
      <span class="label">Status</span>
      <span class="value">Pending Review</span>
    </div>
    <p class="warning">Please note: Submission does not mean approval or publication. Your property will be reviewed by our team and will only be visible to the public once approved and published.</p>
    <p>You can track your submission using the reference number above. If you have any questions, please contact us using the details below.</p>
  `;

  const textContent = `
Thank you for submitting your property, ${esc(submitterName)}.

We have received your property submission and it is now pending administrator review.

Submission Reference: ${esc(submissionReference)}
Property Title: ${esc(propertyTitle)}
Status: Pending Review

Please note: Submission does not mean approval or publication. Your property will be reviewed by our team and will only be visible to the public once approved and published.

You can track your submission using the reference number above. If you have any questions, please contact us using the details below.
  `;

  return {
    subject,
    html: baseHtmlTemplate({
      title: subject,
      preheader: "Your property submission has been received.",
      content: htmlContent,
      footerText: `Submission Reference: ${esc(submissionReference)}`
    }),
    text: baseTextTemplate({
      title: subject,
      preheader: "Your property submission has been received.",
      content: textContent,
      footerText: `Submission Reference: ${esc(submissionReference)}`
    })
  };
}

// --- Template: Inspection Request Acknowledgement ---

/**
 * Template for inspection request acknowledgement.
 * Sent when a visitor requests a property inspection.
 *
 * @param {object} data - Template data
 * @returns {object} { html, text, subject }
 */
export function inspectionRequestAck(data) {
  const {
    inspectionReference,
    propertyTitle,
    visitorName,
    preferredDate,
    preferredTime
  } = data;
  const subject = `${APP_NAME} — Inspection Request Received (${inspectionReference})`;

  const htmlContent = `
    <h2>Thank you for requesting an inspection, ${esc(visitorName)}.</h2>
    <p>We have received your inspection request. It is awaiting administrator confirmation.</p>
    <div class="reference-box">
      <div class="label">Inspection Reference</div>
      <div class="value">${esc(inspectionReference)}</div>
    </div>
    <div class="detail-row">
      <span class="label">Property</span>
      <span class="value">${esc(propertyTitle)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Preferred Date</span>
      <span class="value">${esc(preferredDate)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Preferred Time (WAT)</span>
      <span class="value">${esc(preferredTime)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Status</span>
      <span class="value">Pending Confirmation</span>
    </div>
    <p class="warning">Please note: Your preferred date and time have been received but are not yet confirmed. An administrator will review your request and confirm or propose a new appointment time.</p>
  `;

  const textContent = `
Thank you for requesting an inspection, ${esc(visitorName)}.

We have received your inspection request. It is awaiting administrator confirmation.

Inspection Reference: ${esc(inspectionReference)}
Property: ${esc(propertyTitle)}
Preferred Date: ${esc(preferredDate)}
Preferred Time (WAT): ${esc(preferredTime)}
Status: Pending Confirmation

Please note: Your preferred date and time have been received but are not yet confirmed. An administrator will review your request and confirm or propose a new appointment time.
  `;

  return {
    subject,
    html: baseHtmlTemplate({
      title: subject,
      preheader: "Your inspection request has been received.",
      content: htmlContent,
      footerText: `Inspection Reference: ${esc(inspectionReference)}`
    }),
    text: baseTextTemplate({
      title: subject,
      preheader: "Your inspection request has been received.",
      content: textContent,
      footerText: `Inspection Reference: ${esc(inspectionReference)}`
    })
  };
}

// --- Template: Inspection Confirmation ---

/**
 * Template for inspection confirmation.
 * Sent when an administrator confirms an inspection appointment.
 *
 * @param {object} data - Template data
 * @returns {object} { html, text, subject }
 */
export function inspectionConfirmed(data) {
  const {
    inspectionReference,
    propertyTitle,
    propertyLocation,
    visitorName,
    confirmedDate,
    confirmedTime
  } = data;
  const subject = `${APP_NAME} — Inspection Confirmed (${inspectionReference})`;

  const htmlContent = `
    <h2>Your inspection has been confirmed, ${esc(visitorName)}.</h2>
    <p>An administrator has confirmed your property inspection appointment.</p>
    <div class="reference-box">
      <div class="label">Inspection Reference</div>
      <div class="value">${esc(inspectionReference)}</div>
    </div>
    <div class="detail-row">
      <span class="label">Property</span>
      <span class="value">${esc(propertyTitle)}</span>
    </div>
    ${propertyLocation ? `<div class="detail-row"><span class="label">Location</span><span class="value">${esc(propertyLocation)}</span></div>` : ""}
    <div class="detail-row">
      <span class="label">Confirmed Date</span>
      <span class="value">${esc(confirmedDate)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Confirmed Time (WAT)</span>
      <span class="value">${esc(confirmedTime)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Status</span>
      <span class="value">Confirmed</span>
    </div>
    <p>Please arrive on time for your appointment. If you need to reschedule or cancel, please contact us using the details below.</p>
  `;

  const textContent = `
Your inspection has been confirmed, ${esc(visitorName)}.

An administrator has confirmed your property inspection appointment.

Inspection Reference: ${esc(inspectionReference)}
Property: ${esc(propertyTitle)}
${propertyLocation ? `Location: ${esc(propertyLocation)}
` : ""}Confirmed Date: ${esc(confirmedDate)}
Confirmed Time (WAT): ${esc(confirmedTime)}
Status: Confirmed

Please arrive on time for your appointment. If you need to reschedule or cancel, please contact us using the details below.
  `;

  return {
    subject,
    html: baseHtmlTemplate({
      title: subject,
      preheader: "Your inspection appointment is confirmed.",
      content: htmlContent,
      footerText: `Inspection Reference: ${esc(inspectionReference)}`
    }),
    text: baseTextTemplate({
      title: subject,
      preheader: "Your inspection appointment is confirmed.",
      content: textContent,
      footerText: `Inspection Reference: ${esc(inspectionReference)}`
    })
  };
}

// --- Template: Inspection Rescheduled ---

/**
 * Template for inspection rescheduling.
 * Sent when an administrator reschedules an inspection appointment.
 *
 * @param {object} data - Template data
 * @returns {object} { html, text, subject }
 */
export function inspectionRescheduled(data) {
  const {
    inspectionReference,
    propertyTitle,
    visitorName,
    previousDate,
    previousTime,
    newDate,
    newTime
  } = data;
  const subject = `${APP_NAME} — Inspection Rescheduled (${inspectionReference})`;

  const htmlContent = `
    <h2>Your inspection has been rescheduled, ${esc(visitorName)}.</h2>
    <p>An administrator has updated your property inspection appointment.</p>
    <div class="reference-box">
      <div class="label">Inspection Reference</div>
      <div class="value">${esc(inspectionReference)}</div>
    </div>
    <div class="detail-row">
      <span class="label">Property</span>
      <span class="value">${esc(propertyTitle)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Previous Date (WAT)</span>
      <span class="value">${esc(previousDate)} ${esc(previousTime)}</span>
    </div>
    <div class="detail-row">
      <span class="label">New Date (WAT)</span>
      <span class="value" style="color:#173f35;font-weight:700;">${esc(newDate)} ${esc(newTime)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Status</span>
      <span class="value">Rescheduled</span>
    </div>
    <p class="warning">The new appointment replaces the previous one. Please use the new date and time above.</p>
  `;

  const textContent = `
Your inspection has been rescheduled, ${esc(visitorName)}.

An administrator has updated your property inspection appointment.

Inspection Reference: ${esc(inspectionReference)}
Property: ${esc(propertyTitle)}
Previous Date (WAT): ${esc(previousDate)} ${esc(previousTime)}
New Date (WAT): ${esc(newDate)} ${esc(newTime)}
Status: Rescheduled

The new appointment replaces the previous one. Please use the new date and time above.
  `;

  return {
    subject,
    html: baseHtmlTemplate({
      title: subject,
      preheader: "Your inspection appointment has been rescheduled.",
      content: htmlContent,
      footerText: `Inspection Reference: ${esc(inspectionReference)}`
    }),
    text: baseTextTemplate({
      title: subject,
      preheader: "Your inspection appointment has been rescheduled.",
      content: textContent,
      footerText: `Inspection Reference: ${esc(inspectionReference)}`
    })
  };
}

// --- Template: Inspection Cancellation ---

/**
 * Template for inspection cancellation.
 * Sent when an administrator cancels an inspection appointment.
 *
 * @param {object} data - Template data
 * @returns {object} { html, text, subject }
 */
export function inspectionCancelled(data) {
  const {
    inspectionReference,
    propertyTitle,
    visitorName
  } = data;
  const subject = `${APP_NAME} — Inspection Cancelled (${inspectionReference})`;

  const htmlContent = `
    <h2>Your inspection has been cancelled, ${esc(visitorName)}.</h2>
    <p>Your property inspection appointment has been cancelled.</p>
    <div class="reference-box">
      <div class="label">Inspection Reference</div>
      <div class="value">${esc(inspectionReference)}</div>
    </div>
    <div class="detail-row">
      <span class="label">Property</span>
      <span class="value">${esc(propertyTitle)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Status</span>
      <span class="value">Cancelled</span>
    </div>
    <p>If you would like to schedule a new inspection, please submit a new request through our website.</p>
  `;

  const textContent = `
Your inspection has been cancelled, ${esc(visitorName)}.

Your property inspection appointment has been cancelled.

Inspection Reference: ${esc(inspectionReference)}
Property: ${esc(propertyTitle)}
Status: Cancelled

If you would like to schedule a new inspection, please submit a new request through our website.
  `;

  return {
    subject,
    html: baseHtmlTemplate({
      title: subject,
      preheader: "Your inspection appointment has been cancelled.",
      content: htmlContent,
      footerText: `Inspection Reference: ${esc(inspectionReference)}`
    }),
    text: baseTextTemplate({
      title: subject,
      preheader: "Your inspection appointment has been cancelled.",
      content: textContent,
      footerText: `Inspection Reference: ${esc(inspectionReference)}`
    })
  };
}

// --- Template: Enquiry Acknowledgement ---

/**
 * Template for customer enquiry acknowledgement.
 * Sent when a visitor submits a general or property enquiry.
 *
 * @param {object} data - Template data
 * @returns {object} { html, text, subject }
 */
export function enquiryAck(data) {
  const {
    enquiryReference,
    customerName,
    category,
    propertyTitle,
    propertyReference
  } = data;
  const subject = `${APP_NAME} — Enquiry Received (${enquiryReference})`;

  const htmlContent = `
    <h2>Thank you for contacting us, ${esc(customerName)}.</h2>
    <p>We have received your enquiry and our team will review it.</p>
    <div class="reference-box">
      <div class="label">Enquiry Reference</div>
      <div class="value">${esc(enquiryReference)}</div>
    </div>
    <div class="detail-row">
      <span class="label">Category</span>
      <span class="value">${esc(category)}</span>
    </div>
    ${propertyTitle ? `<div class="detail-row"><span class="label">Property</span><span class="value">${esc(propertyTitle)}</span></div>` : ""}
    ${propertyReference ? `<div class="detail-row"><span class="label">Property Reference</span><span class="value">${esc(propertyReference)}</span></div>` : ""}
    <div class="detail-row">
      <span class="label">Status</span>
      <span class="value">New</span>
    </div>
    <p>Our team will review your enquiry and get back to you. You can track your enquiry using the reference number above.</p>
  `;

  const textContent = `
Thank you for contacting us, ${esc(customerName)}.

We have received your enquiry and our team will review it.

Enquiry Reference: ${esc(enquiryReference)}
Category: ${esc(category)}
${propertyTitle ? `Property: ${esc(propertyTitle)}
` : ""}${propertyReference ? `Property Reference: ${esc(propertyReference)}
` : ""}Status: New

Our team will review your enquiry and get back to you. You can track your enquiry using the reference number above.
  `;

  return {
    subject,
    html: baseHtmlTemplate({
      title: subject,
      preheader: "Your enquiry has been received.",
      content: htmlContent,
      footerText: `Enquiry Reference: ${esc(enquiryReference)}`
    }),
    text: baseTextTemplate({
      title: subject,
      preheader: "Your enquiry has been received.",
      content: textContent,
      footerText: `Enquiry Reference: ${esc(enquiryReference)}`
    })
  };
}

// --- Template: Admin New Property Notification ---

/**
 * Template for administrator notification about a new property submission.
 *
 * @param {object} data - Template data
 * @returns {object} { html, text, subject }
 */
export function adminNewProperty(data) {
  const { submissionReference, propertyTitle, submitterName, submitterEmail } = data;
  const subject = `${APP_NAME} — New Property Submission (${submissionReference})`;

  const htmlContent = `
    <h2>New Property Submission</h2>
    <p>A new property has been submitted and requires administrator review.</p>
    <div class="reference-box">
      <div class="label">Submission Reference</div>
      <div class="value">${esc(submissionReference)}</div>
    </div>
    <div class="detail-row">
      <span class="label">Property Title</span>
      <span class="value">${esc(propertyTitle)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Submitted By</span>
      <span class="value">${esc(submitterName)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Email</span>
      <span class="value">${esc(submitterEmail)}</span>
    </div>
    <p>Please log in to the admin dashboard to review and approve or reject this submission.</p>
  `;

  const textContent = `
New Property Submission

A new property has been submitted and requires administrator review.

Submission Reference: ${esc(submissionReference)}
Property Title: ${esc(propertyTitle)}
Submitted By: ${esc(submitterName)}
Email: ${esc(submitterEmail)}

Please log in to the admin dashboard to review and approve or reject this submission.
  `;

  return {
    subject,
    html: baseHtmlTemplate({
      title: subject,
      preheader: "New property submission awaiting review.",
      content: htmlContent,
      footerText: `Submission Reference: ${esc(submissionReference)}`
    }),
    text: baseTextTemplate({
      title: subject,
      preheader: "New property submission awaiting review.",
      content: textContent,
      footerText: `Submission Reference: ${esc(submissionReference)}`
    })
  };
}

// --- Template: Admin New Inspection Notification ---

/**
 * Template for administrator notification about a new inspection request.
 *
 * @param {object} data - Template data
 * @returns {object} { html, text, subject }
 */
export function adminNewInspection(data) {
  const { inspectionReference, propertyTitle, visitorName, visitorEmail, preferredDate, preferredTime } = data;
  const subject = `${APP_NAME} — New Inspection Request (${inspectionReference})`;

  const htmlContent = `
    <h2>New Inspection Request</h2>
    <p>A visitor has requested a property inspection. Please confirm or reschedule.</p>
    <div class="reference-box">
      <div class="label">Inspection Reference</div>
      <div class="value">${esc(inspectionReference)}</div>
    </div>
    <div class="detail-row">
      <span class="label">Property</span>
      <span class="value">${esc(propertyTitle)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Visitor</span>
      <span class="value">${esc(visitorName)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Email</span>
      <span class="value">${esc(visitorEmail)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Preferred Date (WAT)</span>
      <span class="value">${esc(preferredDate)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Preferred Time (WAT)</span>
      <span class="value">${esc(preferredTime)}</span>
    </div>
    <p>Please log in to the admin dashboard to manage this inspection request.</p>
  `;

  const textContent = `
New Inspection Request

A visitor has requested a property inspection. Please confirm or reschedule.

Inspection Reference: ${esc(inspectionReference)}
Property: ${esc(propertyTitle)}
Visitor: ${esc(visitorName)}
Email: ${esc(visitorEmail)}
Preferred Date (WAT): ${esc(preferredDate)}
Preferred Time (WAT): ${esc(preferredTime)}

Please log in to the admin dashboard to manage this inspection request.
  `;

  return {
    subject,
    html: baseHtmlTemplate({
      title: subject,
      preheader: "New inspection request awaiting action.",
      content: htmlContent,
      footerText: `Inspection Reference: ${esc(inspectionReference)}`
    }),
    text: baseTextTemplate({
      title: subject,
      preheader: "New inspection request awaiting action.",
      content: textContent,
      footerText: `Inspection Reference: ${esc(inspectionReference)}`
    })
  };
}

// --- Template: Admin New Enquiry Notification ---

/**
 * Template for administrator notification about a new customer enquiry.
 *
 * @param {object} data - Template data
 * @returns {object} { html, text, subject }
 */
export function adminNewEnquiry(data) {
  const { enquiryReference, customerName, customerEmail, category, propertyTitle } = data;
  const subject = `${APP_NAME} — New Customer Enquiry (${enquiryReference})`;

  const htmlContent = `
    <h2>New Customer Enquiry</h2>
    <p>A visitor has submitted a customer enquiry.</p>
    <div class="reference-box">
      <div class="label">Enquiry Reference</div>
      <div class="value">${esc(enquiryReference)}</div>
    </div>
    <div class="detail-row">
      <span class="label">Customer</span>
      <span class="value">${esc(customerName)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Email</span>
      <span class="value">${esc(customerEmail)}</span>
    </div>
    <div class="detail-row">
      <span class="label">Category</span>
      <span class="value">${esc(category)}</span>
    </div>
    ${propertyTitle ? `<div class="detail-row"><span class="label">Property</span><span class="value">${esc(propertyTitle)}</span></div>` : ""}
    <p>Please log in to the admin dashboard to manage this enquiry.</p>
  `;

  const textContent = `
New Customer Enquiry

A visitor has submitted a customer enquiry.

Enquiry Reference: ${esc(enquiryReference)}
Customer: ${esc(customerName)}
Email: ${esc(customerEmail)}
Category: ${esc(category)}
${propertyTitle ? `Property: ${esc(propertyTitle)}
` : ""}Please log in to the admin dashboard to manage this enquiry.
  `;

  return {
    subject,
    html: baseHtmlTemplate({
      title: subject,
      preheader: "New customer enquiry awaiting action.",
      content: htmlContent,
      footerText: `Enquiry Reference: ${esc(enquiryReference)}`
    }),
    text: baseTextTemplate({
      title: subject,
      preheader: "New customer enquiry awaiting action.",
      content: textContent,
      footerText: `Enquiry Reference: ${esc(enquiryReference)}`
    })
  };
}

// --- Template map for easy lookup ---

export const EMAIL_TEMPLATES = {
  [NOTIFICATION_EVENTS.PROPERTY_SUBMISSION_ACK]: propertySubmissionAck,
  [NOTIFICATION_EVENTS.INSPECTION_REQUEST_ACK]: inspectionRequestAck,
  [NOTIFICATION_EVENTS.INSPECTION_CONFIRMED]: inspectionConfirmed,
  [NOTIFICATION_EVENTS.INSPECTION_RESCHEDULED]: inspectionRescheduled,
  [NOTIFICATION_EVENTS.INSPECTION_CANCELLED]: inspectionCancelled,
  [NOTIFICATION_EVENTS.ENQUIRY_ACK]: enquiryAck,
  [NOTIFICATION_EVENTS.ADMIN_NEW_PROPERTY]: adminNewProperty,
  [NOTIFICATION_EVENTS.ADMIN_NEW_INSPECTION]: adminNewInspection,
  [NOTIFICATION_EVENTS.ADMIN_NEW_ENQUIRY]: adminNewEnquiry
};

/**
 * Get email template content for a notification event.
 *
 * @param {string} eventType - Notification event type
 * @param {object} data - Template data
 * @returns {object} { subject, html, text }
 * @throws {Error} If template not found
 */
export function getEmailTemplate(eventType, data) {
  const templateFn = EMAIL_TEMPLATES[eventType];
  if (!templateFn) {
    throw new Error(`No email template for event type: ${eventType}`);
  }
  return templateFn(data);
}
