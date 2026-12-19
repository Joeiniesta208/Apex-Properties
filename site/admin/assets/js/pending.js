
"use strict";

/* ==========================================
   APEX PROPERTIES - PENDING ADMIN DASHBOARD
========================================== */

const API_URL = "/api/admin/listings";
const PAGE_SIZE = 10;

const STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra",
  "Bauchi", "Bayelsa", "Benue", "Borno",
  "Cross River", "Delta", "Ebonyi", "Edo",
  "Ekiti", "Enugu", "Gombe", "Imo",
  "Jigawa", "Kaduna", "Kano", "Katsina",
  "Kebbi", "Kogi", "Kwara", "Lagos",
  "Nasarawa", "Niger", "Ogun", "Ondo",
  "Osun", "Oyo", "Plateau", "Rivers",
  "Sokoto", "Taraba", "Yobe", "Zamfara",
  "Federal Capital Territory"
];

let listings = [];
let pendingListings = [];
let currentPage = 1;
let selectedProperty = null;
let busy = false;

const $ = id => document.getElementById(id);

const ui = {
  table: $("pendingTable"),
  search: $("searchInput"),
  state: $("stateFilter"),
  type: $("typeFilter"),
  purpose: $("purposeFilter"),
  loading: $("loadingState"),
  empty: $("emptyState"),
  error: $("errorState"),
  pagination: $("pagination"),
  showing: $("showingCount"),
  details: $("detailsModal"),
  detailsContent: $("detailsContent"),
  detailsActions: $("detailsActions"),
  rejectModal: $("rejectModal"),
  rejectionReason: $("rejectionReason")
};

/* ==========================================
   INITIALIZATION
========================================== */

document.addEventListener("DOMContentLoaded", () => {
  populateStates();
  initializeSidebar();
  initializeFilters();
  initializeModals();
  initializeButtons();
  loadListings();
});

function populateStates() {
  STATES.forEach(state => {
    const option = document.createElement("option");
    option.value = state;
    option.textContent = state;
    ui.state.appendChild(option);
  });
}

/* ==========================================
   SIDEBAR
========================================== */

function initializeSidebar() {
  $("menuBtn").addEventListener("click", () => {
    $("sidebar").classList.toggle("show");
  });

  document.addEventListener("click", event => {
    if (
      window.innerWidth <= 750 &&
      !$("sidebar").contains(event.target) &&
      !$("menuBtn").contains(event.target)
    ) {
      $("sidebar").classList.remove("show");
    }
  });

  let pendingCsrfToken = null;

async function fetchPendingCsrfToken() {
  try {
    const response = await fetch("/api/admin/session", {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
      },
    });
    if (response.ok) {
      const data = await response.json();
      pendingCsrfToken = data.csrfToken || null;
    }
  } catch {
    // CSRF token fetch failed
  }
}

$("logoutBtn").addEventListener("click", async () => {
  await fetchPendingCsrfToken();

  const headers = {
    "Content-Type": "application/json",
  };
  if (pendingCsrfToken) {
    headers["x-csrf-token"] = pendingCsrfToken;
  }

  try {
    const response = await fetch("/api/admin/logout", {
      method: "POST",
      headers: headers,
      credentials: "include",
    });
    if (response.ok) {
      window.location.href = "login.html";
    } else {
      window.location.href = "login.html";
    }
  } catch {
    window.location.href = "login.html";
  }
});
}

/* ==========================================
   FILTERS
========================================== */

function initializeFilters() {
  ui.search.addEventListener("input", filterListings);
  ui.state.addEventListener("change", filterListings);
  ui.type.addEventListener("change", filterListings);
  ui.purpose.addEventListener("change", filterListings);
}

function filterListings() {
  const search = ui.search.value.toLowerCase().trim();
  const state = ui.state.value.toLowerCase();
  const type = ui.type.value.toLowerCase();
  const purpose = ui.purpose.value.toLowerCase();

  pendingListings = listings.filter(property => {
    if (String(property.status).toLowerCase() !== "pending") {
      return false;
    }

    const seller = getSeller(property);

    const searchable = [
      property.title,
      property.location,
      property.city,
      property.state,
      property.sellerName,
      seller.name,
      seller.email,
      property.propertyType
    ].join(" ").toLowerCase();

    const matchesSearch = !search || searchable.includes(search);

    const matchesState =
      !state || String(property.state || "").toLowerCase() === state;

    const matchesType =
      !type || normalizeType(property.propertyType) === type;

    const matchesPurpose =
      !purpose || normalizePurpose(property.purpose) === purpose;

    return (
      matchesSearch &&
      matchesState &&
      matchesType &&
      matchesPurpose
    );
  });

  currentPage = 1;
  renderTable();
}

