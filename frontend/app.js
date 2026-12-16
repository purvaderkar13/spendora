// Runs the dashboard: loads the data, switches pages, and handles the menus.
// The other files each draw one page from the shared "data" object.

let data = null;     // everything the server calculated for the selected month
let currentPage = "overview";
let requestNumber = 0;

// month: true means the page follows the month selector.
const PAGES = {
  overview: { title: "Overview", show: showOverview, month: true },
  transactions: { title: "Transactions", show: showTransactions },
  budgets: { title: "Budgets", show: showBudgets, month: true },
  goals: { title: "Savings Goals", show: showGoals },
  analytics: { title: "Analytics", show: showAnalytics, month: true },
  comparison: { title: "Monthly Comparison", show: showComparison },
  moneymate: { title: "MoneyMate", show: showMoneyMate },
  lending: { title: "Money Lent", show: showLoans },
  settings: { title: "Settings", show: showSettings },
};

// ---------- Loading ----------

// No login is needed. A visitor who is not signed in gets their own copy of the demo data.
async function loadState(path) {
  try {
    return await api(path);
  } catch (error) {
    if (error.status !== 401) throw error;
    await api("demo", "POST");
    return api(path);
  }
}

async function loadData(month = data?.month) {
  const thisRequest = ++requestNumber;
  document.body.classList.add("busy");
  try {
    const result = await loadState(month ? `state?month=${month}` : "state");
    if (thisRequest !== requestNumber) return; // a newer request has started
    data = result;
    get("load-error").hidden = true;
    showFrame();
    showPage();
  } catch (error) {
    if (data) {
      showMessage(error.message, true);
      get("month").value = data.month;
    } else {
      get("load-error").hidden = false;
      get("load-error").replaceChildren(make("p", error.message), makeButton("Try Again", "primary", () => loadData()));
    }
  } finally {
    get("loading").hidden = true;
    if (thisRequest === requestNumber) document.body.classList.remove("busy");
  }
}

// Call this after a change is saved. Every total and chart is then up to date.
async function refresh(message) {
  await loadData();
  showMessage(message);
  // If the button that was used no longer exists, move keyboard focus to the title.
  setTimeout(() => {
    if (document.activeElement === document.body) get("page-title").focus({ preventScroll: true });
  });
}

// Everything around the page: names, months and notifications.
function showFrame() {
  const { user, months, month, notices } = data;
  for (const avatar of document.querySelectorAll(".avatar")) avatar.textContent = user.name[0].toUpperCase();
  document.querySelector(".profile-name").textContent = user.name;
  get("demo-bar").hidden = !user.is_demo;

  get("month").replaceChildren(...months.map((name) => new Option(readableMonth(name), name)));
  get("month").value = month;

  get("notice-count").textContent = notices.length || "";
  get("notice-button").setAttribute("aria-label", `Notifications: ${notices.length}`);
  const items = notices.map((notice) => {
    const link = make("a", notice.text);
    link.href = `#${notice.page}`;
    link.addEventListener("click", () => setNotices(false));
    return link;
  });
  get("notice-list").replaceChildren(make("h2", "Notifications"),
    ...(items.length ? items : [make("p", "You are all caught up.", "muted")]));
}

// ---------- Pages ----------

function showPage() {
  const page = PAGES[currentPage];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good Morning" : hour < 17 ? "Good Afternoon" : "Good Evening";
  const isOverview = currentPage === "overview";
  get("page-title").textContent = isOverview ? `${greeting}, ${data.user.name.split(" ")[0]}!` : page.title;
  get("page-note").textContent = isOverview ? "Here’s how your money is looking this month." : "";
  document.title = `${page.title} | Spendora`;
  get("month-field").hidden = !page.month;

  for (const name of Object.keys(PAGES)) get(`page-${name}`).hidden = name !== currentPage;
  for (const link of document.querySelectorAll("#side-links a, #bottom-nav a")) {
    if (link.hash === `#${currentPage}`) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  page.show();
}

function readAddress() {
  const name = location.hash.slice(1);
  return PAGES[name] ? name : "overview";
}

window.addEventListener("hashchange", () => {
  const name = location.hash.slice(1);
  if (!PAGES[name] && name) return; // such as "Skip to Content"
  currentPage = readAddress();
  setSidebar(false);
  hideTooltip();
  if (!data) return;
  showPage();
  window.scrollTo({ top: 0, behavior: "instant" });
  get("page-title").focus({ preventScroll: true });
  if (!reducedMotion()) {
    get(`page-${currentPage}`).animate(
      [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }],
      { duration: 220, easing: "ease-out" });
  }
});

get("month").addEventListener("change", () => loadData(get("month").value));

// ---------- Sidebar and notifications ----------

const wideWindow = matchMedia("(min-width: 1101px)"); // the sidebar is then a normal column
let sidebarIsOpen = false;
let sidebarOpener = null;

// 0 = closed, 1 = open. app.css uses it as --shown to slide the sidebar.
const sidebarSpring = makeSpring(0, (value) => {
  const shown = Math.min(Math.max(value, 0), 1);
  get("sidebar").style.setProperty("--shown", shown);
  get("sidebar").classList.toggle("shown", shown > 0 || sidebarIsOpen);
  get("scrim").style.opacity = shown;
  get("scrim").hidden = shown === 0;
});

