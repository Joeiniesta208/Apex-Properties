
"use strict";

/* =========================================
   APEX PROPERTIES - PROPERTY LISTINGS
========================================= */

// Change this endpoint only if your API uses a different route.
const API_URL = "/api/public/properties";

const NIGERIAN_STATES = [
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

const PAGE_SIZE = 9;

let currentPage = 1;
let isLoading = false;
let pageSize = PAGE_SIZE;
let totalPages = 1;

const elements = {
  state: document.getElementById("stateFilter"),
  location: document.getElementById("locationFilter"),
  purpose: document.getElementById("purposeFilter"),
  type: document.getElementById("typeFilter"),
  bedrooms: document.getElementById("bedroomFilter"),
  minPrice: document.getElementById("minPrice"),
  maxPrice: document.getElementById("maxPrice"),
  sort: document.getElementById("sortFilter"),
  search: document.getElementById("searchBtn"),
  reset: document.getElementById("resetBtn"),
  grid: document.getElementById("propertyGrid"),
  count: document.getElementById("resultCount"),
  loading: document.getElementById("loading"),
  empty: document.getElementById("emptyState"),
  error: document.getElementById("errorState"),
  pagination: document.getElementById("pagination"),
  retry: document.getElementById("retryBtn"),
  emptyReset: document.getElementById("emptyReset")
};

/* =========================================
   INITIALIZE
========================================= */

document.addEventListener("DOMContentLoaded", () => {
  populateStates();
  initializeNavigation();
  initializeYear();
  initializeURLFilters();
  initializeEvents();
  loadProperties();
});

/* =========================================
   STATE DROPDOWN
========================================= */

function populateStates() {
  NIGERIAN_STATES.forEach(state => {
    const option = document.createElement("option");
    option.value = state;
    option.textContent = state;
    elements.state.appendChild(option);
  });
}

/* =========================================
   MOBILE NAVIGATION
========================================= */

function initializeNavigation() {
  const menuToggle = document.getElementById("menuToggle");
  const navLinks = document.getElementById("navLinks");

  menuToggle.addEventListener("click", () => {
    const isOpen = navLinks.classList.toggle("show");

    menuToggle.setAttribute("aria-expanded", String(isOpen));
    menuToggle.innerHTML = isOpen
      ? '<i class="fas fa-times"></i>'
      : '<i class="fas fa-bars"></i>';
  });

  navLinks.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", () => {
      navLinks.classList.remove("show");
      menuToggle.setAttribute("aria-expanded", "false");
      menuToggle.innerHTML = '<i class="fas fa-bars"></i>';
    });
  });
}

function initializeYear() {
  document.getElementById("currentYear").textContent =
    new Date().getFullYear();
}

/* =========================================
   URL FILTERS
========================================= */

function initializeURLFilters() {
  const params = new URLSearchParams(window.location.search);
  let state = params.get("state") || "";

  // Allow links using state=Abuja to select FCT.
  if (state.toLowerCase() === "abuja") {
    state = "Federal Capital Territory";
  }

  if (NIGERIAN_STATES.includes(state)) {
    elements.state.value = state;
  }

  if (params.get("location")) {
    elements.location.value = params.get("location");
  }

  if (params.get("purpose")) {
    elements.purpose.value = params.get("purpose");
  }
}

/* =========================================
   EVENT LISTENERS
========================================= */

function initializeEvents() {
  elements.search.addEventListener("click", () => {
    applyFilters();
  });

  elements.reset.addEventListener("click", resetFilters);
  elements.emptyReset.addEventListener("click", resetFilters);
  elements.retry.addEventListener("click", loadProperties);

  elements.sort.addEventListener("change", applyFilters);

  // Allow customers to press Enter to search.
  elements.location.addEventListener("keydown", event => {
    if (event.key === "Enter") applyFilters();
  });

  [
    elements.state,
    elements.purpose,
    elements.type,
    elements.bedrooms,
    elements.minPrice,
    elements.maxPrice
  ].forEach(field => {
    field.addEventListener("change", applyFilters);
  });
}

/* =========================================
   LOAD PUBLISHED PROPERTIES
========================================= */

