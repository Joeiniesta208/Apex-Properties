"use strict";

/* =========================================
   APEX PROPERTIES - PROPERTY DETAILS
   Public property detail page with inspection request form.
   Phase 09: Property inspection booking system.
========================================= */

// API endpoint
const API_URL = "/api/public/properties";
const INSPECTIONS_URL = "/api/public/inspections";

// Get property ID from URL query parameter
const urlParams = new URLSearchParams(window.location.search);
const propertyId = urlParams.get("id");

// UI elements
const detailMainImg = document.getElementById("detailMainImg");
const thumbnailList = document.getElementById("thumbnailList");
const detailBadge = document.getElementById("detailBadge");
const detailTitle = document.getElementById("detailTitle");
const detailLocationText = document.getElementById("detailLocationText");
const detailPriceValue = document.getElementById("detailPriceValue");
const detailBedrooms = document.getElementById("detailBedrooms");
const detailBathrooms = document.getElementById("detailBathrooms");
const detailArea = document.getElementById("detailArea");
const detailType = document.getElementById("detailType");
const detailDescription = document.getElementById("detailDescription");
const detailAmenities = document.getElementById("detailAmenities");

// Inspection form elements
const inspectionForm = document.getElementById("inspectionForm");
const inspectionPropertyId = document.getElementById("inspectionPropertyId");
const inspectionSubmitBtn = document.getElementById("inspectionSubmitBtn");
const inspectionFormStatus = document.getElementById("inspectionFormStatus");
const inspectionSuccess = document.getElementById("inspectionSuccess");
const successReference = document.getElementById("successReference");

// Form field error elements
const fieldErrors = {
  name: document.getElementById("inspectionNameError"),
  email: document.getElementById("inspectionEmailError"),
  phone: document.getElementById("inspectionPhoneError"),
  date: document.getElementById("inspectionDateError"),
  time: document.getElementById("inspectionTimeError"),
  altDate: document.getElementById("inspectionAltDateError"),
  message: document.getElementById("inspectionMessageError")
};

// Form input elements
const formInputs = {
  name: document.getElementById("inspectionName"),
  email: document.getElementById("inspectionEmail"),
  phone: document.getElementById("inspectionPhone"),
  date: document.getElementById("inspectionDate"),
  time: document.getElementById("inspectionTime"),
  altDate: document.getElementById("inspectionAltDate"),
  message: document.getElementById("inspectionMessage")
};

// Set minimum date to today (local date for date input)
const today = new Date();
const todayLocal = today.toISOString().split("T")[0];
formInputs.date.min = todayLocal;
formInputs.altDate.min = todayLocal;

// State
let currentProperty = null;
let isSubmitting = false;

/* =========================================
   INITIALIZE
========================================= */

document.addEventListener("DOMContentLoaded", () => {
  if (!propertyId) {
    showStatus("No property specified.", "error");
    return;
  }

  loadProperty();
  initInspectionForm();
});

/* =========================================
   LOAD PROPERTY
========================================= */

async function loadProperty() {
  try {
    const response = await fetch(`${API_URL}/${propertyId}`, {
      method: "GET",
      headers: {
        "Accept": "application/json"
      },
      cache: "no-store"
    });

    if (!response.ok) {
      if (response.status === 404) {
        showStatus("Property not found or not available for public viewing.", "error");
      } else {
        throw new Error("Unable to load property details.");
      }
      return;
    }

    const result = await response.json();
    currentProperty = result.data.property;

    if (!currentProperty) {
      showStatus("Property not found.", "error");
      return;
    }

    // Defence-in-depth: only display approved + published properties
    if (currentProperty.approvalStatus !== "approved" || currentProperty.isPublished !== true) {
      showStatus("This property is not available for public viewing.", "error");
      return;
    }

    renderProperty(currentProperty);
    inspectionPropertyId.value = currentProperty.submissionReference || currentProperty._id || "";

  } catch (error) {
    console.error("Property details loading error:", error);
    showStatus("Unable to load property details. Please try again later.", "error");
  }
}

