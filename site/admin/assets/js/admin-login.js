"use strict";

/* =========================================
   APEX PROPERTIES - ADMIN LOGIN
   Authentication implemented in Phase 03.
========================================= */

const loginForm = document.getElementById("adminLoginForm");
const loginButton = document.getElementById("adminLoginButton");
const buttonText = document.getElementById("adminLoginButtonText");
const message = document.getElementById("loginMessage");

let csrfToken = null;

function showMessage(text, type = "error") {
    message.textContent = text;
    message.className = `message ${type}`;
    message.style.display = "block";
}

/**
 * Fetch a CSRF token from the session endpoint.
 * The CSRF token is required for state-changing requests.
 */
async function fetchCsrfToken() {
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
            csrfToken = data.csrfToken || null;
        }
    } catch {
        // CSRF token fetch failed; login will fail with 403 if token is required
    }
}

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    message.style.display = "none";

    const email = document.getElementById("adminEmail").value.trim();
    const password = document.getElementById("adminPassword").value;

    if (!email || !password) {
        showMessage("Please enter your email and password.");
        return;
    }

    // Ensure we have a CSRF token
    await fetchCsrfToken();

    loginButton.disabled = true;
    buttonText.textContent = "Signing in...";

    try {
        // Endpoint: POST /api/admin/login
        const headers = {
            "Content-Type": "application/json",
        };
        if (csrfToken) {
            headers["x-csrf-token"] = csrfToken;
        }

        const response = await fetch("/api/admin/login", {
            method: "POST",
            headers: headers,
            credentials: "include",
            body: JSON.stringify({ email, password })
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Invalid email or password.");
        }

        showMessage("Login successful! Redirecting...", "success");

        setTimeout(() => {
            window.location.href = "index.html";
        }, 800);

    } catch (error) {
        showMessage(error.message || "Unable to sign in. Please try again.");

        loginButton.disabled = false;
        buttonText.textContent = "Sign In";
    }
});

// Initialize CSRF token on page load
fetchCsrfToken();
