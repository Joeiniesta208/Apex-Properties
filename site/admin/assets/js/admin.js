"use strict";

/* =========================================
   APEX PROPERTIES - ADMIN DASHBOARD
   Connected to backend API.
   Phase 07: Admin dashboard UI integration.
========================================= */

const $ = (id) => document.getElementById(id);

let properties = [];
let inspections = [];
let inspectionFilters = {
  status: "",
  propertyId: "",
  search: ""
};
let inspectionPage = 1;
let inspectionLimit = 10;
let inspectionTotalPages = 1;
let enquiries = [];
let enquiryFilters = {
  status: "",
  category: "",
  priority: "",
  assignedAdminId: "",
  search: ""
};
let enquiryPage = 1;
let enquiryLimit = 10;
let enquiryTotalPages = 1;
let notifications = [];
let notificationFilters = {
  status: "",
  eventType: "",
  search: ""
};
let notificationPage = 1;
let notificationLimit = 10;
let notificationTotalPages = 1;
let operations = {
  dbStatus: "unknown",
  notifTotal: 0,
  notifPending: 0,
  notifFailed: 0,
  notifOldestAge: null,
  workerStatus: "unknown",
  lastRun: null,
  securityCount: 0
};
let messages = [];
const companyContacts = {
    companyName: "",
    phone: "",
    whatsapp: "",
    email: ""
};

let currentProperty = null;
let currentPage = "dashboard";
let adminCsrfToken = null;

// SECURITY / FORMATTING HELPERS

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function safeImage(url) {
    try {
        const parsed = new URL(url, window.location.href);
        return ["https:", "http:"].includes(parsed.protocol)
            ? escapeHTML(parsed.href)
            : "";
    } catch {
        return "";
    }
}

function formatPrice(price) {
    return "₦" + Number(price || 0).toLocaleString("en-NG");
}

function statusHTML(status) {
    return `<span class="status ${escapeHTML(status)}">${escapeHTML(status.toUpperCase())}</span>`;
}

function showToast(message) {
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => {
        toast.classList.remove("show");
    }, 3000);
}

// CSRF TOKEN

async function fetchAdminCsrfToken() {
    try {
        const response = await fetch("/api/admin/session", {
            method: "GET",
            credentials: "include",
            headers: {
                "Accept": "application/json"
            },
        });
        if (response.ok) {
            const data = await response.json();
            adminCsrfToken = data.csrfToken || null;
        }
    } catch {
        // CSRF token fetch failed
    }
}

// SESSION CHECK

async function checkAdminSession() {
    try {
        const response = await fetch("/api/admin/session", {
            method: "GET",
            credentials: "include",
            headers: {
                "Accept": "application/json"
            },
        });

        if (!response.ok) {
            window.location.href = "login.html";
            return false;
        }

        const data = await response.json();
        if (!data.authenticated || !data.admin) {
            window.location.href = "login.html";
            return false;
        }

        window.__apexAdmin = data.admin;
        return true;
    } catch {
        window.location.href = "login.html";
        return false;
    }
}

// NAVIGATION

const pageTitles = {
    dashboard: ["Dashboard Overview", "Manage your real estate platform."],
    pending: ["Pending Listings", "Review newly submitted properties."],
    approved: ["Approved Listings", "Manage properties approved for publication."],
    rejected: ["Rejected Listings", "Review rejected property submissions."],
    all: ["All Properties", "Manage every property submitted."],
    inspections: ["Inspection Management", "Manage customer inspection requests."],
    messages: ["Customer Enquiries", "Manage messages from customers."],
    contacts: ["Company Contacts", "Manage official company contact information."],
    notifications: ["Notification Delivery", "Monitor email notification status."],
    settings: ["Settings", "Manage administrative preferences."]
};

function navigate(page) {
    currentPage = page;

    document.querySelectorAll(".page").forEach(section => {
        section.classList.remove("active");
    });

    document.querySelectorAll(".nav-item").forEach(button => {
        button.classList.toggle("active", button.dataset.page === page);
    });

    const title = pageTitles[page] || pageTitles.dashboard;

    $("pageTitle").textContent = title[0];
    $("pageDescription").textContent = title[1];

    if (page === "dashboard") {
        $("dashboard").classList.add("active");
        renderDashboard();
    } else if (["pending", "approved", "rejected", "all"].includes(page)) {
        $("propertyPage").classList.add("active");
        $("listingHeading").textContent = title[0];
        $("statusFilter").value = page === "all" ? "all" : page;
        renderProperties();
    } else if (page === "inspections") {
        $("inspections").classList.add("active");
        inspectionPage = 1;
        loadInspections();
    } else if (page === "messages") {
        $("messages").classList.add("active");
        enquiryPage = 1;
        loadEnquiries();
    } else if (page === "notifications") {
        $("notifications").classList.add("active");
        notificationPage = 1;
        loadNotifications();
    } else if (page === "operations") {
        $("operations").classList.add("active");
        loadSystemHealth();
        loadSecurityEvents();
    } else if (page === "contacts") loadContacts();

    $("sidebar").classList.remove("open");
}

document.querySelectorAll(".nav-item").forEach(button => {
    button.addEventListener("click", () => navigate(button.dataset.page));
});

document.querySelectorAll("[data-goto]").forEach(button => {
    button.addEventListener("click", () => navigate(button.dataset.goto));
});

// DASHBOARD STATISTICS

function updateStatistics() {
    const pending = properties.filter(p => p.approvalStatus === "pending").length;
    const approved = properties.filter(p => p.approvalStatus === "approved").length;
    const rejected = properties.filter(p => p.approvalStatus === "rejected").length;

    $("totalCount").textContent = properties.length;
    $("pendingCount").textContent = pending;
    $("approvedCount").textContent = approved;
    $("rejectedCount").textContent = rejected;
    $("pendingBadge").textContent = pending;
}

function propertyRow(property) {
    const image = safeImage(property.images?.[0]?.secureUrl);

    return `
        <tr>
            <td>
                <div class="property-cell">
                    ${image
                        ? `<img src="${image}" alt="Property">`
                        : `<div class="avatar">P</div>`}
                    <div>
                        <strong>${escapeHTML(property.title)}</strong>
                        <small>${escapeHTML(property.submissionReference)}</small>
                    </div>
                </div>
            </td>
            <td>${escapeHTML(property.submitterName)}</td>
            <td>${escapeHTML(property.propertyType)}</td>
            <td>${escapeHTML(property.location)}</td>
            <td>${formatPrice(property.askingPrice)}</td>
            <td>${escapeHTML(property.submittedAt)}</td>
            <td>${statusHTML(property.approvalStatus)}</td>
            <td>
                <button class="action-btn" data-review="${escapeHTML(property.submissionReference)}">
                    Review
                </button>
            </td>
        </tr>
    `;
}