/* ==========================================
   LOAD ADMIN LISTINGS
========================================== */

async function loadListings() {
  if (busy) return;

  busy = true;
  ui.loading.hidden = false;
  ui.error.hidden = true;
  ui.empty.hidden = true;
  ui.table.innerHTML = "";

  try {
    const response = await fetch(API_URL, {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json"
      },
      cache: "no-store"
    });

    if (response.status === 401 || response.status === 403) {
      window.location.href = "login.html";
      return;
    }

    if (!response.ok) {
      throw new Error("Unable to retrieve admin listings.");
    }

    const data = await response.json();

    listings = Array.isArray(data)
      ? data
      : data.listings || data.properties || [];

    if (!Array.isArray(listings)) {
      throw new Error("Invalid listings response.");
    }

    updateStatistics();
    filterListings();

  } catch (error) {
    console.error("Pending listings error:", error);
    ui.loading.hidden = true;
    ui.error.hidden = false;
    $("errorMessage").textContent =
      error.message || "Please try again.";
  } finally {
    busy = false;
  }
}

/* ==========================================
   STATISTICS
========================================== */

function updateStatistics() {
  const pending = listings.filter(
    p => String(p.status).toLowerCase() === "pending"
  ).length;

  const approved = listings.filter(
    p => ["approved", "published"].includes(
      String(p.status).toLowerCase()
    )
  ).length;

  const rejected = listings.filter(
    p => String(p.status).toLowerCase() === "rejected"
  ).length;

  $("pendingTotal").textContent = pending;
  $("approvedTotal").textContent = approved;
  $("rejectedTotal").textContent = rejected;
  $("allTotal").textContent = listings.length;
  $("sidebarCount").textContent = pending;
}

/* ==========================================
   RENDER TABLE
========================================== */

function renderTable() {
  ui.loading.hidden = true;
  ui.error.hidden = true;
  ui.table.innerHTML = "";
  ui.pagination.innerHTML = "";

  if (!pendingListings.length) {
    ui.empty.hidden = false;
    ui.showing.textContent = "Showing 0 properties";
    return;
  }

  ui.empty.hidden = true;

  const totalPages = Math.ceil(
    pendingListings.length / PAGE_SIZE
  );

  const start = (currentPage - 1) * PAGE_SIZE;

  const pageData = pendingListings.slice(
    start,
    start + PAGE_SIZE
  );

  pageData.forEach(property => {
    const row = document.createElement("tr");
    const seller = getSeller(property);

    // PROPERTY
    const propertyCell = document.createElement("td");

    const propertyInfo = document.createElement("div");
    propertyInfo.className = "property-info";

    const image = document.createElement("img");
    image.src = getImage(property) || "../../../assets/images/property-placeholder.jpg";
    image.alt = property.title || "Property";
    image.onerror = () => {
      image.src = "../../../assets/images/property-placeholder.jpg";
    };

    const propertyText = document.createElement("div");

    const title = document.createElement("strong");
    title.textContent = property.title || "Untitled Property";

    const type = document.createElement("small");
    type.textContent = property.propertyType || "Property";

    propertyText.append(title, type);
    propertyInfo.append(image, propertyText);
    propertyCell.appendChild(propertyInfo);

    // SELLER
    const sellerCell = document.createElement("td");

    const sellerName = document.createElement("strong");
    sellerName.className = "seller-name";
    sellerName.textContent =
      property.sellerName || seller.name || "Unknown Seller";

    const sellerEmail = document.createElement("div");
    sellerEmail.className = "muted";
    sellerEmail.style.marginTop = "5px";
    sellerEmail.textContent = seller.email || "No email provided";

    sellerCell.append(sellerName, sellerEmail);

    // LOCATION
    const locationCell = document.createElement("td");
    locationCell.textContent = [
      property.location,
      property.city,
      property.state
    ].filter(Boolean).join(", ") || "Not provided";

    // PRICE
    const priceCell = document.createElement("td");
    priceCell.textContent = formatPrice(property.price);

    // DATE
    const dateCell = document.createElement("td");
    dateCell.textContent = formatDate(
      property.submittedAt || property.createdAt
    );

    // STATUS
    const statusCell = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = "status-badge";
    badge.textContent = "Pending";
    statusCell.appendChild(badge);

    // ACTIONS
    const actionCell = document.createElement("td");
    const actions = document.createElement("div");
    actions.className = "table-actions";

    const viewBtn = makeButton("View", "view-btn", () => {
      openDetails(property);
    });

    const approveBtn = makeButton("Approve", "table-approve", () => {
      approveProperty(property);
    });

    const rejectBtn = makeButton("Reject", "table-reject", () => {
      openRejectModal(property);
    });

    actions.append(viewBtn, approveBtn, rejectBtn);
    actionCell.appendChild(actions);

    row.append(
      propertyCell,
      sellerCell,
      locationCell,
      priceCell,
      dateCell,
      statusCell,
      actionCell
    );

    ui.table.appendChild(row);
  });

  ui.showing.textContent =
    `Showing ${start + 1}–${Math.min(
      start + PAGE_SIZE,
      pendingListings.length
    )} of ${pendingListings.length} properties`;

  renderPagination(totalPages);
}