function renderProperty(property) {
  // Images
  const images = Array.isArray(property.images) && property.images.length > 0
    ? property.images
    : [];

  if (images.length > 0) {
    detailMainImg.src = images[0].secureUrl;
    detailMainImg.alt = property.title || "Property";

    thumbnailList.innerHTML = images.map((img, index) => `
      <img src="${img.secureUrl}" alt="Thumbnail ${index + 1}" class="thumbnail ${index === 0 ? "active" : ""}" onclick="selectThumbnail(${index})">
    `).join("");
  } else {
    detailMainImg.src = "assets/property-placeholder.jpg";
    detailMainImg.alt = "Property";
    thumbnailList.innerHTML = "";
  }

  // Badge
  detailBadge.textContent = normalizePurpose(property.purpose) === "rent" ? "For Rent" : "For Sale";

  // Title
  detailTitle.textContent = property.title || "Premium Property";

  // Location
  const locationParts = [
    property.neighbourhood,
    property.city,
    property.state
  ].filter(Boolean);
  detailLocationText.textContent = locationParts.length > 0 ? locationParts.join(", ") : "Nigeria";

  // Price
  const price = Number(property.askingPrice) || 0;
  detailPriceValue.textContent = price > 0
    ? new Intl.NumberFormat("en-NG", {
        style: "currency",
        currency: "NGN",
        maximumFractionDigits: 0
      }).format(price)
    : "Price on request";

  // Features
  detailBedrooms.textContent = property.bedrooms !== undefined && property.bedrooms !== null ? property.bedrooms : "--";
  detailBathrooms.textContent = property.bathrooms !== undefined && property.bathrooms !== null ? property.bathrooms : "--";
  detailArea.textContent = property.areaSize ? `${property.areaSize} ${property.areaUnit || "sqm"}` : "--";
  detailType.textContent = property.propertyType || "Property";

  // Description
  detailDescription.textContent = property.description || "No description available.";

  // Amenities
  const amenities = Array.isArray(property.amenities) ? property.amenities : [];
  if (amenities.length > 0) {
    detailAmenities.innerHTML = amenities.map(a => `<span class="amenity-tag">${escapeHTML(a)}</span>`).join("");
  } else {
    detailAmenities.innerHTML = "<p style='color: var(--muted);'>No amenities listed.</p>";
  }
}

/* =========================================
   THUMBNAIL SELECTION
========================================= */

window.selectThumbnail = function(index) {
  const images = Array.isArray(currentProperty.images) ? currentProperty.images : [];
  if (images[index]) {
    detailMainImg.src = images[index].secureUrl;
    detailMainImg.alt = currentProperty.title || "Property";

    // Update active thumbnail
    const thumbnails = thumbnailList.querySelectorAll(".thumbnail");
    thumbnails.forEach((t, i) => {
      t.classList.toggle("active", i === index);
    });
  }
};

/* =========================================
   INSPECTION FORM
========================================= */

