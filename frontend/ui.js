// Parts that several dashboard pages share: category labels, tables, progress bars,
// moving numbers, messages, pop-up forms and tooltips.

// ---------- Categories ----------

// Each category has an icon in icons.svg and a color in style.css.
const CATEGORY_KEYS = {
  "Food & Canteen": "food",
  "Travel & Transport": "transport",
  "Shopping": "shopping",
  "Entertainment": "entertainment",
  "College Supplies": "education",
  "Hostel & Accommodation": "housing",
  "Subscriptions": "subscriptions",
  "Income": "income",
  "Savings": "savings",
  "Emergency Fund": "shield",
};
const categoryKey = (name) => CATEGORY_KEYS[name] ?? "other"; // custom categories are gray

// An icon with its text label, so color is never the only clue.
function makeCategoryLabel(name) {
  const key = categoryKey(name);
  const label = make("span", "", `category-label cat-${key}`);
  const icon = make("span", "", "category-icon");
  icon.append(makeIcon(key));
  label.append(icon, make("span", name));
  return label;
}

// ---------- Tables ----------

// Make one table cell. On phones, the label appears beside the value.
function makeCell(content, className = "", label = "") {
  const cell = make("td", "", className);
  if (label) cell.dataset.label = label;
  cell.append(content); // content can be text or an element
  return cell;
}

function makeRow(...cells) {
  const row = make("tr");
  row.append(...cells);
  return row;
}

// ---------- Numbers and progress ----------

// status is "good", "warning" or "danger".
function makeMeter(percent, status, label) {
  const meter = make("div", "", `meter ${status}`);
  const width = Math.min(Math.max(percent, 0), 100);
  meter.setAttribute("role", "progressbar");
  meter.setAttribute("aria-label", label);
  meter.setAttribute("aria-valuenow", Math.round(width));
  meter.setAttribute("aria-valuetext", percentText(percent));
  const bar = make("span");
  bar.style.width = `${width}%`;
  meter.append(bar);
  return meter;
}

// Count quickly from the old number to the new one.
function showNumber(element, value) {
  const start = Number(element.dataset.value ?? 0);
  element.dataset.value = value;
  if (start === value || reducedMotion()) {
    element.textContent = money(value);
    return;
  }
  const startTime = performance.now();
  function step(now) {
    if (Number(element.dataset.value) !== value) return; // a newer number has replaced this one
    const progress = Math.min((now - startTime) / 500, 1);
    const eased = 1 - (1 - progress) ** 3; // fast first, then slower
    element.textContent = money(progress < 1 ? Math.round(start + (value - start) * eased) : value);
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
  // Background tabs pause animations, so make sure the final number always appears.
  setTimeout(() => {
    if (Number(element.dataset.value) === value) element.textContent = money(value);
  }, 600);
}

function makeStat(label, value, note, icon) {
  const card = make("div", "", "card stat");
  const heading = make("p", "", "stat-label");
  const iconBox = make("span", "", "stat-icon");
  iconBox.append(makeIcon(icon));
  heading.append(iconBox, label);
  card.append(heading, make("p", value, "stat-value"), make("p", note, "stat-note"));
  return card;
}

function makeEmpty(text) {
  return make("p", text, "empty");
}

// ---------- Short messages ----------

let toastTimer;
function showMessage(text, isProblem = false) {
  const toast = get("toast");
  toast.textContent = text;
  toast.className = isProblem ? "show problem" : "show";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.className = ""; }, 5000);
}

// ---------- Pop-up forms ----------

for (const button of document.querySelectorAll("[data-close]")) {
  button.addEventListener("click", () => button.closest("dialog").close());
}

// Each pop-up has a spring: 0 = gone, 1 = fully shown. app.css uses it as --shown.
const dialogSprings = new Map();
for (const dialog of document.querySelectorAll("dialog")) {
  dialogSprings.set(dialog, makeSpring(0, (value) => {
    dialog.style.setProperty("--shown", value);
    dialog.classList.toggle("visible", value > 0 || dialog.open);
    // One dark layer is shared, because one pop-up can open while another is leaving.
    const darkness = Math.max(...[...dialogSprings.values()].map((spring) => spring.getValue()));
    get("dialog-scrim").style.opacity = darkness;
    get("dialog-scrim").hidden = darkness <= 0;
  }));
  // However it was closed (button, Escape or saving), the page is usable immediately.
  // Only the picture of the pop-up is still fading away.
  dialog.addEventListener("close", () => {
    dialog.inert = true;
    dialogSprings.get(dialog).moveTo(0, { response: 0.25 });
  });
}

function openDialog(name) {
  const dialog = get(`${name}-dialog`);
  const spring = dialogSprings.get(dialog);
  const button = document.activeElement.getBoundingClientRect();
  dialog.querySelector(".form-error").textContent = "";
  dialog.inert = false;
  dialog.classList.add("visible");
  dialog.showModal();
  if (spring.getValue() === 0) {
    // Grow from the direction of the button that was used.
    const x = button.left + button.width / 2 - (innerWidth - dialog.offsetWidth) / 2;
    const y = button.top + button.height / 2 - (innerHeight - dialog.offsetHeight) / 2;
    dialog.style.transformOrigin = `${x}px ${y}px`;
  }
  spring.moveTo(1, { response: 0.3 });
}

// Ask before anything is deleted. action runs only if the person agrees.
let confirmedAction = null;
function askToConfirm(text, buttonText, action) {
  confirmedAction = action;
  get("confirm-text").textContent = text;
  const button = get("confirm-form").querySelector("[type=submit]");
  button.textContent = buttonText;
  button.className = "danger-button";
  openDialog("confirm");
}
handleForm(get("confirm-form"), async () => {
  await confirmedAction();
  get("confirm-dialog").close();
});

// ---------- Tooltips ----------

// Show a small box beside an element on hover and on keyboard focus.
function addTooltip(element, text) {
  const show = () => {
    const tooltip = get("tooltip");
    tooltip.textContent = text;
    tooltip.hidden = false;
    const box = element.getBoundingClientRect();
    const left = box.left + box.width / 2 - tooltip.offsetWidth / 2;
    const right = document.documentElement.clientWidth - tooltip.offsetWidth - 8;
    tooltip.style.left = `${Math.max(8, Math.min(left, right))}px`;
    tooltip.style.top = `${Math.max(8, box.top - tooltip.offsetHeight - 8)}px`;
  };
  element.addEventListener("pointerenter", show);
  element.addEventListener("focus", show);
  element.addEventListener("pointerleave", hideTooltip);
  element.addEventListener("blur", hideTooltip);
}
function hideTooltip() {
  get("tooltip").hidden = true;
}
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") hideTooltip();
});
window.addEventListener("scroll", hideTooltip, { passive: true });
