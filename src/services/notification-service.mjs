/**
 * Notification service for Apex Properties.
 *
 * Coordinates email delivery through the provider abstraction and the
 * MongoDB-backed outbox pattern. Business services call queue functions
 * here after successful operations.
 *
 * Key design principles:
 * - Notifications are queued AFTER the business operation succeeds
 * - Email failures never reverse successful business operations
 * - Provider API keys remain server-side only
 * - Idempotency prevents duplicate notifications
 * - All email content comes from trusted server-side templates
 */

import { queueNotification, claimDueNotifications, markDelivered, markFailed, getNotificationStatus } from "./notification-outbox.mjs";
import { getEmailTemplate } from "./notification-templates.mjs";
import { sendEmail, DELIVERY_STATUS, isValidEmail } from "./email-service.mjs";
import { logSecurityEvent } from "./submission-service.mjs";
import { getDb } from "../database/connection.mjs";

const OUTBOX_COLLECTION = "notification_outbox";
const APP_NAME = "Apex Properties";

// --- Customer notification queue functions ---

/**
 * Queue a property submission acknowledgement email.
 *
 * Called after a property submission is successfully stored.
 *
 * @param {object} params - Notification parameters
 * @param {string} params.recipientEmail - Submitter's email
 * @param {string} params.submissionReference - Submission reference
 * @param {string} params.propertyTitle - Property title
 * @param {string} params.submitterName - Submitter name
 * @returns {object} Result object
 */
export async function queuePropertySubmissionAck(params) {
  const { recipientEmail, submissionReference, propertyTitle, submitterName } = params;

  if (!isValidEmail(recipientEmail)) {
    return {
      success: false,
      status: 400,
      error: "Invalid recipient email."
    };
  }

  const template = getEmailTemplate("property_submission_ack", {
    submissionReference,
    propertyTitle,
    submitterName
  });

  return queueNotification({
    eventType: "property_submission_ack",
    recipientEmail,
    recipientName: submitterName,
    subject: template.subject,
    templateId: "property_submission_ack",
    templateData: {
      submissionReference,
      propertyTitle,
      submitterName
    },
    referenceId: submissionReference
  });
}

/**
 * Queue an inspection request acknowledgement email.
 *
 * Called after an inspection request is successfully stored.
 *
 * @param {object} params - Notification parameters
 * @returns {object} Result object
 */
export async function queueInspectionRequestAck(params) {
  const {
    recipientEmail,
    inspectionReference,
    propertyTitle,
    visitorName,
    preferredDate,
    preferredTime
  } = params;

  if (!isValidEmail(recipientEmail)) {
    return {
      success: false,
      status: 400,
      error: "Invalid recipient email."
    };
  }

  const template = getEmailTemplate("inspection_request_ack", {
    inspectionReference,
    propertyTitle,
    visitorName,
    preferredDate,
    preferredTime
  });

  return queueNotification({
    eventType: "inspection_request_ack",
    recipientEmail,
    recipientName: visitorName,
    subject: template.subject,
    templateId: "inspection_request_ack",
    templateData: {
      inspectionReference,
      propertyTitle,
      visitorName,
      preferredDate,
      preferredTime
    },
    referenceId: inspectionReference
  });
}

/**
 * Queue an inspection confirmation email.
 *
 * Called after an administrator confirms an inspection.
 *
 * @param {object} params - Notification parameters
 * @returns {object} Result object
 */
export async function queueInspectionConfirmed(params) {
  const {
    recipientEmail,
    inspectionReference,
    propertyTitle,
    propertyLocation,
    visitorName,
    confirmedDate,
    confirmedTime
  } = params;

  if (!isValidEmail(recipientEmail)) {
    return {
      success: false,
      status: 400,
      error: "Invalid recipient email."
    };
  }

  const template = getEmailTemplate("inspection_confirmed", {
    inspectionReference,
    propertyTitle,
    propertyLocation,
    visitorName,
    confirmedDate,
    confirmedTime
  });

  return queueNotification({
    eventType: "inspection_confirmed",
    recipientEmail,
    recipientName: visitorName,
    subject: template.subject,
    templateId: "inspection_confirmed",
    templateData: {
      inspectionReference,
      propertyTitle,
      propertyLocation,
      visitorName,
      confirmedDate,
      confirmedTime
    },
    referenceId: inspectionReference
  });
}

/**
 * Queue an inspection rescheduled email.
 *
 * Called after an administrator reschedules an inspection.
 *
 * @param {object} params - Notification parameters
 * @returns {object} Result object
 */