function renderDashboard() {
    updateStatistics();

    const recent = [...properties]
        .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt))
        .slice(0, 5);

    $("recentTable").innerHTML = recent.length
        ? recent.map(propertyRow).join("")
        : `<tr><td colspan="7" class="empty-row">No properties submitted yet.</td></tr>`;

    $("recentTable").querySelectorAll("[data-review]").forEach(button => {
        button.addEventListener("click", () => openProperty(button.dataset.review));
    });
}

// PROPERTY MANAGEMENT

async function loadListings() {
    try {
        const response = await fetch("/api/admin/properties/pending", {
            method: "GET",
            credentials: "include",
            headers: {
                "Accept": "application/json"
            }
        });

        if (!response.ok) {
            throw new Error("Unable to retrieve listings.");
        }

        const result = await response.json();
        properties = result.properties || [];

        renderDashboard();
        renderProperties();

    } catch (error) {
        console.error("Loading properties error:", error);
        showToast("Unable to load properties.");
    }
}

function renderProperties() {
    const search = $("propertySearch").value.toLowerCase();
    const filter = $("statusFilter").value;

    const filtered = properties.filter(property => {
        const matchesSearch = [
            property.title,
            property.submitterName,
            property.location,
            property.submissionReference
        ].some(value => String(value || "").toLowerCase().includes(search));

        const matchesStatus = filter === "all" || property.approvalStatus === filter;

        return matchesSearch && matchesStatus;
    });

    $("propertyTable").innerHTML = filtered.length
        ? filtered.map(property => `
            <tr>
                <td>
                    <div class="property-cell">
                        ${safeImage(property.images?.[0]?.secureUrl)
                            ? `<img src="${safeImage(property.images[0].secureUrl)}" alt="Property">`
                            : `<div class="avatar">P</div>`}
                        <div>
                            <strong>${escapeHTML(property.title)}</strong>
                            <small>${escapeHTML(property.submissionReference)}</small>
                        </div>
                    </div>
                </td>
                <td>${escapeHTML(property.submitterName)}</td>
                <td>${escapeHTML(property.propertyType)}</td>
                <td>${escapeHTML(property.location)}</td>
                <td>${formatPrice(property.askingPrice)}</td>
                <td>${statusHTML(property.approvalStatus)}</td>
                <td>
                    <button class="action-btn" data-review="${escapeHTML(property.submissionReference)}">
                        Review
                    </button>
                </td>
            </tr>
        `).join("")
        : `<tr><td colspan="7" class="empty-row">No matching properties found.</td></tr>`;

    $("propertyTable").querySelectorAll("[data-review]").forEach(button => {
        button.addEventListener("click", () => openProperty(button.dataset.review));
    });
}

$("propertySearch").addEventListener("input", renderProperties);
$("statusFilter").addEventListener("change", renderProperties);

// OPEN PROPERTY REVIEW

async function openProperty(id) {
    try {
        const response = await fetch(`/api/admin/properties/${id}`, {
            method: "GET",
            credentials: "include",
            headers: {
                "Accept": "application/json"
            }
        });

        if (!response.ok) {
            if (response.status === 404) {
                showToast("Property could not be found.");
                return;
            }
            throw new Error("Failed to load property details.");
        }

        const result = await response.json();
        const property = result.property;

        $("editId").value = property.submissionReference;
        $("editTitle").value = property.title;
        $("editType").value = property.propertyType;
        $("editPrice").value = property.askingPrice;
        $("editLocation").value = property.location;
        $("editDescription").value = property.description;
        $("editSeller").value = property.submitterName;
        $("editSellerPhone").value = property.submitterPhone;
        $("editSellerEmail").value = property.submitterEmail;

        $("propertyGallery").innerHTML = (property.images || [])
            .map(img => `<img src="${safeImage(img.secureUrl)}" alt="Property photograph">`)
            .join("");

        // Show/hide publish/unpublish buttons based on current status
        const isApproved = property.approvalStatus === "approved";
        const isPublished = property.isPublished === true;

        $("publishBtn").hidden = !(isApproved && !isPublished);
        $("unpublishBtn").hidden = !(isApproved && isPublished);

        $("propertyModal").classList.add("show");
    } catch (error) {
        showToast("Property could not be loaded.");
    }
}

function closePropertyModal() {
    $("propertyModal").classList.remove("show");
    currentProperty = null;
}

$("closeModal").addEventListener("click", closePropertyModal);

$("propertyModal").addEventListener("click", event => {
    if (event.target === $("propertyModal")) closePropertyModal();
});

// APPROVE LISTING