// This can be called at any time, even while the sidebar is still moving.
function setSidebar(open, opener = null, startVelocity = undefined) {
  const changed = open !== sidebarIsOpen;
  sidebarIsOpen = open;
  if (open) get("sidebar").classList.add("shown"); // it must be visible before it can get focus
  sidebarSpring.moveTo(open ? 1 : 0, { response: 0.3, startVelocity });
  if (!changed) return;
  get("scrim").classList.toggle("leaving", !open);
  get("open-sidebar").setAttribute("aria-expanded", open);
  get("more-button").setAttribute("aria-expanded", open);
  document.querySelector(".app-main").inert = open; // keep the keyboard inside the menu
  get("bottom-nav").inert = open;
  if (open) {
    sidebarOpener = opener ?? sidebarOpener;
    get("close-sidebar").focus({ preventScroll: true });
  } else {
    sidebarOpener?.focus();
  }
}
get("open-sidebar").addEventListener("click", (event) => setSidebar(true, event.currentTarget));
get("more-button").addEventListener("click", (event) => setSidebar(true, event.currentTarget));
get("close-sidebar").addEventListener("click", () => setSidebar(false));
get("scrim").addEventListener("click", () => setSidebar(false));
get("side-links").addEventListener("click", () => setSidebar(false)); // also when the page is already open
wideWindow.addEventListener("change", () => {
  setSidebar(false);
  sidebarSpring.set(0); // no sliding while the layout changes
});

// Drag the open sidebar to the left to close it.
function setUpSidebarDrag() {
  const sidebar = get("sidebar");
  let drag = null;
  let justDragged = false;

  sidebar.addEventListener("pointerdown", (event) => {
    const visible = sidebarIsOpen || sidebarSpring.isMoving();
    if (wideWindow.matches || !visible || !event.isPrimary || event.button !== 0) return;
    drag = { x: event.clientX, start: 0, active: false, points: [{ x: event.clientX, time: event.timeStamp }] };
    sidebarSpring.stop();
    drag.start = sidebarSpring.getValue();
    // On tablets, the narrow column stays. Only the part beside it moves.
    drag.width = sidebar.offsetWidth - (innerWidth > 700 ? 76 : 0);
  });

  sidebar.addEventListener("pointermove", (event) => {
    if (!drag || !event.isPrimary) return;
    drag.points.push({ x: event.clientX, time: event.timeStamp });
    if (!drag.active) {
      const moved = event.clientX - drag.x;
      if (Math.abs(moved) < 10) return; // probably a tap on a link
      drag.active = true;
      drag.x += Math.sign(moved) * 10;
      sidebar.setPointerCapture(event.pointerId);
    }
    // Stay just above 0, so the sidebar is not removed while a finger holds it.
    const position = drag.start + (event.clientX - drag.x) / drag.width;
    sidebarSpring.set(Math.min(Math.max(position, 0.001), 1));
  });

  function release(event) {
    if (!drag || !event.isPrimary) return;
    const { active, points, width } = drag;
    drag = null;
    if (!active || event.type === "pointercancel") {
      setSidebar(sidebarIsOpen);
      return;
    }
    const speed = fingerSpeed(points, event.timeStamp) / width;
    setSidebar(sidebarSpring.getValue() + speed * 0.5 > 0.5, null, speed);
    justDragged = true;
    setTimeout(() => { justDragged = false; });
  }
  // The window also hears a release outside the sidebar.
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);

  // Letting go after a drag must not open the link under the finger.
  sidebar.addEventListener("click", (event) => {
    if (!justDragged) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  sidebar.addEventListener("dragstart", (event) => event.preventDefault());
}
setUpSidebarDrag();

function setNotices(open) {
  get("notice-list").hidden = !open;
  get("notice-button").setAttribute("aria-expanded", open);
}
get("notice-button").addEventListener("click", () => setNotices(get("notice-list").hidden));
document.addEventListener("click", (event) => {
  if (!event.target.closest(".notices")) setNotices(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  setSidebar(false);
  if (!get("notice-list").hidden) {
    setNotices(false);
    get("notice-button").focus();
  }
});

get("logout").addEventListener("click", async () => {
  try {
    await api("logout", "POST");
    location.href = "index.html";
  } catch (error) {
    showMessage(error.message, true);
  }
});

// ---------- Buttons that appear on several pages ----------

const ACTIONS = {
  expense: () => openTransactionForm("expense"),
  income: () => openTransactionForm("income"),
  goal: () => openGoalForm(),
  import: () => openImportForm(),
};
for (const button of document.querySelectorAll("[data-action]")) {
  button.addEventListener("click", () => {
    if (data) ACTIONS[button.dataset.action]();
  });
}

currentPage = readAddress();
loadData();

// The public website has no accounts, so don't offer to create one.
api("me").then(({ demo_only }) => {
  document.querySelector("#demo-bar a").hidden = demo_only;
}).catch(() => {});
