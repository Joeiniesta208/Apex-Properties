"use strict";

/* =========================================
   APEX PROPERTIES - LIST YOUR PROPERTY
   Form submission handler connected to backend API.
   Phase 04: Real submission API integration.
   Phase 06: Cloudinary image upload integration.
   Phase 08: Public properties listing integration.
========================================= */

const form = document.getElementById("propertyForm");
const submitButton = document.getElementById("submitButton");
const formStatus = document.getElementById("formStatus");
const imageInput = document.getElementById("images");
const imagePreview = document.getElementById("imagePreview");

// CSRF token for public submission (stored in cookie, sent in header)
let submissionCsrfToken = null;

// Idempotency key for the current submission attempt.
// Retained across retries of the same payload, reset when payload changes.
let idempotencyKey = null;

// Track the last submitted payload to detect changes
let lastPayloadHash = null;

// Uploaded images metadata (verified by server)
let uploadedImages = [];

// Track file objects for upload
let pendingFiles = [];

// Maximum images per submission
const MAX_IMAGES = 8;

// Maximum file size per image (8 MB)
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;

/**
 * Generate a cryptographically random idempotency key.
 * @returns {string} Base64url-encoded key
 */
function generateIdempotencyKey() {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return btoa(String.fromCharCode(...array)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Hash a payload to detect changes.
 * @param {object} payload - Form data object
 * @returns {string} Simple hash string
 */
function hashPayload(payload) {
  return JSON.stringify(payload);
}

/**
 * Fetch a CSRF token for public submission.
 * The token is stored in a cookie by the session endpoint or generated
 * locally and set as a cookie.
 */
async function fetchSubmissionCsrfToken() {
  try {
    // Try to get CSRF token from the public session endpoint
    const response = await fetch("/api/admin/session", {
      method: "GET",
      credentials: "include",
      headers: {
        "Accept": "application/json"
      }
    });
    if (response.ok) {
      const data = await response.json();
      submissionCsrfToken = data.csrfToken || null;
    }
  } catch {
    // If the endpoint is not available, generate a local CSRF token
    // and set it as a cookie for the backend to validate
    submissionCsrfToken = generateIdempotencyKey();
    document.cookie = `apex_submission_csrf=${submissionCsrfToken}; Path=/; SameSite=Strict; ${location.protocol === "https:" ? "Secure" : ""}`;
  }
}

/**
 * Display a field-specific or general error message.
 *
 * @param {string} message - Message to display
 * @param {string} type - "error" or "success"
 * @param {object} [errors] - Field-specific error map
 */
function showStatus(message, type = "error", errors = null) {
  formStatus.textContent = message;
  formStatus.className = `form-status ${type}`;

  // Clear previous field error highlights
  document.querySelectorAll(".form-group").forEach((group) => {
    group.classList.remove("has-error");
  });

  // Highlight fields with errors
  if (errors && type === "error") {
    Object.keys(errors).forEach((fieldName) => {
      const input = document.querySelector(`[name="${fieldName}"]`);
      if (input) {
        const group = input.closest(".form-group");
        if (group) {
          group.classList.add("has-error");
        }
      }
    });
  }
}

/**
 * Collect form data into a plain object (excluding file inputs).
 * @returns {object} Form data
 */
function collectFormData() {
  const formData = new FormData(form);

  return {
    title: formData.get("title"),
    purpose: formData.get("purpose"),
    propertyType: formData.get("propertyType"),
    description: formData.get("description"),
    state: formData.get("state"),
    lga: formData.get("lga"),
    address: formData.get("address"),
    price: formData.get("price"),
    bedrooms: formData.get("bedrooms"),
    bathrooms: formData.get("bathrooms"),
    toilets: formData.get("toilets"),
    area: formData.get("area"),
    condition: formData.get("condition"),
    amenities: formData.getAll("amenities"),
    images: uploadedImages, // Verified image metadata from Cloudinary uploads
    sellerName: formData.get("sellerName"),
    sellerPhone: formData.get("sellerPhone"),
    sellerEmail: formData.get("sellerEmail"),
    relationship: formData.get("relationship"),
    agreement: formData.get("agreement")
  };
}

/**
 * Generate a cryptographically random idempotency key.
 * @returns {string} Base64url-encoded key
 */
function generateIdempotencyKeyForUpload() {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return btoa(String.fromCharCode(...array)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Request a signed upload signature from the server.
 * @param {string} publicId - Cloudinary public ID
 * @param {string} fileName - Original file name
 * @param {number} fileSize - File size in bytes
 * @param {string} fileType - File MIME type
 * @returns {Promise<object>} Signed upload parameters
 */
async function getUploadSignature(publicId, fileName, fileSize, fileType) {
  const response = await fetch("/api/uploads/sign", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    credentials: "include",
    body: JSON.stringify({ publicId, fileName, fileSize, fileType })
  });

  const result = await response.json();
  if (!response.ok || !result.success) {
    throw new Error(result.error || "Failed to get upload signature.");
  }
  return result.data;
}

/**
 * Upload a single image file directly to Cloudinary.
 * @param {File} file - Image file
 * @param {object} uploadParams - Signed upload parameters from server
 * @returns {Promise<object>} Upload result with publicId, secureUrl, etc.
 */
async function uploadImageToCloudinary(file, uploadParams) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("public_id", uploadParams.publicId);
  formData.append("timestamp", uploadParams.timestamp);
  formData.append("api_key", uploadParams.apiKey);
  formData.append("signature", uploadParams.signature);
  formData.append("folder", uploadParams.folder);
  formData.append("resource_type", uploadParams.resourceType);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${uploadParams.cloudName}/image/upload`, {
    method: "POST",
    body: formData
  });

  const result = await response.json();
  if (!response.ok || result.error) {
    throw new Error(result.error?.message || "Cloudinary upload failed.");
  }

  return {
    publicId: result.public_id,
    secureUrl: result.secure_url,
    format: result.format,
    width: result.width,
    height: uploadResult.height,
    bytes: result.bytes,
    resourceType: result.resource_type,
    uploadedAt: new Date(result.created_at).toISOString()
  };
}

/**
 * Add a file to the pending uploads list and update the preview UI.
 * @param {File} file - Image file
 */
function addFile(file) {
  if (pendingFiles.length >= MAX_IMAGES) {
    showStatus(`Maximum ${MAX_IMAGES} images allowed.`, "error");
    return;
  }

  // Validate file type
  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (!allowedTypes.includes(file.type)) {
    showStatus(`File type "${file.type}" is not allowed. Use JPG, PNG, or WEBP.`, "error");
    return;
  }

  // Validate file size
  if (file.size > MAX_IMAGE_SIZE) {
    showStatus(`File "${file.name}" exceeds 8 MB limit.`, "error");
    return;
  }

  pendingFiles.push(file);
  updateImagePreview();
  updateSubmitButton();
}

/**
 * Remove a file from the pending uploads list.
 * @param {number} index - File index
 */
function removeFile(index) {
  pendingFiles.splice(index, 1);
  // Also remove from uploaded images if it was already uploaded
  uploadedImages.splice(index, 1);
  updateImagePreview();
  updateSubmitButton();
}

/**
 * Update the image preview UI.
 */
function updateImagePreview() {
  imagePreview.innerHTML = "";

  pendingFiles.forEach((file, index) => {
    const previewItem = document.createElement("div");
    previewItem.className = "preview-item";

    const img = document.createElement("img");
    img.src = URL.createObjectURL(file);
    img.alt = `Preview ${index + 1}`;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.textContent = "×";
    removeBtn.className = "remove-btn";
    removeBtn.onclick = () => removeFile(index);

    previewItem.appendChild(img);
    previewItem.appendChild(removeBtn);
    imagePreview.appendChild(previewItem);
  });

  // Show uploaded images as thumbnails too
  uploadedImages.forEach((img, idx) => {
    const previewItem = document.createElement("div");
    previewItem.className = "preview-item uploaded";

    const imgEl = document.createElement("img");
    imgEl.src = img.secureUrl;
    imgEl.alt = `Uploaded ${idx + 1}`;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.textContent = "×";
    removeBtn.className = "remove-btn";
    removeBtn.onclick = () => removeUploadedImage(idx);

    previewItem.appendChild(imgEl);
    previewItem.appendChild(removeBtn);
    imagePreview.appendChild(previewItem);
  });
}

/**
 * Remove an uploaded image from the list.
 * @param {number} index - Image index
 */
function removeUploadedImage(index) {
  uploadedImages.splice(index, 1);
  updateImagePreview();
  updateSubmitButton();
}

/**
 * Update the submit button state based on form validity.
 */
function updateSubmitButton() {
  const hasFiles = pendingFiles.length > 0 || uploadedImages.length > 0;
  // Don't require images - they're optional based on the form
  submitButton.disabled = false;
}

/**
 * Upload all pending files to Cloudinary.
 * @returns {Promise<Array>} Array of verified image metadata
 */
async function uploadAllPendingFiles() {
  const uploaded = [];

  for (const file of pendingFiles) {
    try {
      // Generate a unique public ID
      const publicId = `apex-properties/${Date.now()}-${crypto.getRandomValues(new Uint8Array(8)).toString("hex")}`;

      // Get signed upload signature from server
      const uploadParams = await getUploadSignature(publicId, file.name, file.size, file.type);

      // Upload directly to Cloudinary
      const uploadResult = await uploadImageToCloudinary(file, uploadParams);

      // Track upload record on server (mark as attached later when property is submitted)
      // Note: In a production system, we'd track this here for orphan cleanup

      uploaded.push(uploadResult);
    } catch (error) {
      throw new Error(`Failed to upload "${file.name}": ${error.message}`);
    }
  }

  return uploaded;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  formStatus.textContent = "";
  formStatus.className = "form-status";

  const submission = collectFormData();

  // Generate a new idempotency key if the payload changed
  const payloadHash = hashPayload(submission);
  if (idempotencyKey === null || lastPayloadHash !== payloadHash) {
    idempotencyKey = generateIdempotencyKeyForUpload();
    lastPayloadHash = payloadHash;
  }

  // Basic client-side validation for usability
  // (Backend validation is authoritative)
  if (
    !submission.title || !submission.purpose || !submission.propertyType ||
    !submission.description || !submission.state || !submission.lga ||
    !submission.address || !submission.price || !submission.sellerName ||
    !submission.sellerPhone || !submission.sellerEmail || !submission.relationship
  ) {
    showStatus("Please complete all required fields.", "error");
    return;
  }

  if (!submission.agreement) {
    showStatus("Please confirm the authorisation agreement.", "error");
    return;
  }

  // Ensure we have a CSRF token
  await fetchSubmissionCsrfToken();

  // Upload images first
  try {
    if (pendingFiles.length > 0) {
      showStatus("Uploading images...", "info");
      const uploaded = await uploadAllPendingFiles();
      uploadedImages.push(...uploaded);
      // Update submission with uploaded images
      submission.images = uploadedImages;
      updateImagePreview();
    }
  } catch (error) {
    showStatus(error.message, "error");
    submitButton.disabled = false;
    submitButton.textContent = "Submit Property for Review";
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Submitting...";

  try {
    // Endpoint: POST /api/submissions/create
    const headers = {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey
    };

    if (submissionCsrfToken) {
      headers["x-submission-csrf"] = submissionCsrfToken;
    }

    const response = await fetch("/api/submissions/create", {
      method: "POST",
      headers: headers,
      credentials: "include",
      body: JSON.stringify(submission)
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok || !result.success) {
      // Handle field-specific validation errors (422)
      if (response.status === 422 && result.errors) {
        showStatus("Please correct the highlighted fields.", "error", result.errors);
      } else if (response.status === 429) {
        showStatus(result.message || "Too many submission attempts. Please try again later.", "error");
      } else if (response.status === 409) {
        showStatus(result.message || "This submission conflicts with an existing record.", "error");
      } else {
        throw new Error(result.message || "Property submission failed.");
      }
      return;
    }

    // Success - display submission reference
    const ref = result.data && result.data.submissionReference
      ? result.data.submissionReference
      : "";

    showStatus(
      result.message || `Property submitted for review. Reference: ${ref}`,
      "success"
    );

    // Keep the idempotency key so a page refresh replay returns the same result
    // but clear the payload hash so a genuinely new submission gets a new key
    lastPayloadHash = null;

  } catch (error) {
    showStatus(
      error.message || "Something went wrong. Please try again.",
      "error"
    );

  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Submit Property for Review";
  }
});

// Initialize CSRF token on page load
fetchSubmissionCsrfToken();

// Initialize image input change handler
imageInput.addEventListener("change", (event) => {
  const files = Array.from(imageInput.files || []);
  files.forEach(addFile);
  imageInput.value = ""; // Reset input to allow re-selecting same file
});

// =========================================
// PUBLIC PROPERTIES LISTING
// Phase 08: Connect to /api/public/properties
// =========================================

// Public properties state
let publicProperties = [];
let publicCurrentPage = 1;
let publicLimit = 10;
let publicTotalPages = 1;
let publicFilters = {
  state: "",
  purpose: "",
  propertyType: "",
  minPrice: "",
  maxPrice: "",
  minBedrooms: ""
};

// Public properties UI elements
const publicElements = {
  grid: document.getElementById("publicPropertiesGrid"),
  pagination: document.getElementById("publicPagination"),
  pageInfo: document.getElementById("publicPageInfo"),
  prevBtn: document.getElementById("public-prevBtn"),
  nextBtn: document.getElementById("public-nextBtn"),
  stateFilter: document.getElementById("public-stateFilter"),
  purposeFilter: document.getElementById("public-purposeFilter"),
  typeFilter: document.getElementById("public-propertyTypeFilter"),
  minPrice: document.getElementById("public-minPrice"),
  maxPrice: document.getElementById("public-maxPrice"),
  searchBtn: document.getElementById("public-searchBtn"),
  loading: document.getElementById("publicLoading"),
  error: document.getElementById("publicError")
};

/**
 * Fetch public properties from the backend API.
 * @param {number} page - Page number (1-based)
 * @param {number} limit - Items per page
 * @param {object} filters - Filter criteria
 */
async function fetchPublicProperties(page = 1, limit = 10, filters = {}) {
  try {
    publicElements.loading.style.display = "block";
    publicElements.error.style.display = "none";
    publicElements.grid.innerHTML = "";

    const queryParams = new URLSearchParams();
    queryParams.append("page", page);
    queryParams.append("limit", limit);
    if (filters.state) queryParams.append("state", filters.state);
    if (filters.purpose) queryParams.append("purpose", filters.purpose);
    if (filters.propertyType) queryParams.append("propertyType", filters.propertyType);
    if (filters.minPrice !== "") queryParams.append("minPrice", filters.minPrice);
    if (filters.maxPrice !== "") queryParams.append("maxPrice", filters.maxPrice);
    if (filters.minBedrooms !== "") queryParams.append("minBedrooms", filters.minBedrooms);

    const response = await fetch(`/api/public/properties?${queryParams}`, {
      method: "GET",
      headers: {
        "Accept": "application/json"
      },
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error("Failed to load properties.");
    }

    const result = await response.json();
    publicProperties = result.data.properties || [];
    publicTotalPages = result.data.pagination.totalPages;
    publicCurrentPage = result.data.pagination.page;

    renderPublicProperties();
  } catch (error) {
    console.error("Public properties loading error:", error);
    publicElements.loading.style.display = "none";
    publicElements.error.style.display = "block";
    publicElements.error.textContent = "Unable to load properties. Please try again later.";
  }
}

/**
 * Render public properties to the grid.
 */
function renderPublicProperties() {
  publicElements.grid.innerHTML = "";

  if (publicProperties.length === 0) {
    publicElements.grid.innerHTML = `
      <div class="no-results">
        <p>No properties found matching your criteria.</p>
      </div>
    `;
    updatePaginationUI();
    return;
  }

  publicProperties.forEach(property => {
    const card = document.createElement("div");
    card.className = "public-property-card";

    const firstImage = property.images && property.images[0]
      ? property.images[0].secureUrl
      : null;

    card.innerHTML = `
      <div class="property-card-image">
        ${firstImage
          ? `<img src="${firstImage}" alt="${escapeHTML(property.title)}">`
          : `<div class="placeholder-img">No Image</div>`}
      </div>
      <div class="property-card-info">
        <div class="property-card-header">
          <h3>${escapeHTML(property.title)}</div>
          <span class="property-badge">${escapeHTML(property.propertyType)}</span>
        </div>
        <div class="property-card-details">
          <p><strong>Price:</strong> ₦${Number(property.askingPrice).toLocaleString("en-NG")}</p>
          <p><strong>Location:</strong> ${escapeHTML(property.fullAddress)}</p>
          <p><strong>State:</strong> ${escapeHTML(property.state)}</p>
          <p><strong>Purpose:</strong> ${escapeHTML(property.purpose)}</p>
          <p><strong>Bedrooms:</strong> ${property.bedrooms || "N/A"}</p>
          <p><strong>Bathrooms:</strong> ${property.bathrooms || "N/A"}</p>
        </div>
        <div class="property-card-footer">
          <span class="property-ref">Ref: ${escapeHTML(property.submissionReference)}</span>
          <span class="property-date">Submitted: ${new Date(property.submittedAt).toLocaleDateString()}</span>
        </div>
      </div>
    `;

    publicElements.grid.appendChild(card);
  });

  updatePaginationUI();
}

/**
 * Update pagination UI.
 */
function updatePaginationUI() {
  publicElements.pageInfo.textContent = `Page ${publicCurrentPage} of ${publicTotalPages}`;
  publicElements.prevBtn.disabled = publicCurrentPage <= 1;
  publicElements.nextBtn.disabled = publicCurrentPage >= publicTotalPages;
}

/**
 * Fetch and render public properties.
 */
async function loadPublicProperties() {
  await fetchPublicProperties(publicCurrentPage, publicLimit, publicFilters);
}

/**
 * Initialize public properties event listeners.
 */
function initPublicProperties() {
  // Filter event listeners
  publicElements.stateFilter.addEventListener("change", () => {
    publicFilters.state = publicElements.stateFilter.value;
    publicCurrentPage = 1;
    loadPublicProperties();
  });
  publicElements.purposeFilter.addEventListener("change", () => {
    publicFilters.purpose = publicElements.purposeFilter.value;
    publicCurrentPage = 1;
    loadPublicProperties();
  });
  publicElements.typeFilter.addEventListener("change", () => {
    publicFilters.propertyType = publicElements.typeFilter.value;
    publicCurrentPage = 1;
    loadPublicProperties();
  });
  publicElements.minPrice.addEventListener("change", () => {
    publicFilters.minPrice = publicElements.minPrice.value;
    publicCurrentPage = 1;
    loadPublicProperties();
  });
  publicElements.maxPrice.addEventListener("change", () => {
    publicFilters.maxPrice = publicElements.maxPrice.value;
    publicCurrentPage = 1;
    loadPublicProperties();
  });

  // Pagination event listeners
  publicElements.prevBtn.addEventListener("click", () => {
    if (publicCurrentPage > 1) {
      publicCurrentPage--;
      loadPublicProperties();
    }
  });
  publicElements.nextBtn.addEventListener("click", () => {
    if (publicCurrentPage < publicTotalPages) {
      publicCurrentPage++;
      loadPublicProperties();
    }
  });

  // Search button
  publicElements.searchBtn.addEventListener("click", () => {
    publicCurrentPage = 1;
    loadPublicProperties();
  });

  // Initial load
  loadPublicProperties();
}

/**
 * Escape HTML to prevent XSS.
 * @param {string} value - Value to escape
 * @returns {string} Escaped string
 */
function escapeHTML(value) {
  if (!value) return "";
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

// Initialize public properties on page load
initPublicProperties();