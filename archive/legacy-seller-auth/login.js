
const loginForm = document.getElementById("loginForm");
const loginButton = document.getElementById("loginButton");
const buttonText = document.getElementById("buttonText");
const message = document.getElementById("message");

const passwordInput = document.getElementById("password");
const togglePassword = document.getElementById("togglePassword");

// SHOW / HIDE PASSWORD

togglePassword.addEventListener("click", () => {
    const isPassword = passwordInput.type === "password";

    passwordInput.type = isPassword ? "text" : "password";
    togglePassword.textContent = isPassword ? "Hide" : "Show";
});

// DISPLAY MESSAGE

function showMessage(text, type = "error") {
    message.textContent = text;
    message.className = `message ${type}`;
}

// LOGIN FUNCTION

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = document.getElementById("email").value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
        showMessage("Please enter your email and password.");
        return;
    }

    loginButton.disabled = true;
    buttonText.textContent = "Signing you in...";

    message.style.display = "none";

    try {
        const response = await fetch("/api/seller/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            credentials: "include",
            body: JSON.stringify({
                email,
                password,
                remember: document.getElementById("remember").checked
            })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Invalid email or password."
            );
        }

        showMessage("Login successful! Redirecting...", "success");

        setTimeout(() => {
            window.location.href = "list-your-property.html";
        }, 800);

    } catch (error) {
        showMessage(
            error.message || "Unable to login. Please try again."
        );

        loginButton.disabled = false;
        buttonText.textContent = "Sign In to Your Account";
    }
});