async function loadProperties() {
  if (isLoading) return;

  isLoading = true;
  showLoading();

  try {
    const params = new URLSearchParams();
    params.append("page", currentPage);
    params.append("limit", pageSize);

    const state = elements.state.value;
    if (state) params.append("state", state);

    const location = elements.location.value.trim();
    if (location) params.append("city", location);

    const purpose = elements.purpose.value;
    if (purpose) params.append("purpose", purpose);

    const type = elements.type.value;
    if (type) params.append("propertyType", type);

    const bedrooms = elements.bedrooms.value;
    if (bedrooms) params.append("minBedrooms", bedrooms);

    const minPrice = elements.minPrice.value;
    if (minPrice !== "") params.append("minPrice", minPrice);

    const maxPrice = elements.maxPrice.value;
    if (maxPrice !== "") params.append("maxPrice", maxPrice);

    const sort = elements.sort.value;
    if (sort === "price-low") params.append("sort", "price_asc");
    else if (sort === "price-high") params.append("sort", "price_desc");

    const response = await fetch(`${API_URL}?${params}`, {
      method: "GET",
      headers: {
        "Accept": "application/json"
      },
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error("Unable to retrieve properties.");
    }

    const result = await response.json();

    const data = result.data || result;
    const properties = Array.isArray(data.properties) ? data.properties : [];

    // Defence-in-depth: only show approved + published records.
    const published = properties.filter(property =>
      property.approvalStatus === "approved" &&
      property.isPublished === true
    );

    const pagination = data.pagination || {};
    totalPages = pagination.totalPages || 1;
    currentPage = pagination.page || 1;

    renderProperties(published, pagination.total || 0);

  } catch (error) {
    console.error("Apex Properties loading error:", error);

    elements.loading.hidden = true;
    elements.grid.innerHTML = "";
    elements.empty.hidden = true;
    elements.pagination.innerHTML = "";
    elements.error.hidden = false;

  } finally {
    isLoading = false;
  }
}

/* =========================================
   APPLY FILTERS
========================================= */

function applyFilters() {
  currentPage = 1;
  loadProperties();
}

/* =========================================
   NORMALIZE PROPERTY VALUES
========================================= */

function normalizePurpose(value) {
  const purpose = String(value || "").toLowerCase();

  if (["sale", "buy", "for sale"].includes(purpose)) {
    return "sale";
  }

  if (["rent", "rental", "for rent", "lease"].includes(purpose)) {
    return "rent";
  }

  return purpose;
}

/* =========================================
   RENDER PROPERTY CARDS
========================================= */

function renderProperties(properties, total) {
  elements.loading.hidden = true;
  elements.error.hidden = true;

  elements.grid.innerHTML = "";
  elements.pagination.innerHTML = "";

  elements.count.textContent =
    `${total} ${total === 1 ? "property" : "properties"} found`;

  if (!total) {
    elements.empty.hidden = false;
    return;
  }

  elements.empty.hidden = true;

  properties.forEach(property => {
    elements.grid.appendChild(createPropertyCard(property));
  });

  renderPagination(totalPages);
}

/* =========================================
   CREATE PROPERTY CARD
========================================= */

function createPropertyCard(property) {
  const card = document.createElement("article");
  card.className = "property-card";

  const imageUrl = property.images && property.images[0]
    ? property.images[0].secureUrl
    : "";

  const imageElement = document.createElement("img");

  imageElement.src = imageUrl || "assets/property-placeholder.jpg";
  imageElement.alt = property.title || "Apex property";
  imageElement.loading = "lazy";
  imageElement.onerror = () => {
    imageElement.src = "assets/property-placeholder.jpg";
  };

  const imageContainer = document.createElement("div");
  imageContainer.className = "property-image";
  imageContainer.appendChild(imageElement);

  const badge = document.createElement("span");
  badge.className = "property-badge";
  badge.textContent =
    normalizePurpose(property.purpose) === "rent"
      ? "For Rent"
      : "For Sale";

  imageContainer.appendChild(badge);

  const content = document.createElement("div");
  content.className = "property-content";

  const type = document.createElement("div");
  type.className = "property-type";
  type.textContent = String(property.propertyType || "Property");

  const title = document.createElement("h3");
  title.textContent = property.title || "Premium Property";

  const location = document.createElement("p");
  location.className = "property-location";

  const locationText = [
    property.neighbourhood,
    property.city,
    property.state
  ].filter(Boolean).join(", ");

  const locationIcon = document.createElement("i");
  locationIcon.className = "fas fa-location-dot";

  location.appendChild(locationIcon);
  location.appendChild(document.createTextNode(locationText || "Nigeria"));

  const price = document.createElement("div");
  price.className = "property-price";
  price.textContent = formatPrice(property.askingPrice, property.purpose);

  const features = document.createElement("div");
  features.className = "property-features";

  if (property.bedrooms !== undefined && property.bedrooms !== null) {
    features.appendChild(createFeature(
      "fa-bed", `${property.bedrooms} Beds`
    ));
  }

  if (property.bathrooms !== undefined && property.bathrooms !== null) {
    features.appendChild(createFeature(
      "fa-bath", `${property.bathrooms} Baths`
    ));
  }

  if (property.areaSize) {
    features.appendChild(createFeature(
      "fa-ruler-combined", `${property.areaSize}${property.areaUnit || " sqm"}`
    ));
  }

  const link = document.createElement("a");
  link.className = "property-link";

  link.href = `property-details.html?id=${encodeURIComponent(
    property.submissionReference || property._id || property.id || ""
  )}`;

  link.textContent = "VIEW PROPERTY";

  const arrow = document.createElement("i");
  arrow.className = "fas fa-arrow-right";
  link.appendChild(arrow);

  content.append(type, title, location, price, features, link);
  card.append(imageContainer, content);

  return card;
}

function createFeature(icon, text) {
  const span = document.createElement("span");
  const iconElement = document.createElement("i");

  iconElement.className = `fas ${icon}`;
  span.append(iconElement, document.createTextNode(text));

  return span;
}

/* =========================================
   FORMAT PRICE
========================================= */

function formatPrice(value, purpose) {
  const price = Number(value);

  if (!Number.isFinite(price)) return "Price on request";

  const formatted = new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0
  }).format(price);

  return normalizePurpose(purpose) === "rent"
    ? `${formatted} / year`
    : formatted;
}

