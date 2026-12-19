"use strict";

/* =========================================
   APEX PROPERTIES - CONTACT FORM
   Customer enquiry submission connected to backend API.
   Phase 10: Customer enquiries and contact management.
   ========================================= */

const menuToggle = document.getElementById("menuToggle");
const navLinks = document.getElementById("navLinks");

menuToggle.addEventListener("click", () => {
  const isOpen = navLinks.classList.toggle("show");
  menuToggle.setAttribute("aria-expanded", String(isOpen));
});

document.querySelectorAll("#navLinks a").forEach(link => {
  link.addEventListener("click", () => {
    navLinks.classList.remove("show");
    menuToggle.setAttribute("aria-expanded", "false");
  });
});

document.getElementById("year").textContent = new Date().getFullYear();

// Replace this with your official WhatsApp number.
// Use international format without + or spaces.
const whatsappNumber = "234XXXXXXXXXX";

document.getElementById("whatsappLink").href =
  `https://wa.me/${whatsappNumber}?text=${encodeURIComponent("Hello Apex Properties, I would like to make an enquiry.")}`;

// Contact form
const contactForm = document.getElementById("contactForm");
const submitButton = document.getElementById("submitButton");
const formStatus = document.getElementById("formStatus");

// API endpoint
const ENQUIRIES_URL = "/api/public/enquiries";

// State
let isSubmitting = false;

// Category labels for display
const CATEGORY_LABELS = {
  "General enquiry": "General enquiry",
  "Buying a property": "Buying a property",
  "Renting a property": "Renting a property",
  "Selling a property": "Selling a property",
  "Listing a property": "Listing a property",
  "Property management": "Property management",
  "Partnership": "Partnership",
  "Other": "Other"
};

contactForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (isSubmitting) return;

  formStatus.textContent = "";
  formStatus.className = "form-status";

  const formData = new FormData(contactForm);

  const enquiryData = {
    fullName: formData.get("fullName").trim(),
    email: formData.get("email").trim(),
    phone: formData.get("phone").trim(),
    category: formData.get("subject"),
    message: formData.get("message").trim(),
    source: "Website contact form"
  };

  // Client-side validation
  let hasErrors = false;

  if (!enquiryData.fullName || enquiryData.fullName.length < 2) {
    showFieldError("fullName", "Please enter your full name (at least 2 characters).");
    hasErrors = true;
  }

  if (!isValidEmail(enquiryData.email)) {
    showFieldError("email", "Please enter a valid email address.");
    hasErrors = true;
  }

  if (!isValidPhone(enquiryData.phone)) {
    showFieldError("phone", "Please enter a valid Nigerian phone number (e.g., 08012345678 or +2348012345678).");
    hasErrors = true;
  }

  if (!enquiryData.category || !CATEGORY_LABELS[enquiryData.category]) {
    showFieldError("subject", "Please select a valid enquiry type.");
    hasErrors = true;
  }

  if (!enquiryData.message || enquiryData.message.length < 5) {
    showFieldError("message", "Please enter a message (at least 5 characters).");
    hasErrors = true;
  }

  if (hasErrors) {
    formStatus.textContent = "Please correct the highlighted fields.";
    formStatus.classList.add("error");
    return;
  }

  // Submit
  isSubmitting = true;
  submitButton.disabled = true;
  submitButton.textContent = "Sending...";

  try {
    const response = await fetch(ENQUIRIES_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify(enquiryData)
    });

    // Handle non-JSON or malformed responses safely
    let result;
    try {
      result = await response.json();
    } catch (parseError) {
      // Response body is not valid JSON — show error and exit
      formStatus.textContent = "Invalid response from server. Please try again later.";
      formStatus.classList.add("error");
      return;
    }

    // Check HTTP status first
    if (!response.ok) {
      // Server returned error status — display error from response
      formStatus.textContent = result.error || result.message || "Enquiry submission failed.";
      formStatus.classList.add("error");
      return;
    }

    // Check business logic success flag
    if (!result.success) {
      // Business logic error (validation, rate limit, etc.)
      formStatus.textContent = result.error || result.message || "Enquiry submission failed.";
      formStatus.classList.add("error");
      return;
    }

    // Success — show reference
    formStatus.textContent =
      result.message || `Thank you for contacting Apex Properties. Your enquiry reference is ${result.data.enquiryReference || "N/A"}.`;
    formStatus.classList.add("success");
    contactForm.reset();

  } catch (error) {
    // Network error or unexpected issue
    formStatus.textContent = "Something went wrong. Please try again later.";
    formStatus.classList.add("error");
  } finally {
    isSubmitting = false;
    submitButton.disabled = false;
    submitButton.innerHTML = 'Send Message <span>↗</span>';
  }
});

function showFieldError(field, message) {
  const input = document.getElementById(field);
  if (input) input.classList.add("error");
}

function isValidEmail(email) {
  if (!email || typeof email !== "string") return false;
  const trimmed = email.trim().toLowerCase();
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
  return emailRegex.test(trimmed) && trimmed.length <= 254;
}

function isValidPhone(phone) {
  if (!phone || typeof phone !== "string") return false;
  const cleaned = phone.replace(/[\s\-\(\)]/g, "");
  if (cleaned.startsWith("+234")) {
    return /^\+234[0-9]{10}$/.test(cleaned);
  } else if (cleaned.startsWith("234") && cleaned.length === 13) {
    return /^\+234[0-9]{10}$/.test("+" + cleaned);
  } else if (cleaned.startsWith("0") && cleaned.length === 11) {
    return /^\+234[0-9]{10}$/.test("+234" + cleaned.substring(1));
  }
  return false;
}