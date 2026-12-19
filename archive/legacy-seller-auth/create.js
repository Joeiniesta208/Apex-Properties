
const registerForm = document.getElementById("registerForm");
const registerButton = document.getElementById("registerButton");
const buttonText = document.getElementById("buttonText");
const message = document.getElementById("message");

// SHOW AND HIDE PASSWORDS

document.querySelectorAll(".toggle-password").forEach(button => {
    button.addEventListener("click", () => {
        const target = document.getElementById(button.dataset.target);

        const isPassword = target.type === "password";

        target.type = isPassword ? "text" : "password";
        button.textContent = isPassword ? "Hide" : "Show";
    });
});

// DISPLAY MESSAGE

function showMessage(text, type = "error") {
    message.textContent = text;
    message.className = `message ${type}`;
    message.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// FORM SUBMISSION

registerForm.addEventListener("submit", async event => {
    event.preventDefault();

    const fullName = document.getElementById("fullName").value.trim();
    const email = document.getElementById("email").value.trim().toLowerCase();
    const phone = document.getElementById("phone").value.trim();
    const address = document.getElementById("address").value.trim();
    const state = document.getElementById("state").value;
    const lga = document.getElementById("lga").value.trim();

    const password = document.getElementById("password").value;
    const confirmPassword = document.getElementById("confirmPassword").value;
    const terms = document.getElementById("terms").checked;

    // REQUIRED INFORMATION

    if (!fullName || !email || !phone || !address ||
        !state || !lga || !password || !confirmPassword) {
        showMessage("Please complete all required fields.");
        return;
    }

    // EMAIL VALIDATION

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(email)) {
        showMessage("Please enter a valid email address.");
        return;
    }

    // PASSWORD VALIDATION

    const passwordPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

    if (!passwordPattern.test(password)) {
        showMessage(
            "Password must contain at least 8 characters, an uppercase letter, a lowercase letter and a number."
        );
        return;
    }

    // CONFIRM PASSWORD

    if (password !== confirmPassword) {
        showMessage("Your passwords do not match.");
        return;
    }

    // TERMS VALIDATION

    if (!terms) {
        showMessage("Please agree to the Terms and Conditions.");
        return;
    }

    registerButton.disabled = true;
    buttonText.textContent = "Creating Your Account...";

    try {
        const response = await fetch("/api/seller/register", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                fullName,
                email,
                phone,
                address,
                state,
                lga,
                password
            })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Account registration failed."
            );
        }

        showMessage(
            "Your seller account has been created successfully! Redirecting to login...",
            "success"
        );

        registerForm.reset();

        setTimeout(() => {
            window.location.href = "login.html";
        }, 1800);

    } catch (error) {
        showMessage(
            error.message || "Something went wrong. Please try again."
        );

        registerButton.disabled = false;
        buttonText.textContent = "Create Seller Account";
    }
});
