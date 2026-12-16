// Light and dark theme. style.css holds the colors for each one.
// This file loads in the <head>, so the right theme is ready before anything is drawn.

const deviceTheme = matchMedia("(prefers-color-scheme: dark)");

// Use the saved choice. If there isn't one, follow the device.
function currentTheme() {
  const saved = readSaved("visionx-theme", "");
  if (saved === "light" || saved === "dark") return saved;
  return deviceTheme.matches ? "dark" : "light";
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  for (const button of document.querySelectorAll(".theme-switch")) {
    button.setAttribute("aria-checked", theme === "dark");
  }
}

applyTheme(currentTheme());
deviceTheme.addEventListener("change", () => applyTheme(currentTheme()));

// The switches don't exist until the rest of the page has loaded.
document.addEventListener("DOMContentLoaded", () => {
  applyTheme(currentTheme());
  for (const button of document.querySelectorAll(".theme-switch")) {
    button.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      save("visionx-theme", next);
      applyTheme(next);
    });
  }
});