export async function queueInspectionRescheduled(params) {
  const {
    recipientEmail,
    inspectionReference,
    propertyTitle,
    visitorName,
    previousDate,
    previousTime,
    newDate,
    newTime
  } = params;

  if (!isValidEmail(recipientEmail)) {
    return {
      success: false,
      status: 400,
      error: "Invalid recipient email."
    };
  }

  const template = getEmailTemplate("inspection_rescheduled", {
    inspectionReference,
    propertyTitle,
    visitorName,
    previousDate,
    previousTime,
    newDate,
    newTime
  });

  return queueNotification({
    eventType: "inspection_rescheduled",
    recipientEmail,
    recipientName: visitorName,
    subject: template.subject,
    templateId: "inspection_rescheduled",
    templateData: {
      inspectionReference,
      propertyTitle,
      visitorName,
      previousDate,
      previousTime,
      newDate,
      newTime
    },
    referenceId: inspectionReference
  });
}

/**
 * Queue an inspection cancellation email.
 *
 * Called after an administrator cancels an inspection.
 *
 * @param {object} params - Notification parameters
 * @returns {object} Result object
 */
export async function queueInspectionCancelled(params) {
  const {
    recipientEmail,
    inspectionReference,
    propertyTitle,
    visitorName
  } = params;

  if (!isValidEmail(recipientEmail)) {
    return {
      success: false,
      status: 400,
      error: "Invalid recipient email."
    };
  }

  const template = getEmailTemplate("inspection_cancelled", {
    inspectionReference,
    propertyTitle,
    visitorName
  });

  return queueNotification({
    eventType: "inspection_cancelled",
    recipientEmail,
    recipientName: visitorName,
    subject: template.subject,
    templateId: "inspection_cancelled",
    templateData: {
      inspectionReference,
      propertyTitle,
      visitorName
    },
    referenceId: inspectionReference
  });
}

/**
 * Queue a customer enquiry acknowledgement email.
 *
 * Called after an enquiry is successfully stored.
 *
 * @param {object} params - Notification parameters
 * @returns {object} Result object
 */
export async function queueEnquiryAck(params) {
  const {
    recipientEmail,
    enquiryReference,
    customerName,
    category,
    propertyTitle,
    propertyReference
  } = params;

  if (!isValidEmail(recipientEmail)) {
    return {
      success: false,
      status: 400,
      error: "Invalid recipient email."
    };
  }

  const template = getEmailTemplate("enquiry_ack", {
    enquiryReference,
    customerName,
    category,
    propertyTitle,
    propertyReference
  });

  return queueNotification({
    eventType: "enquiry_ack",
    recipientEmail,
    recipientName: customerName,
    subject: template.subject,
    templateId: "enquiry_ack",
    templateData: {
      enquiryReference,
      customerName,
      category,
      propertyTitle,
      propertyReference
    },
    referenceId: enquiryReference
  });
}

// --- Admin notification queue functions ---

const ADMIN_NOTIFICATION_EMAIL = process.env.ADMIN_NOTIFICATION_EMAIL;

/**
 * Queue an admin notification email for a new property submission.
 *
 * @param {object} params - Notification parameters
 * @returns {object} Result object
 */
export async function queueAdminNewProperty(params) {
  if (!ADMIN_NOTIFICATION_EMAIL || !isValidEmail(ADMIN_NOTIFICATION_EMAIL)) {
    return {
      success: false,
      status: 400,
      error: "Admin notification email not configured."
    };
  }

  const { submissionReference, propertyTitle, submitterName, submitterEmail } = params;

  const subject = `${APP_NAME} — New Property Submission (${submissionReference})`;
  const htmlContent = `
    <h2>New Property Submission</h2>
    <p>A new property has been submitted and requires administrator review.</p>
    <div class="reference-box">
      <div class="label">Submission Reference</div>
      <div class="value">${submissionReference}</div>
    </div>
    <div class="detail-row">
      <span class="label">Property Title</span>
      <span class="value">${propertyTitle}</span>
    </div>
    <div class="detail-row">
      <span class="label">Submitted By</span>
      <span class="value">${submitterName}</span>
    </div>
    <div class="detail-row">
      <span class="label">Email</span>
      <span class="value">${submitterEmail}</span>
    </div>
    <p>Please log in to the admin dashboard to review and approve or reject this submission.</p>
  `;

  const textContent = `
New Property Submission

A new property has been submitted and requires administrator review.

Submission Reference: ${submissionReference}
Property Title: ${propertyTitle}
Submitted By: ${submitterName}
Email: ${submitterEmail}

Please log in to the admin dashboard to review and approve or reject this submission.
  `;

  return queueNotification({
    eventType: "admin_new_property",
    recipientEmail: ADMIN_NOTIFICATION_EMAIL,
    recipientName: "Administrator",
    subject,
    templateId: "admin_new_property",
    templateData: {
      submissionReference,
      propertyTitle,
      submitterName,
      submitterEmail
    },
    referenceId: `admin-${submissionReference}`
  });
}