function makeButton(text, className, callback) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = text;
  button.addEventListener("click", callback);
  return button;
}

/* ==========================================
   PROPERTY DETAILS
========================================== */

function openDetails(property) {
  selectedProperty = property;

  ui.detailsContent.innerHTML = "";

  const gallery = document.createElement("div");
  gallery.className = "detail-gallery";

  const images = Array.isArray(property.images)
    ? property.images
    : property.images
      ? [property.images]
      : [];

  if (property.coverImage) {
    images.unshift(property.coverImage);
  }

  [...new Set(images)].slice(0, 6).forEach(item => {
    const url = typeof item === "string" ? item : item?.url;
    if (!url) return;

    const image = document.createElement("img");
    image.src = url;
    image.alt = "Submitted property photograph";
    image.onerror = () => image.remove();

    gallery.appendChild(image);
  });

  if (!gallery.children.length) {
    const message = document.createElement("p");
    message.textContent = "No property photographs uploaded.";
    gallery.appendChild(message);
  }

  const information = document.createElement("div");
  information.className = "detail-information";

  const heading = document.createElement("h3");
  heading.textContent = property.title || "Untitled Property";

  const description = document.createElement("p");
  description.textContent =
    property.description || "No description supplied.";

  const fields = [
    ["Property Type", property.propertyType],
    ["Purpose", property.purpose],
    ["Price", formatPrice(property.price)],
    ["State", property.state],
    ["City", property.city],
    ["Location", property.location],
    ["Bedrooms", property.bedrooms],
    ["Bathrooms", property.bathrooms],
    ["Property Area", property.area || property.areaSize],
    ["Seller Name", property.sellerName || getSeller(property).name],
    ["Seller Email", getSeller(property).email],
    ["Seller Phone", property.sellerPhone || getSeller(property).phone],
    ["Submitted", formatDate(property.submittedAt || property.createdAt)]
  ];

  const grid = document.createElement("div");
  grid.className = "detail-grid";

  fields.forEach(([label, value]) => {
    if (value === undefined || value === null || value === "") return;

    const item = document.createElement("div");
    item.className = "detail-item";

    const small = document.createElement("small");
    small.textContent = label;

    const strong = document.createElement("strong");
    strong.textContent = String(value);

    item.append(small, strong);
    grid.appendChild(item);
  });

  information.append(heading, description, grid);
  ui.detailsContent.append(gallery, information);

  const isPending = String(property.status).toLowerCase() === "pending";
  ui.detailsActions.hidden = !isPending;

  ui.details.hidden = false;
}

function initializeModals() {
  document.querySelectorAll("[data-close]").forEach(button => {
    button.addEventListener("click", () => {
      closeModal(button.dataset.close);
    });
  });

  [ui.details, ui.rejectModal].forEach(modal => {
    modal.addEventListener("click", event => {
      if (event.target === modal) {
        modal.hidden = true;
      }
    });
  });

  $("modalApprove").addEventListener("click", () => {
    if (selectedProperty) approveProperty(selectedProperty);
  });

  $("modalReject").addEventListener("click", () => {
    if (selectedProperty) openRejectModal(selectedProperty);
  });
}