function initInspectionForm() {
  // Set default time to 9:00 AM
  if (!formInputs.time.value) {
    formInputs.time.value = "09:00";
  }

  // Form submission
  inspectionForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    // Clear previous errors
    clearErrors();
    inspectionFormStatus.textContent = "";
    inspectionFormStatus.className = "form-status";

    // Collect form data
    const formData = {
      propertyId: inspectionPropertyId.value,
      visitorName: formInputs.name.value.trim(),
      visitorEmail: formInputs.email.value.trim(),
      visitorPhone: formInputs.phone.value.trim(),
      preferredDate: formInputs.date.value,
      preferredTime: formInputs.time.value,
      alternativeDate: formInputs.altDate.value || "",
      message: formInputs.message.value.trim()
    };

    // Client-side validation
    let hasErrors = false;

    if (!formData.visitorName || formData.visitorName.length < 2) {
      showFieldError("name", "Please enter your full name (at least 2 characters).");
      hasErrors = true;
    }

    if (!isValidEmail(formData.visitorEmail)) {
      showFieldError("email", "Please enter a valid email address.");
      hasErrors = true;
    }

    if (!isValidPhone(formData.visitorPhone)) {
      showFieldError("phone", "Please enter a valid Nigerian phone number (e.g., 08012345678).");
      hasErrors = true;
    }

    if (!formData.preferredDate) {
      showFieldError("date", "Please select a preferred date.");
      hasErrors = true;
    }

    if (!formData.preferredTime) {
      showFieldError("time", "Please select a preferred time.");
      hasErrors = true;
    }

    if (formData.alternativeDate && !isValidDateString(formData.alternativeDate)) {
      showFieldError("altDate", "Please enter a valid alternative date.");
      hasErrors = true;
    }

    if (hasErrors) {
      inspectionFormStatus.textContent = "Please correct the highlighted fields.";
      inspectionFormStatus.className = "form-status error";
      return;
    }

    // Submit
    isSubmitting = true;
    inspectionSubmitBtn.disabled = true;
    inspectionSubmitBtn.textContent = "Submitting...";

    try {
      const response = await fetch(INSPECTIONS_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify(formData)
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || result.message || "Inspection request failed.");
      }

      // Success
      inspectionForm.style.display = "none";
      inspectionSuccess.style.display = "block";
      successReference.textContent = result.data.inspectionReference || "N/A";

    } catch (error) {
      inspectionFormStatus.textContent = error.message || "Unable to submit inspection request. Please try again.";
      inspectionFormStatus.className = "form-status error";
    } finally {
      isSubmitting = false;
      inspectionSubmitBtn.disabled = false;
      inspectionSubmitBtn.textContent = "Request Inspection";
    }
  });

  // Reset button
  document.getElementById("inspectionResetBtn").addEventListener("click", () => {
    inspectionForm.reset();
    formInputs.time.value = "09:00";
    clearErrors();
    inspectionFormStatus.textContent = "";
  });
}

function showFieldError(field, message) {
  const input = formInputs[field];
  const errorEl = fieldErrors[field];
  if (input) input.classList.add("error");
  if (errorEl) {
    errorEl.textContent = message;
    errorEl.style.display = "block";
  }
}

function clearErrors() {
  Object.values(formInputs).forEach(input => {
    if (input) input.classList.remove("error");
  });
  Object.values(fieldErrors).forEach(errorEl => {
    if (errorEl) errorEl.textContent = "";
  });
}

function showStatus(message, type = "error") {
  // Try to find or create a status element
  let statusEl = document.getElementById("pageStatus");
  if (!statusEl) {
    statusEl = document.createElement("div");
    statusEl.id = "pageStatus";
    statusEl.style.padding = "1rem";
    statusEl.style.textAlign = "center";
    const container = document.querySelector(".container");
    if (container) container.insertBefore(statusEl, container.firstChild);
  }
  statusEl.textContent = message;
  statusEl.className = type === "error" ? "form-status error" : "form-status success";
}

/* =========================================
   VALIDATION HELPERS
========================================= */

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

function isValidDateString(dateStr) {
  if (!dateStr) return false;
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const date = new Date(dateStr + "T00:00:00");
  return !isNaN(date.getTime());
}

function normalizePurpose(value) {
  const purpose = String(value || "").toLowerCase();
  if (["sale", "buy", "for sale"].includes(purpose)) return "sale";
  if (["rent", "rental", "for rent", "lease"].includes(purpose)) return "rent";
  return purpose;
}

function escapeHTML(value) {
  if (!value) return "";
  return String(value).replace(/[&<>\"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

// Initialize year
document.getElementById("currentYear").textContent = new Date().getFullYear();