/**
 * Queue an admin notification email for a new inspection request.
 *
 * @param {object} params - Notification parameters
 * @returns {object} Result object
 */
export async function queueAdminNewInspection(params) {
  if (!ADMIN_NOTIFICATION_EMAIL || !isValidEmail(ADMIN_NOTIFICATION_EMAIL)) {
    return {
      success: false,
      status: 400,
      error: "Admin notification email not configured."
    };
  }

  const { inspectionReference, propertyTitle, visitorName, visitorEmail, preferredDate, preferredTime } = params;

  const subject = `${APP_NAME} — New Inspection Request (${inspectionReference})`;
  const htmlContent = `
    <h2>New Inspection Request</h2>
    <p>A visitor has requested a property inspection. Please confirm or reschedule.</p>
    <div class="reference-box">
      <div class="label">Inspection Reference</div>
      <div class="value">${inspectionReference}</div>
    </div>
    <div class="detail-row">
      <span class="label">Property</span>
      <span class="value">${propertyTitle}</span>
    </div>
    <div class="detail-row">
      <span class="label">Visitor</span>
      <span class="value">${visitorName}</span>
    </div>
    <div class="detail-row">
      <span class="label">Email</span>
      <span class="value">${visitorEmail}</span>
    </div>
    <div class="detail-row">
      <span class="label">Preferred Date (WAT)</span>
      <span class="value">${preferredDate}</span>
    </div>
    <div class="detail-row">
      <span class="label">Preferred Time (WAT)</span>
      <span class="value">${preferredTime}</span>
    </div>
    <p>Please log in to the admin dashboard to manage this inspection request.</p>
  `;

  const textContent = `
New Inspection Request

A visitor has requested a property inspection. Please confirm or reschedule.

Inspection Reference: ${inspectionReference}
Property: ${propertyTitle}
Visitor: ${visitorName}
Email: ${visitorEmail}
Preferred Date (WAT): ${preferredDate}
Preferred Time (WAT): ${preferredTime}

Please log in to the admin dashboard to manage this inspection request.
  `;

  return queueNotification({
    eventType: "admin_new_inspection",
    recipientEmail: ADMIN_NOTIFICATION_EMAIL,
    recipientName: "Administrator",
    subject,
    templateId: "admin_new_inspection",
    templateData: {
      inspectionReference,
      propertyTitle,
      visitorName,
      visitorEmail,
      preferredDate,
      preferredTime
    },
    referenceId: `admin-${inspectionReference}`
  });
}

/**
 * Queue an admin notification email for a new customer enquiry.
 *
 * @param {object} params - Notification parameters
 * @returns {object} Result object
 */
export async function queueAdminNewEnquiry(params) {
  if (!ADMIN_NOTIFICATION_EMAIL || !isValidEmail(ADMIN_NOTIFICATION_EMAIL)) {
    return {
      success: false,
      status: 400,
      error: "Admin notification email not configured."
    };
  }

  const { enquiryReference, customerName, customerEmail, category, propertyTitle } = params;

  const subject = `${APP_NAME} — New Customer Enquiry (${enquiryReference})`;
  const htmlContent = `
    <h2>New Customer Enquiry</h2>
    <p>A visitor has submitted a customer enquiry.</p>
    <div class="reference-box">
      <div class="label">Enquiry Reference</div>
      <div class="value">${enquiryReference}</div>
    </div>
    <div class="detail-row">
      <span class="label">Customer</span>
      <span class="value">${customerName}</span>
    </div>
    <div class="detail-row">
      <span class="label">Email</span>
      <span class="value">${customerEmail}</span>
    </div>
    <div class="detail-row">
      <span class="label">Category</span>
      <span class="value">${category}</span>
    </div>
    ${propertyTitle ? `<div class="detail-row"><span class="label">Property</span><span class="value">${propertyTitle}</span></div>` : ""}
    <p>Please log in to the admin dashboard to manage this enquiry.</p>
  `;

  const textContent = `
New Customer Enquiry

A visitor has submitted a customer enquiry.

Enquiry Reference: ${enquiryReference}
Customer: ${customerName}
Email: ${customerEmail}
Category: ${category}
${propertyTitle ? `Property: ${propertyTitle}
` : ""}Please log in to the admin dashboard to manage this enquiry.
  `;

  return queueNotification({
    eventType: "admin_new_enquiry",
    recipientEmail: ADMIN_NOTIFICATION_EMAIL,
    recipientName: "Administrator",
    subject,
    templateId: "admin_new_enquiry",
    templateData: {
      enquiryReference,
      customerName,
      customerEmail,
      category,
      propertyTitle
    },
    referenceId: `admin-${enquiryReference}`
  });
}

