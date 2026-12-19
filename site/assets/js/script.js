
const menuToggle = document.getElementById("menuToggle");
const mobileMenu = document.getElementById("mobileMenu");
const menuOverlay = document.getElementById("menuOverlay");
const closeMenu = document.getElementById("closeMenu");

function openMenu() {
    mobileMenu.classList.add("open");
    menuOverlay.classList.add("show");
    menuToggle.setAttribute("aria-expanded", "true");
    document.body.style.overflow = "hidden";
}

function closeMobileMenu() {
    mobileMenu.classList.remove("open");
    menuOverlay.classList.remove("show");
    menuToggle.setAttribute("aria-expanded", "false");
    document.body.style.overflow = "";
}

menuToggle.addEventListener("click", openMenu);
closeMenu.addEventListener("click", closeMobileMenu);
menuOverlay.addEventListener("click", closeMobileMenu);

document.querySelectorAll(".mobile-nav a").forEach(link => {
    link.addEventListener("click", closeMobileMenu);
});

// Close menu with Escape key
document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeMobileMenu();
});