/* =========================================
   PAGINATION
========================================= */

function renderPagination(totalPages) {
  elements.pagination.innerHTML = "";

  if (totalPages <= 1) return;

  for (let page = 1; page <= totalPages; page++) {
    const button = document.createElement("button");

    button.className = "page-button";
    button.textContent = page;
    button.setAttribute("aria-label", `Page ${page}`);

    if (page === currentPage) {
      button.classList.add("active");
      button.setAttribute("aria-current", "page");
    }

    button.addEventListener("click", () => {
      currentPage = page;
      renderProperties();

      document.getElementById("propertySection")
        .scrollIntoView({ behavior: "smooth" });
    });

    elements.pagination.appendChild(button);
  }
}

/* =========================================
   UPDATE URL
========================================= */

function updateURL() {
  const params = new URLSearchParams();

  if (elements.state.value) {
    params.set("state", elements.state.value);
  }

  if (elements.location.value.trim()) {
    params.set("location", elements.location.value.trim());
  }

  if (elements.purpose.value) {
    params.set("purpose", elements.purpose.value);
  }

  const query = params.toString();

  history.replaceState(
    {},
    "",
    query ? `${location.pathname}?${query}` : location.pathname
  );
}

/* =========================================
   RESET FILTERS
========================================= */

function resetFilters() {
  elements.state.value = "";
  elements.location.value = "";
  elements.purpose.value = "";
  elements.type.value = "";
  elements.bedrooms.value = "";
  elements.minPrice.value = "";
  elements.maxPrice.value = "";
  elements.sort.value = "newest";

  currentPage = 1;

  history.replaceState({}, "", location.pathname);

  applyFilters();
}

/* =========================================
   LOADING STATE
========================================= */

function showLoading() {
  elements.loading.hidden = false;
  elements.error.hidden = true;
  elements.empty.hidden = true;
  elements.grid.innerHTML = "";
  elements.pagination.innerHTML = "";
}
