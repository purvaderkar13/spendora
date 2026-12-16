// Small tools that every page uses.

// Find an element on the page by its id.
const get = (id) => document.getElementById(id);

// Create an element. textContent shows people's text safely, never as HTML.
function make(tag, text = "", className = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

// name is the id of a shape in icons.svg.
function makeIcon(name) {
  // SVG elements need createElementNS instead of createElement.
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `icons.svg#${name}`);
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true"); // the text beside it already says the name
  svg.append(use);
  return svg;
}

function makeButton(text, className, onClick, icon = "") {
  const button = make("button", text, className);
  if (icon) button.prepend(makeIcon(icon));
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Numbers and dates ----------

// Whole rupees are shown without decimals: ₹1,250 but ₹1,250.50.
function money(amount) {
  const digits = Number.isInteger(amount) ? 0 : 2;
  return new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR", minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(amount);
}

// Computers can add 0.1 + 0.2 and get 0.30000000000000004. This removes the extra digits.
const roundMoney = (amount) => Math.round(amount * 100) / 100;
const percentText = (number) => `${Math.round(number * 10) / 10}%`;

// "2026-02-10" becomes "10 Feb 2026".
function readableDate(text) {
  return new Date(text).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

// "2026-02" becomes "February 2026".
function readableMonth(text) {
  return new Date(text).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

// "2026-02" becomes "Feb".
function shortMonth(text) {
  return new Date(text).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" });
}

// ---------- Talking to the server ----------

// Example: await api("goals", "POST", { name: "Trip" })
async function api(path, method = "GET", body = null) {
  const options = { method };
  if (body instanceof FormData) {
    options.body = body; // a file upload
  } else if (body) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(body);
  }

  let reply;
  try {
    reply = await fetch(`/api/${path}`, options);
  } catch {
    throw new Error("The server could not be reached. Please check that app.py is running.");
  }
  const result = await reply.json().catch(() => ({}));
  if (!reply.ok) {
    const error = new Error(result.error ?? "Something went wrong. Please try again.");
    error.status = reply.status;
    throw error;
  }
  return result;
}

// Send a form when it is submitted. Problems appear inside the form.
function handleForm(form, send) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault(); // stop the browser from reloading the page
    const problem = form.querySelector(".form-error");
    const button = form.querySelector("[type=submit]");
    problem.textContent = "";
    button.disabled = true;
    try {
      await send(Object.fromEntries(new FormData(form)));
    } catch (error) {
      problem.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}

// "Explore Dashboard" opens a private copy of the demo data. Buttons with data-open="budgets"
// do the same and go to that page. Someone who is signed in sees their own records.
function setUpExplore() {
  for (const button of document.querySelectorAll("#explore, [data-open]")) {
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await api("demo", "POST");
        location.href = `app.html#${button.dataset.open ?? "overview"}`;
      } catch (error) {
        get(button.dataset.error ?? "explore-error").textContent = error.message;
      } finally {
        button.disabled = false;
      }
    });
  }
}

// ---------- Saving in this browser ----------

// Used for the theme and the private Money Lent records. The saved names start with
// "visionx-", an earlier product name, so that records saved before still appear.
function readSaved(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback; // storage is blocked, or the saved text is damaged
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