function closeModal(id) {
  $(id).hidden = true;
}

/* ==========================================
   APPROVE PROPERTY
========================================== */

async function approveProperty(property) {
  if (!property || busy) return;

  const confirmed = window.confirm(
    `Approve "${property.title}"?\n\nThe property will move to approved listings. It will not automatically become publicly published.`
  );

  if (!confirmed) return;

  busy = true;

  try {
    const id = property._id || property.id;

    const response = await fetch(
      `${API_URL}/${encodeURIComponent(id)}/approve`,
      {
        method: "PATCH",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({})
      }
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(result.message || "Approval failed.");
    }

    showToast(
      result.message || "Property approved successfully.",
      "success"
    );

    closeModal("detailsModal");
    selectedProperty = null;

    await loadListings();

  } catch (error) {
    showToast(error.message, "error");
  } finally {
    busy = false;
  }
}

/* ==========================================
   REJECT PROPERTY
========================================== */

function openRejectModal(property) {
  selectedProperty = property;
  ui.rejectionReason.value = "";
  ui.rejectModal.hidden = false;
}

$("confirmReject").addEventListener("click", async () => {
  const property = selectedProperty;
  const reason = ui.rejectionReason.value.trim();

  if (!property) return;

  if (!reason) {
    showToast("Please provide a rejection reason.", "error");
    return;
  }

  if (busy) return;

  busy = true;
  $("confirmReject").disabled = true;

  try {
    const id = property._id || property.id;

    const response = await fetch(
      `${API_URL}/${encodeURIComponent(id)}/reject`,
      {
        method: "PATCH",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({
          rejectionReason: reason
        })
      }
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(result.message || "Rejection failed.");
    }

    showToast(
      result.message || "Property rejected successfully.",
      "success"
    );

    closeModal("rejectModal");
    closeModal("detailsModal");

    selectedProperty = null;

    await loadListings();

  } catch (error) {
    showToast(error.message, "error");
  } finally {
    busy = false;
    $("confirmReject").disabled = false;
  }
});

/* ==========================================
   HELPERS
========================================== */

function getSeller(property) {
  const seller = property.seller || {};

  return {
    name: seller.name || seller.fullName || "",
    email: seller.email || property.sellerEmail || "",
    phone: seller.phone || property.sellerPhone || ""
  };
}

function getImage(property) {
  const image = Array.isArray(property.images)
    ? property.images[0]
    : property.images;

  if (typeof image === "string") return image;

  return image?.url || property.coverImage || "";
}

function normalizeType(value) {
  const type = String(value || "").toLowerCase();

  const aliases = {
    houses: "house",
    apartments: "apartment",
    duplexes: "duplex",
    lands: "land",
    "commercial property": "commercial",
    "terrace house": "terrace"
  };

  return aliases[type] || type;
}

function normalizePurpose(value) {
  const purpose = String(value || "").toLowerCase();

  if (["sale", "buy", "for sale"].includes(purpose)) return "sale";
  if (["rent", "rental", "for rent", "lease"].includes(purpose)) return "rent";

  return purpose;
}

function formatPrice(value) {
  const amount = Number(value);

  if (!Number.isFinite(amount)) return "Price on request";

  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0
  }).format(amount);
}

function formatDate(value) {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Not available";

  return date.toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
}

/* ==========================================
   PAGINATION
========================================== */

function renderPagination(totalPages) {
  ui.pagination.innerHTML = "";

  if (totalPages <= 1) return;

  for (let page = 1; page <= totalPages; page++) {
    const button = document.createElement("button");

    button.type = "button";
    button.textContent = page;

    if (page === currentPage) {
      button.classList.add("active");
    }

    button.addEventListener("click", () => {
      currentPage = page;
      renderTable();
    });

    ui.pagination.appendChild(button);
  }
}

/* ==========================================
   BUTTONS AND NOTIFICATIONS
========================================== */

function initializeButtons() {
  $("refreshBtn").addEventListener("click", loadListings);
  $("retryBtn").addEventListener("click", loadListings);
}

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;

  $("toastContainer").appendChild(toast);

  window.setTimeout(() => toast.remove(), 4000);
}