$("approveBtn").addEventListener("click", async () => {
    if (!currentProperty) return;

    if (!confirm("Approve and publish this property?")) return;

    await fetchAdminCsrfToken();

    const headers = {
        "Content-Type": "application/json",
    };
    if (adminCsrfToken) {
        headers["x-csrf-token"] = adminCsrfToken;
    }

    try {
        const id = $("editId").value;

        const response = await fetch(`/api/admin/properties/${id}/approve`, {
            method: "POST",
            headers: headers,
            credentials: "include",
            body: JSON.stringify({})
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Approval failed.");
        }

        showToast(result.message || "Property approved successfully.");

        closePropertyModal();
        await loadListings();

    } catch (error) {
        showToast(error.message, "error");
    }
});

// REJECT LISTING

$("rejectBtn").addEventListener("click", async () => {
    if (!currentProperty) return;

    const reason = $("rejectionReason").value.trim();

    if (!reason) {
        showToast("Please provide a rejection reason.");
        $("rejectionReason").focus();
        return;
    }

    await fetchAdminCsrfToken();

    const headers = {
        "Content-Type": "application/json",
    };
    if (adminCsrfToken) {
        headers["x-csrf-token"] = adminCsrfToken;
    }

    try {
        const id = $("editId").value;

        const response = await fetch(`/api/admin/properties/${id}/reject`, {
            method: "POST",
            headers: headers,
            credentials: "include",
            body: JSON.stringify({
                rejectionReason: reason
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Rejection failed.");
        }

        showToast(result.message || "Property rejected successfully.");

        closePropertyModal();
        closeModal("detailsModal");
        await loadListings();

    } catch (error) {
        showToast(error.message, "error");
    }
});

// PUBLISH LISTING

$("publishBtn").addEventListener("click", async () => {
    if (!currentProperty) return;

    await fetchAdminCsrfToken();

    const headers = {
        "Content-Type": "application/json",
    };
    if (adminCsrfToken) {
        headers["x-csrf-token"] = adminCsrfToken;
    }

    try {
        const id = $("editId").value;

        const response = await fetch(`/api/admin/properties/${id}/publish`, {
            method: "POST",
            headers: headers,
            credentials: "include"
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Publication failed.");
        }

        showToast(result.message || "Property published successfully.");

        closePropertyModal();
        await loadListings();

    } catch (error) {
        showToast(error.message, "error");
    }
});

// UNPUBLISH LISTING

$("unpublishBtn").addEventListener("click", async () => {
    if (!currentProperty) return;

    if (!confirm("Unpublish this property? It will no longer be visible to the public.")) return;

    await fetchAdminCsrfToken();

    const headers = {
        "Content-Type": "application/json",
    };
    if (adminCsrfToken) {
        headers["x-csrf-token"] = adminCsrfToken;
    }

    try {
        const id = $("editId").value;

        const response = await fetch(`/api/admin/properties/${id}/unpublish`, {
            method: "POST",
            headers: headers,
            credentials: "include"
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Unpublish failed.");
        }

        showToast(result.message || "Property unpublished successfully.");

        closePropertyModal();
        await loadListings();

    } catch (error) {
        showToast(error.message, "error");
    }
});

// COMPANY CONTACT SETTINGS

function loadContacts() {
    $("companyName").value = companyContacts.companyName || "";
    $("companyPhone").value = companyContacts.phone || "";
    $("companyWhatsApp").value = companyContacts.whatsapp || "";
    $("companyEmail").value = companyContacts.email || "";
}

$("contactSettings").addEventListener("submit", event => {
    event.preventDefault();

    companyContacts = {
        companyName: $("companyName").value.trim(),
        phone: $("companyPhone").value.trim(),
        whatsapp: $("companyWhatsApp").value.trim(),
        email: $("companyEmail").value.trim()
    };

    saveStorage(STORAGE.contacts, companyContacts);

    showToast("Company contact information saved.");
});

// INSPECTION MANAGEMENT

async function loadInspections() {
    const params = new URLSearchParams();
    params.append("page", inspectionPage);
    params.append("limit", inspectionLimit);
    if (inspectionFilters.status) params.append("status", inspectionFilters.status);
    if (inspectionFilters.propertyId) params.append("propertyId", inspectionFilters.propertyId);
    if (inspectionFilters.search) params.append("search", inspectionFilters.search);

    try {
        const response = await fetch(`/api/admin/inspections?${params}`, {
            method: "GET",
            credentials: "include",
            headers: {
                "Accept": "application/json"
            }
        });

        if (!response.ok) {
            throw new Error("Unable to retrieve inspection requests.");
        }

        const result = await response.json();
        inspections = result.data.inspections || [];
        inspectionTotalPages = result.data.pagination.totalPages || 1;

        renderInspections();

    } catch (error) {
        console.error("Loading inspections error:", error);
        showToast("Unable to load inspection requests.");
        $("inspectionTable").innerHTML = `
            <tr><td colspan="8" class="empty-row">Unable to load inspection requests.</td></tr>
        `;
    }
}

function renderInspections() {
    $("inspectionPageInfo").textContent = `Page ${inspectionPage} of ${inspectionTotalPages}`;
    $("inspectionPrevBtn").disabled = inspectionPage <= 1;
    $("inspectionNextBtn").disabled = inspectionPage >= inspectionTotalPages;

    $("inspectionTable").innerHTML = inspections.length
        ? inspections.map(item => `
            <tr>
                <td>${escapeHTML(item.inspectionReference)}</td>
                <td>${escapeHTML(item.propertyTitle)}</td>
                <td>${escapeHTML(item.visitorName)}</td>
                <td>${escapeHTML(item.visitorEmail)}</td>
                <td>${escapeHTML(item.visitorPhone)}</td>
                <td>${escapeHTML(item.preferredDate)} ${escapeHTML(item.preferredTime)}</td>
                <td>${item.confirmedDate ? escapeHTML(item.confirmedDate + " " + item.confirmedTime) : "-"}</td>
                <td>${statusHTML(item.status)}</td>
                <td>
                    <button class="action-btn" data-action="view" data-id="${escapeHTML(item.id)}">View</button>
                    ${item.status === "pending"
                        ? `<button class="action-btn" data-action="confirm" data-id="${escapeHTML(item.id)}">Confirm</button>`
                        : item.status === "confirmed" || item.status === "rescheduled"
                            ? `<button class="action-btn" data-action="reschedule" data-id="${escapeHTML(item.id)}">Reschedule</button>
                               <button class="action-btn" data-action="cancel" data-id="${escapeHTML(item.id)}">Cancel</button>`
                            : item.status === "confirmed"
                                ? `<button class="action-btn" data-action="complete" data-id="${escapeHTML(item.id)}">Complete</button>`
                                : ""
                    }
                </td>
            </tr>
        `).join("")
        : `<tr><td colspan="8" class="empty-row">No inspection requests found.</td></tr>`;

    $("inspectionTable").querySelectorAll("[data-action]").forEach(button => {
        button.addEventListener("click", () => {
            const action = button.dataset.action;
            const id = button.dataset.id;
            if (action === "view") {
                viewInspection(id);
            } else if (action === "confirm") {
                confirmInspectionUI(id);
            } else if (action === "reschedule") {
                rescheduleInspectionUI(id);
            } else if (action === "cancel") {
                cancelInspectionUI(id);
            } else if (action === "complete") {
                completeInspectionUI(id);
            }
        });
    });
}

// View inspection details

async function viewInspection(id) {
    try {
        const response = await fetch(`/api/admin/inspections/${id}`, {
            method: "GET",
            credentials: "include",
            headers: {
                "Accept": "application/json"
            }
        });

        if (!response.ok) {
            throw new Error("Unable to load inspection details.");
        }

        const result = await response.json();
        const insp = result.data.inspection;

        // Build history HTML
        const historyHtml = (insp.rescheduleHistory || []).map(h => `
            <tr>
                <td>${escapeHTML(h.action)}</td>
                <td>${escapeHTML(h.previousStatus || "-")}</td>
                <td>${escapeHTML(h.newStatus || "-")}</td>
                <td>${escapeHTML(h.timestamp ? new Date(h.timestamp).toLocaleString() : "-")}</td>
                ${h.adminId ? `<td>${escapeHTML("Admin")}</td>` : `<td>${escapeHTML("Visitor")}</td>`}
            </tr>
        `).join("");

        const detailsHtml = `
            <div class="inspection-detail">
                <p><strong>Reference:</strong> ${escapeHTML(insp.inspectionReference)}</td>
                <p><strong>Property:</strong> ${escapeHTML(insp.propertyTitle)}</p>
                <p><strong>Location:</strong> ${escapeHTML(insp.propertyLocation || "-")}</p>
                <p><strong>Visitor:</strong> ${escapeHTML(insp.visitorName)}</p>
                <p><strong>Email:</strong> ${escapeHTML(insp.visitorEmail)}</p>
                <p><strong>Phone:</strong> ${escapeHTML(insp.visitorPhone)}</p>
                <p><strong>Preferred Date:</strong> ${escapeHTML(insp.preferredDate)} ${escapeHTML(insp.preferredTime)} (WAT)</p>
                ${insp.alternativeDate ? `<p><strong>Alternative Date:</strong> ${escapeHTML(insp.alternativeDate)}</p>` : ""}
                ${insp.visitorMessage ? `<p><strong>Message:</strong> ${escapeHTML(insp.visitorMessage)}</p>` : ""}
                <p><strong>Status:</strong> ${statusHTML(insp.status)}</p>
                ${insp.confirmedDate ? `<p><strong>Confirmed:</strong> ${escapeHTML(insp.confirmedDate)} ${escapeHTML(insp.confirmedTime)} (WAT)</p>` : ""}
                ${insp.adminNotes ? `<p><strong>Admin Notes:</strong> ${escapeHTML(insp.adminNotes)}</p>` : ""}
                <p><strong>Requested:</strong> ${escapeHTML(new Date(insp.createdAt).toLocaleString())}</p>
            </div>
            <h4>History</h4>
            <table>
                <thead><tr><th>Action</th><th>From</th><th>To</th><th>When</th><th>By</th></tr></thead>
                <tbody>${historyHtml}</tbody>
            </table>
        `;

        $("inspectionDetails").innerHTML = detailsHtml;
        $("inspectionDetailModal").classList.add("show");
        $("currentInspectionId").value = id;

    } catch (error) {
        console.error("View inspection error:", error);
        showToast("Unable to load inspection details.");
    }
}

$("closeInspectionDetail").addEventListener("click", () => {
    $("inspectionDetailModal").classList.remove("show");
});

$("inspectionDetailModal").addEventListener("click", event => {
    if (event.target === $("inspectionDetailModal")) $("inspectionDetailModal").classList.remove("show");
});

// Confirm inspection

async function confirmInspectionUI(id) {
    const confirmedDate = prompt("Enter confirmed date (YYYY-MM-DD):");
    if (!confirmedDate) return;
    const confirmedTime = prompt("Enter confirmed time (HH:MM, 24-hour WAT):");
    if (!confirmedTime) return;

    if (!confirm("Confirm this inspection request?")) return;

    await fetchAdminCsrfToken();

    const headers = {
        "Content-Type": "application/json",
    };
    if (adminCsrfToken) {
        headers["x-csrf-token"] = adminCsrfToken;
    }

    try {
        const response = await fetch(`/api/admin/inspections/${id}/confirm`, {
            method: "POST",
            headers: headers,
            credentials: "include",
            body: JSON.stringify({ confirmedDate, confirmedTime })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Confirmation failed.");
        }

        showToast(result.message || "Inspection confirmed successfully.");
        loadInspections();

    } catch (error) {
        showToast(error.message, "error");
    }
}

// Reschedule inspection

async function rescheduleInspectionUI(id) {
    const newDate = prompt("Enter new date (YYYY-MM-DD):");
    if (!newDate) return;
    const newTime = prompt("Enter new time (HH:MM, 24-hour WAT):");
    if (!newTime) return;

    if (!confirm("Reschedule this inspection?")) return;

    await fetchAdminCsrfToken();

    const headers = {
        "Content-Type": "application/json",
    };
    if (adminCsrfToken) {
        headers["x-csrf-token"] = adminCsrfToken;
    }

    try {
        const response = await fetch(`/api/admin/inspections/${id}/reschedule`, {
            method: "POST",
            headers: headers,
            credentials: "include",
            body: JSON.stringify({ newDate, newTime })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Reschedule failed.");
        }

        showToast(result.message || "Inspection rescheduled successfully.");
        loadInspections();

    } catch (error) {
        showToast(error.message, "error");
    }
}

// Cancel inspection

async function cancelInspectionUI(id) {
    const reason = prompt("Enter cancellation reason:");
    if (!reason || !reason.trim()) {
        showToast("Cancellation reason is required.");
        return;
    }

    if (!confirm("Cancel this inspection request?")) return;

    await fetchAdminCsrfToken();

    const headers = {
        "Content-Type": "application/json",
    };
    if (adminCsrfToken) {
        headers["x-csrf-token"] = adminCsrfToken;
    }

    try {
        const response = await fetch(`/api/admin/inspections/${id}/cancel`, {
            method: "POST",
            headers: headers,
            credentials: "include",
            body: JSON.stringify({ reason: reason.trim() })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Cancellation failed.");
        }

        showToast(result.message || "Inspection cancelled successfully.");
        loadInspections();

    } catch (error) {
        showToast(error.message, "error");
    }
}

// Complete inspection

async function completeInspectionUI(id) {
    if (!confirm("Mark this inspection as completed?")) return;

    await fetchAdminCsrfToken();

    const headers = {
        "Content-Type": "application/json",
    };
    if (adminCsrfToken) {
        headers["x-csrf-token"] = adminCsrfToken;
    }

    try {
        const response = await fetch(`/api/admin/inspections/${id}/complete`, {
            method: "POST",
            headers: headers,
            credentials: "include",
            body: JSON.stringify({})
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Completion failed.");
        }

        showToast(result.message || "Inspection marked as completed.");
        loadInspections();

    } catch (error) {
        showToast(error.message, "error");
    }
}

// CUSTOMER ENQUIRIES

async function loadEnquiries() {
    const params = new URLSearchParams();
    params.append("page", enquiryPage);
    params.append("limit", enquiryLimit);
    if (enquiryFilters.status) params.append("status", enquiryFilters.status);
    if (enquiryFilters.category) params.append("category", enquiryFilters.category);
    if (enquiryFilters.priority) params.append("priority", enquiryFilters.priority);
    if (enquiryFilters.assignedAdminId) params.append("assignedAdminId", enquiryFilters.assignedAdminId);
    if (enquiryFilters.search) params.append("search", enquiryFilters.search);

    try {
        const response = await fetch(`/api/admin/enquiries?${params}`, {
            method: "GET",
            credentials: "include",
            headers: {
                "Accept": "application/json"
            }
        });

        if (!response.ok) {
            throw new Error("Unable to retrieve enquiries.");
        }

        const result = await response.json();
        enquiries = result.data.enquiries || [];
        enquiryTotalPages = result.data.pagination.totalPages || 1;

        renderEnquiries();

    } catch (error) {
        console.error("Loading enquiries error:", error);
        showToast("Unable to load enquiries.");
        $("messageTable").innerHTML = `
            <tr><td colspan="9" class="empty-row">Unable to load enquiries.</td></tr>
        `;
    }
}

function renderEnquiries() {
    $("enquiryPageInfo").textContent = `Page ${enquiryPage} of ${enquiryTotalPages}`;
    $("enquiryPrevBtn").disabled = enquiryPage <= 1;
    $("enquiryNextBtn").disabled = enquiryPage >= enquiryTotalPages;

    $("messageTable").innerHTML = enquiries.length
        ? enquiries.map(item => `
            <tr>
                <td>${escapeHTML(item.enquiryReference)}</td>
                <td>${escapeHTML(item.customerName)}</td>
                <td>${escapeHTML(item.customerEmail)}</td>
                <td>${escapeHTML(item.customerPhone)}</td>
                <td>${escapeHTML(item.category)}</td>
                <td>${escapeHTML(item.propertyTitle || "-")}</td>
                <td>${escapeHTML(new Date(item.createdAt).toLocaleDateString())}</td>
                <td>${statusHTML(item.status)}</td>
                <td>${escapeHTML(item.priority)}</td>
                <td>${escapeHTML(item.assignedAdminName || "-")}</td>
                <td>
                    <button class="action-btn" data-action="view" data-id="${escapeHTML(item.id)}">View</button>
                    <button class="action-btn" data-action="status" data-id="${escapeHTML(item.id)}" data-status="${escapeHTML(item.status)}">Status</button>
                    <button class="action-btn" data-action="priority" data-id="${escapeHTML(item.id)}">Priority</button>
                    <button class="action-btn" data-action="assign" data-id="${escapeHTML(item.id)}">Assign</button>
                    <button class="action-btn" data-action="note" data-id="${escapeHTML(item.id)}">Note</button>
                </td>
            </tr>
        `).join("")
        : `<tr><td colspan="11" class="empty-row">No enquiries found.</td></tr>`;

    $("messageTable").querySelectorAll("[data-action]").forEach(button => {
        button.addEventListener("click", () => {
            const action = button.dataset.action;
            const id = button.dataset.id;
            if (action === "view") {
                viewEnquiry(id);
            } else if (action === "status") {
                updateEnquiryStatusUI(id, button.dataset.status);
            } else if (action === "priority") {
                updateEnquiryPriorityUI(id);
            } else if (action === "assign") {
                assignEnquiryUI(id);
            } else if (action === "note") {
                addEnquiryNoteUI(id);
            }
        });
    });
}

// View enquiry details

async function viewEnquiry(id) {
    try {
        const response = await fetch(`/api/admin/enquiries/${id}`, {
            method: "GET",
            credentials: "include",
            headers: {
                "Accept": "application/json"
            }
        });

        if (!response.ok) {
            throw new Error("Unable to load enquiry details.");
        }

        const result = await response.json();
        const enquiry = result.data.enquiry;

        // Build history HTML
        const historyHtml = (enquiry.responseHistory || []).map(h => `
            <tr>
                <td>${escapeHTML(h.action)}</td>
                <td>${escapeHTML(h.previousValue || "-")}</td>
                <td>${escapeHTML(h.newValue || "-")}</td>
                <td>${escapeHTML(h.timestamp ? new Date(h.timestamp).toLocaleString() : "-")}</td>
                ${h.adminId ? `<td>${escapeHTML("Admin")}</td>` : `<td>${escapeHTML("System")}</td>`}
            </tr>
        `).join("");

        // Build notes HTML
        const notesHtml = (enquiry.internalNotes || []).map(n => `
            <tr>
                <td>${escapeHTML(n.note)}</td>
                <td>${escapeHTML(n.adminId ? "Admin" : "System")}</td>
                <td>${escapeHTML(n.timestamp ? new Date(n.timestamp).toLocaleString() : "-")}</td>
            </tr>
        `).join("");

        const detailsHtml = `
            <div class="enquiry-detail">
                <p><strong>Reference:</strong> ${escapeHTML(enquiry.enquiryReference)}</p>
                <p><strong>Customer:</strong> ${escapeHTML(enquiry.customerName)}</p>
                <p><strong>Email:</strong> ${escapeHTML(enquiry.customerEmail)}</p>
                <p><strong>Phone:</strong> ${escapeHTML(enquiry.customerPhone)}</p>
                <p><strong>Category:</strong> ${escapeHTML(enquiry.category)}</p>
                ${enquiry.propertyTitle ? `<p><strong>Property:</strong> ${escapeHTML(enquiry.propertyTitle)} (${escapeHTML(enquiry.propertyReference || "N/A")})</p>` : ""}
                <p><strong>Message:</strong> ${escapeHTML(enquiry.message)}</p>
                <p><strong>Source:</strong> ${escapeHTML(enquiry.source || "Website contact form")}</p>
                <p><strong>Status:</strong> ${statusHTML(enquiry.status)}</p>
                <p><strong>Priority:</strong> ${escapeHTML(enquiry.priority)}</p>
                <p><strong>Assigned To:</strong> ${escapeHTML(enquiry.assignedAdminName || "Unassigned")}</p>
                <p><strong>Submitted:</strong> ${escapeHTML(new Date(enquiry.createdAt).toLocaleString())}</p>
                ${enquiry.updatedAt ? `<p><strong>Updated:</strong> ${escapeHTML(new Date(enquiry.updatedAt).toLocaleString())}</p>` : ""}
                ${enquiry.resolvedAt ? `<p><strong>Resolved:</strong> ${escapeHTML(new Date(enquiry.resolvedAt).toLocaleString())}</p>` : ""}
                ${enquiry.closedAt ? `<p><strong>Closed:</strong> ${escapeHTML(new Date(enquiry.closedAt).toLocaleString())}</p>` : ""}
            </div>
            <h4>Status History</h4>
            <table>
                <thead><tr><th>Action</th><th>From</th><th>To</th><th>When</th><th>By</th></tr></thead>
                <tbody>${historyHtml}</tbody>
            </table>
            <h4>Internal Notes</h4>
            <table>
                <thead><tr><th>Note</th><th>By</th><th>When</th></tr></thead>
                <tbody>${notesHtml}</tbody>
            </table>
        `;

        $("enquiryDetails").innerHTML = detailsHtml;
        $("enquiryDetailModal").classList.add("show");
        $("currentEnquiryId").value = id;

    } catch (error) {
        console.error("View enquiry error:", error);
        showToast("Unable to load enquiry details.");
    }
}

$("closeEnquiryDetail").addEventListener("click", () => {
    $("enquiryDetailModal").classList.remove("show");
});

$("enquiryDetailModal").addEventListener("click", event => {
    if (event.target === $("enquiryDetailModal")) $("enquiryDetailModal").classList.remove("show");
});

// Update enquiry status

async function updateEnquiryStatusUI(id, currentStatus) {
    const statuses = ["new", "in_progress", "awaiting_customer", "resolved", "closed", "spam"];
    const newStatus = prompt(`Change status from "${currentStatus}" to:\n${statuses.map(s => `- ${s}`).join("\n")}`);
    if (!newStatus || !statuses.includes(newStatus)) return;

    if (!confirm(`Change enquiry status to "${newStatus}"?`)) return;

    await fetchAdminCsrfToken();

    const headers = {
        "Content-Type": "application/json",
    };
    if (adminCsrfToken) {
        headers["x-csrf-token"] = adminCsrfToken;
    }

    try {
        const response = await fetch(`/api/admin/enquiries/${id}/status`, {
            method: "POST",
            headers: headers,
            credentials: "include",
            body: JSON.stringify({ newStatus })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Status update failed.");
        }

        showToast(result.message || "Enquiry status updated.");
        loadEnquiries();

    } catch (error) {
        showToast(error.message, "error");
    }
}

// Update enquiry priority

async function updateEnquiryPriorityUI(id) {
    const priorities = ["low", "normal", "high", "urgent"];
    const newPriority = prompt(`Set priority:\n${priorities.map(p => `- ${p}`).join("\n")}`);
    if (!newPriority || !priorities.includes(newPriority)) return;

    if (!confirm(`Set enquiry priority to "${newPriority}"?`)) return;

    await fetchAdminCsrfToken();

    const headers = {
        "Content-Type": "application/json",
    };
    if (adminCsrfToken) {
        headers["x-csrf-token"] = adminCsrfToken;
    }

    try {
        const response = await fetch(`/api/admin/enquiries/${id}/priority`, {
            method: "POST",
            headers: headers,
            credentials: "include",
            body: JSON.stringify({ newPriority })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Priority update failed.");
        }

        showToast(result.message || "Enquiry priority updated.");
        loadEnquiries();

    } catch (error) {
        showToast(error.message, "error");
    }
}

// Assign enquiry

async function assignEnquiryUI(id) {
    const assignedAdminId = prompt("Enter administrator ID to assign to:");
    if (!assignedAdminId) return;

    if (!confirm(`Assign enquiry to administrator "${assignedAdminId}"?`)) return;

    await fetchAdminCsrfToken();

    const headers = {
        "Content-Type": "application/json",
    };
    if (adminCsrfToken) {
        headers["x-csrf-token"] = adminCsrfToken;
    }

    try {
        const response = await fetch(`/api/admin/enquiries/${id}/assign`, {
            method: "POST",
            headers: headers,
            credentials: "include",
            body: JSON.stringify({ assignedAdminId })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Assignment failed.");
        }

        showToast(result.message || "Enquiry assigned.");
        loadEnquiries();

    } catch (error) {
        showToast(error.message, "error");
    }
}

// Add internal note

async function addEnquiryNoteUI(id) {
    const note = prompt("Enter internal note:");
    if (!note || !note.trim()) return;

    if (!confirm("Add internal note to this enquiry?")) return;

    await fetchAdminCsrfToken();

    const headers = {
        "Content-Type": "application/json",
    };
    if (adminCsrfToken) {
        headers["x-csrf-token"] = adminCsrfToken;
    }

    try {
        const response = await fetch(`/api/admin/enquiries/${id}/notes`, {
            method: "POST",
            headers: headers,
            credentials: "include",
            body: JSON.stringify({ note: note.trim() })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Note addition failed.");
        }

        showToast(result.message || "Internal note added.");
        loadEnquiries();

    } catch (error) {
        showToast(error.message, "error");
    }
}

// NOTIFICATION MANAGEMENT

async function loadNotifications() {
    const params = new URLSearchParams();
    params.append("page", notificationPage);
    params.append("limit", notificationLimit);
    if (notificationFilters.status) params.append("status", notificationFilters.status);
    if (notificationFilters.eventType) params.append("eventType", notificationFilters.eventType);
    if (notificationFilters.search) params.append("search", notificationFilters.search);

    try {
        const response = await fetch(`/api/admin/notifications/list?${params}`, {
            method: "GET",
            credentials: "include",
            headers: {
                "Accept": "application/json"
            }
        });

        if (!response.ok) {
            throw new Error("Unable to retrieve notifications.");
        }

        const result = await response.json();
        notifications = result.data.notifications || [];
        notificationTotalPages = result.data.pagination.totalPages || 1;

        renderNotifications();

    } catch (error) {
        console.error("Loading notifications error:", error);
        showToast("Unable to load notifications.");
        $("notificationTable").innerHTML = `
            <tr><td colspan="9" class="empty-row">Unable to load notifications.</td></tr>
        `;
    }
}

function renderNotifications() {
    const statusCounts = {
      queued: 0,
      sent: 0,
      failed: 0,
      retry_pending: 0,
      permanently_failed: 0
    };

    notifications.forEach(n => {
      if (statusCounts.hasOwnProperty(n.status)) {
        statusCounts[n.status]++;
      }
    });

    $("notifTotalCount").textContent = notifications.length;
    $("notifPendingCount").textContent = statusCounts.queued + statusCounts.retry_pending;
    $("notifSentCount").textContent = statusCounts.sent;
    $("notifFailedCount").textContent = statusCounts.failed + statusCounts.permanently_failed;

    $("notifPageInfo").textContent = `Page ${notificationPage} of ${notificationTotalPages}`;
    $("notifPrevBtn").disabled = notificationPage <= 1;
    $("notifNextBtn").disabled = notificationPage >= notificationTotalPages;

    $("notificationTable").innerHTML = notifications.length
        ? notifications.map(item => {
            const canRetry = item.status === "failed" || item.status === "permanently_failed";
            return `
            <tr>
                <td>${escapeHTML(item.notificationReference)}</td>
                <td>${escapeHTML(item.eventType)}</td>
                <td>${escapeHTML(item.recipientEmail)}</td>
                <td>${statusHTML(item.status)}</td>
                <td>${item.attemptCount}/${item.maxAttempts}</td>
                <td>${escapeHTML(new Date(item.createdAt).toLocaleDateString())}</td>
                <td>${item.lastAttemptAt ? escapeHTML(new Date(item.lastAttemptAt).toLocaleDateString()) : "-"}</td>
                <td>${item.nextRetryAt ? escapeHTML(new Date(item.nextRetryAt).toLocaleDateString()) : "-"}</td>
                <td>
                    <button class="action-btn" data-action="view" data-id="${escapeHTML(item.id)}">View</button>
                    ${canRetry
                        ? `<button class="action-btn" data-action="retry" data-id="${escapeHTML(item.id)}">Retry</button>`
                        : ""
                    }
                </td>
            </tr>
            `;
        }).join("")
        : `<tr><td colspan="9" class="empty-row">No notifications found.</td></tr>`;

    $("notificationTable").querySelectorAll("[data-action]").forEach(button => {
        button.addEventListener("click", () => {
            const action = button.dataset.action;
            const id = button.dataset.id;
            if (action === "view") {
                viewNotification(id);
            } else if (action === "retry") {
                retryNotificationUI(id);
            }
        });
    });
}

// View notification details

async function viewNotification(id) {
    try {
        const response = await fetch(`/api/admin/notifications/list?notificationId=${encodeURIComponent(id)}`, {
            method: "GET",
            credentials: "include",
            headers: {
                "Accept": "application/json"
            }
        });

        if (!response.ok) {
            throw new Error("Unable to load notification details.");
        }

        const result = await response.json();
        const notif = result.data.notifications && result.data.notifications[0];

        if (!notif) {
            throw new Error("Notification not found.");
        }

        const detailsHtml = `
            <div class="notification-detail">
                <p><strong>Reference:</strong> ${escapeHTML(notif.notificationReference)}</p>
                <p><strong>Event Type:</strong> ${escapeHTML(notif.eventType)}</p>
                <p><strong>Recipient:</strong> ${escapeHTML(notif.recipientEmail)}</p>
                ${notif.recipientName ? `<p><strong>Recipient Name:</strong> ${escapeHTML(notif.recipientName)}</p>` : ""}
                <p><strong>Subject:</strong> ${escapeHTML(notif.subject)}</p>
                <p><strong>Status:</strong> ${statusHTML(notif.status)}</p>
                <p><strong>Attempts:</strong> ${notif.attemptCount}/${notif.maxAttempts}</p>
                <p><strong>Created:</strong> ${escapeHTML(new Date(notif.createdAt).toLocaleString())}</p>
                ${notif.updatedAt ? `<p><strong>Updated:</strong> ${escapeHTML(new Date(notif.updatedAt).toLocaleString())}</p>` : ""}
                ${notif.lastAttemptAt ? `<p><strong>Last Attempt:</strong> ${escapeHTML(new Date(notif.lastAttemptAt).toLocaleString())}</p>` : ""}
                ${notif.nextRetryAt ? `<p><strong>Next Retry:</strong> ${escapeHTML(new Date(notif.nextRetryAt).toLocaleString())}</p>` : ""}
                ${notif.sentAt ? `<p><strong>Sent At:</strong> ${escapeHTML(new Date(notif.sentAt).toLocaleString())}</p>` : ""}
                ${notif.lastError ? `<p><strong>Last Error:</strong> ${escapeHTML(notif.lastError)}</p>` : ""}
                ${notif.lastErrorCode ? `<p><strong>Error Code:</strong> ${escapeHTML(notif.lastErrorCode)}</p>` : ""}
                ${notif.referenceId ? `<p><strong>Reference ID:</strong> ${escapeHTML(notif.referenceId)}</p>` : ""}
                ${notif.retriedBy ? `<p><strong>Retried By:</strong> Admin (${escapeHTML(notif.retriedBy)})</p>` : ""}
                ${notif.retriedAt ? `<p><strong>Retried At:</strong> ${escapeHTML(new Date(notif.retriedAt).toLocaleString())}</p>` : ""}
            </div>
        `;

        $("notificationDetails").innerHTML = detailsHtml;
        $("notificationDetailModal").classList.add("show");
        $("currentNotificationId").value = id;

        // Show/hide retry button based on status
        const retryBtn = $("retryNotificationBtn");
        const canRetry = notif.status === "failed" || notif.status === "permanently_failed";
        retryBtn.style.display = canRetry ? "inline-block" : "none";
        retryBtn.onclick = () => retryNotificationUI(id);

    } catch (error) {
        console.error("View notification error:", error);
        showToast("Unable to load notification details.");
    }
}

$("closeNotificationDetail").addEventListener("click", () => {
    $("notificationDetailModal").classList.remove("show");
});

$("notificationDetailModal").addEventListener("click", event => {
    if (event.target === $("notificationDetailModal")) $("notificationDetailModal").classList.remove("show");
});

// Retry notification

async function retryNotificationUI(id) {
    if (!confirm("Retry this notification? It will be queued for delivery again.")) return;

    await fetchAdminCsrfToken();

    const headers = {
        "Content-Type": "application/json",
    };
    if (adminCsrfToken) {
        headers["x-csrf-token"] = adminCsrfToken;
    }

    try {
        const response = await fetch(`/api/admin/notifications/${id}/retry`, {
            method: "POST",
            headers: headers,
            credentials: "include",
            body: JSON.stringify({})
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Retry failed.");
        }

        showToast(result.message || "Notification queued for retry.");
        loadNotifications();

    } catch (error) {
        showToast(error.message, "error");
    }
}

// SYSTEM OPERATIONS

async function loadSystemHealth() {
    try {
        const response = await fetch("/api/admin/system-health", {
            method: "GET",
            credentials: "include",
            headers: {
                "Accept": "application/json"
            }
        });

        if (!response.ok) {
            throw new Error("Unable to retrieve system health.");
        }

        const result = await response.json();
        const svc = result.data.services || {};

        operations.dbStatus = svc.database || "unknown";
        operations.notifTotal = svc.notifications?.total || 0;
        operations.notifPending = svc.notifications?.pending || 0;
        operations.notifFailed = svc.notifications?.failed || 0;
        operations.notifOldestAge = svc.notifications?.oldestPendingAge || null;
        operations.workerStatus = svc.database === "operational" ? "operational" : "unknown";
        operations.lastRun = new Date().toLocaleString();

        renderSystemHealth();

    } catch (error) {
        console.error("Loading system health error:", error);
        showToast("Unable to load system health.");
    }
}

function renderSystemHealth() {
    $("opDbStatus").textContent = operations.dbStatus;
    $("opDbStatus").className = `status ${operations.dbStatus === "operational" ? "green" : "red"}`;

    $("opNotifTotal").textContent = operations.notifTotal;
    $("opNotifPending").textContent = operations.notifPending;
    $("opNotifFailed").textContent = operations.notifFailed;

    $("opWorkerStatus").textContent = operations.workerStatus;
    $("opWorkerStatus").className = `status ${operations.workerStatus === "operational" ? "green" : "red"}`;

    $("opLastRun").textContent = operations.lastRun || "-";

    // Health details table
    const rows = [
        { name: "Database", status: operations.dbStatus },
        { name: "Notification Outbox", status: operations.notifTotal > 0 ? "active" : "idle" },
        { name: "Notification Worker", status: operations.workerStatus }
    ];

    $("opHealthTable").innerHTML = rows.map(row => `
        <tr>
            <td>${escapeHTML(row.name)}</td>
            <td>${statusHTML(row.status)}</td>
            <td>${escapeHTML(operations.lastRun || "-")}</td>
        </tr>
    `).join("");

    // Security events count will be updated by renderSecurityEvents
}

async function loadSecurityEvents() {
    try {
        const response = await fetch("/api/admin/security-events?limit=10", {
            method: "GET",
            credentials: "include",
            headers: {
                "Accept": "application/json"
            }
        });

        if (!response.ok) {
            throw new Error("Unable to retrieve security events.");
        }

        const result = await response.json();
        const events = result.data.events || [];

        renderSecurityEvents(events);

    } catch (error) {
        console.error("Loading security events error:", error);
        showToast("Unable to load security events.");
    }
}

function renderSecurityEvents(events) {
    $("opSecurityCount").textContent = events.length;

    $("opSecurityTable").innerHTML = events.length
        ? events.map(event => `
            <tr>
                <td>${escapeHTML(event.eventType)}</td>
                <td>${escapeHTML(event.action)}</td>
                <td>${escapeHTML(event.ip)}</td>
                <td>${escapeHTML(new Date(event.createdAt).toLocaleString())}</td>
                <td>${escapeHTML(JSON.stringify(event.details || {}))}</td>
            </tr>
        `).join("")
        : `<tr><td colspan="5" class="empty-row">No recent security events.</td></tr>`;
}

// OLD RENDER MESSAGES - REPLACED BY ENQUIRY MANAGEMENT

// REFRESH

function refreshDashboard() {
    updateStatistics();

    if (currentPage === "dashboard") renderDashboard();
    if (["pending", "approved", "rejected", "all"].includes(currentPage)) {
        renderProperties();
    }
    if (currentPage === "inspections") {
        loadInspections();
    }
    if (currentPage === "messages") {
        loadEnquiries();
    }
    if (currentPage === "notifications") {
        loadNotifications();
    }
    if (currentPage === "operations") {
        loadSystemHealth();
        loadSecurityEvents();
    }
}

// MOBILE SIDEBAR

$("mobileMenu").addEventListener("click", () => {
    $("sidebar").classList.toggle("open");
});

document.addEventListener("click", event => {
    if (
        window.innerWidth <= 768 &&
        !$("sidebar").contains(event.target) &&
        !$("mobileMenu").contains(event.target)
    ) {
        $("sidebar").classList.remove("open");
    }
});

// SIGN OUT

$("logoutBtn").addEventListener("click", async () => {
    await fetchAdminCsrfToken();

    const headers = {
        "Content-Type": "application/json",
    };
    if (adminCsrfToken) {
        headers["x-csrf-token"] = adminCsrfToken;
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

// INITIALISE DASHBOARD

// Inspection filter event listeners
$("inspectionStatusFilter").addEventListener("change", () => {
    inspectionFilters.status = $("inspectionStatusFilter").value;
    inspectionPage = 1;
    loadInspections();
});

$("inspectionSearch").addEventListener("input", () => {
    inspectionFilters.search = $("inspectionSearch").value.trim();
    inspectionPage = 1;
    loadInspections();
});

$("inspectionRefreshBtn").addEventListener("click", () => {
    inspectionPage = 1;
    loadInspections();
});

$("inspectionPrevBtn").addEventListener("click", () => {
    if (inspectionPage > 1) {
        inspectionPage--;
        loadInspections();
    }
});

$("inspectionNextBtn").addEventListener("click", () => {
    if (inspectionPage < inspectionTotalPages) {
        inspectionPage++;
        loadInspections();
    }
});

// Enquiry filter event listeners
$("enquiryStatusFilter").addEventListener("change", () => {
    enquiryFilters.status = $("enquiryStatusFilter").value;
    enquiryPage = 1;
    loadEnquiries();
});

$("enquiryCategoryFilter").addEventListener("change", () => {
    enquiryFilters.category = $("enquiryCategoryFilter").value;
    enquiryPage = 1;
    loadEnquiries();
});

$("enquiryPriorityFilter").addEventListener("change", () => {
    enquiryFilters.priority = $("enquiryPriorityFilter").value;
    enquiryPage = 1;
    loadEnquiries();
});

$("enquirySearch").addEventListener("input", () => {
    enquiryFilters.search = $("enquirySearch").value.trim();
    enquiryPage = 1;
    loadEnquiries();
});

$("enquiryRefreshBtn").addEventListener("click", () => {
    enquiryPage = 1;
    loadEnquiries();
});

$("enquiryPrevBtn").addEventListener("click", () => {
    if (enquiryPage > 1) {
        enquiryPage--;
        loadEnquiries();
    }
});

$("enquiryNextBtn").addEventListener("click", () => {
    if (enquiryPage < enquiryTotalPages) {
        enquiryPage++;
        loadEnquiries();
    }
});

// Notification filter event listeners
$("notifStatusFilter").addEventListener("change", () => {
    notificationFilters.status = $("notifStatusFilter").value;
    notificationPage = 1;
    loadNotifications();
});

$("notifEventFilter").addEventListener("change", () => {
    notificationFilters.eventType = $("notifEventFilter").value;
    notificationPage = 1;
    loadNotifications();
});

$("notifSearch").addEventListener("input", () => {
    notificationFilters.search = $("notifSearch").value.trim();
    notificationPage = 1;
    loadNotifications();
});

$("notifRefreshBtn").addEventListener("click", () => {
    notificationPage = 1;
    loadNotifications();
});

$("notifPrevBtn").addEventListener("click", () => {
    if (notificationPage > 1) {
        notificationPage--;
        loadNotifications();
    }
});

$("notifNextBtn").addEventListener("click", () => {
    if (notificationPage < notificationTotalPages) {
        notificationPage++;
        loadNotifications();
    }
});

$("opRefreshHealthBtn").addEventListener("click", () => {
    loadSystemHealth();
    loadSecurityEvents();
});

(async function init() {
    const authenticated = await checkAdminSession();
    if (!authenticated) return;

    await fetchAdminCsrfToken();
    await loadListings();
})();