// --- Notification delivery worker ---

/**
 * Process due notifications from the outbox.
 *
 * Claims due notifications atomically, attempts delivery through the
 * provider, and updates delivery status accordingly.
 *
 * @param {object} params - Worker parameters
 * @param {string} [params.workerId] - Unique worker identifier
 * @param {number} [params.batchSize] - Batch size (default: 10)
 * @param {string} [params.secret] - Worker authorization secret
 * @returns {object} Result object
 * @throws {Error} If worker secret is invalid
 */
export async function processNotificationWorker(params = {}) {
  const { workerId = `worker-${Date.now()}`, batchSize = 10, secret } = params;

  // Authorize worker - require secret if configured
  const WORKER_SECRET = process.env.EMAIL_WORKER_SECRET;
  if (WORKER_SECRET && secret !== WORKER_SECRET) {
    throw new Error("Unauthorized worker access.");
  }

  const db = await getDb();

  const { claimed, count } = await claimDueNotifications({ workerId, batchSize });

  const results = {
    processed: 0,
    delivered: 0,
    failed: 0,
    permanentlyFailed: 0,
    skipped: 0,
    details: []
  };

  for (const notification of claimed) {
    results.processed++;

    // Get template content for rendering
    let htmlContent = null;
    let textContent = null;

    try {
      const template = getEmailTemplate(notification.eventType, notification.templateData || {});
      htmlContent = template.html;
      textContent = template.text;
    } catch (templateError) {
      // Template error - mark as permanently failed
      await markFailed(notification.notificationId, "Template rendering error", "template_error");
      results.permanentlyFailed++;
      results.details.push({
        notificationId: notification.notificationId,
        status: DELIVERY_STATUS.PERMANENTLY_FAILED,
        error: "Template rendering error"
      });
      continue;
    }

    // Attempt delivery
    const deliveryResult = await sendEmail({
      from: process.env.RESEND_FROM_EMAIL || "noreply@apex-properties.example.com",
      to: notification.recipientEmail,
      subject: notification.subject,
      html: htmlContent,
      text: textContent,
      idempotencyKey: notification.idempotencyKey
    });

    if (deliveryResult.success) {
      await markDelivered(notification.notificationId, deliveryResult.messageId);
      results.delivered++;
      results.details.push({
        notificationId: notification.notificationId,
        status: DELIVERY_STATUS.SENT,
        messageId: deliveryResult.messageId
      });
    } else if (deliveryResult.skipped) {
      // Provider not configured - keep as queued for later
      results.skipped++;
      results.details.push({
        notificationId: notification.notificationId,
        status: DELIVERY_STATUS.QUEUED,
        error: deliveryResult.error
      });
    } else if (deliveryResult.status === DELIVERY_STATUS.RETRY_PENDING) {
      await markFailed(notification.notificationId, deliveryResult.error, "provider_error");
      results.failed++;
      results.details.push({
        notificationId: notification.notificationId,
        status: DELIVERY_STATUS.RETRY_PENDING,
        error: deliveryResult.error
      });
    } else {
      // Permanent failure (invalid recipient, etc.)
      await markFailed(notification.notificationId, deliveryResult.error, "permanent_failure");
      results.permanentlyFailed++;
      results.details.push({
        notificationId: notification.notificationId,
        status: DELIVERY_STATUS.PERMANENTLY_FAILED,
        error: deliveryResult.error
      });
    }
  }

  return results;
}

export {
  OUTBOX_COLLECTION,
  queuePropertySubmissionAck,
  queueInspectionRequestAck,
  queueInspectionConfirmed,
  queueInspectionRescheduled,
  queueInspectionCancelled,
  queueEnquiryAck,
  queueAdminNewProperty,
  queueAdminNewInspection,
  queueAdminNewEnquiry,
  processNotificationWorker,
  getNotificationStatus,
  APP_NAME
};
