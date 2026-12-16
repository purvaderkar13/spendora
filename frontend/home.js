// The homepage: the phone menu, the swipeable cards, the goals, the savings
// calculator and the demo buttons. info.html uses this file for its menu.

// ---------- Phone menu ----------

// home.css uses --menu (0 = closed, 1 = open) to fade and scale the menu.
const menuSpring = makeSpring(0, (value) => {
  get("site-nav").style.setProperty("--menu", value);
  get("site-nav").classList.toggle("visible", value > 0);
});

const menuIsOpen = () => get("site-nav").classList.contains("open");

// This can be called at any time, even while the menu is still moving.
function setMenu(open) {
  if (open === menuIsOpen()) return;
  get("site-nav").classList.toggle("open", open);
  get("nav-toggle").setAttribute("aria-expanded", open);
  menuSpring.moveTo(open ? 1 : 0, { response: 0.3 });
}

get("nav-toggle").addEventListener("click", () => setMenu(!menuIsOpen()));
get("site-nav").addEventListener("click", () => setMenu(false));
document.addEventListener("pointerdown", (event) => {
  if (!event.target.closest(".site-header")) setMenu(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menuIsOpen()) {
    setMenu(false);
    get("nav-toggle").focus();
  }
});

// ---------- Swipeable cards in the phone ----------

// Past the first or last card, the cards follow the finger less and less, like a rubber band.
const STRETCH = 0.55;
const addStretch = (distance) => 1 - 1 / (distance * STRETCH + 1);
const removeStretch = (stretched) => (1 / (1 - stretched) - 1) / STRETCH;

function setUpCards() {
  const area = get("phone-window");
  const track = get("phone-track");
  const dots = [...get("phone-dots").children];
  const last = dots.length - 1;
  let current = 0;
  let drag = null;

  // Positions are counted in cards: 0 is the first card, 1.5 is halfway from the second to the third.
  const spring = makeSpring(0, (position) => {
    track.style.transform = `translateX(${position * -100}%)`;
  });

  function withEdges(position, change) {
    if (position < 0) return -change(-position);
    if (position > last) return last + change(position - last);
    return position;
  }

  function showCard(index, options) {
    current = index;
    dots.forEach((dot, number) => dot.setAttribute("aria-current", number === index));
    spring.moveTo(index, options);
  }

  area.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = {
      x: event.clientX,
      start: withEdges(spring.getValue(), removeStretch),
      card: current,
      // Moving cards are caught immediately. Still cards wait for a clear sideways movement.
      active: spring.isMoving(),
      points: [{ x: event.clientX, time: event.timeStamp }],
    };
    spring.stop();
    area.setPointerCapture(event.pointerId);
  });

  area.addEventListener("pointermove", (event) => {
    if (!drag || !event.isPrimary) return;
    drag.points.push({ x: event.clientX, time: event.timeStamp });
    if (!drag.active) {
      const moved = event.clientX - drag.x;
      if (Math.abs(moved) < 10) return;
      drag.active = true;
      drag.x += Math.sign(moved) * 10; // so the card does not jump by 10 pixels
    }
    area.classList.add("dragging");
    const position = drag.start - (event.clientX - drag.x) / track.clientWidth;
    spring.set(withEdges(position, addStretch));
  });

  function release(event, cancelled) {
    if (!drag || !event.isPrimary) return;
    const { points, card, active } = drag;
    drag = null;
    area.classList.remove("dragging");

    // Cards per second. Moving the finger left goes forward, so the sign is turned around.
    const speed = active && !cancelled ? -fingerSpeed(points, event.timeStamp) / track.clientWidth : 0;

    // Where would the card coast to at this speed? Go to the card nearest to that place,
    // but never more than one card away.
    const landing = Math.round(spring.getValue() + speed * 0.5);
    const index = Math.min(Math.max(landing, card - 1, 0), card + 1, last);
    showCard(index, { damping: Math.abs(speed) > 0.5 ? 0.8 : 1, startVelocity: speed });
  }
  area.addEventListener("pointerup", (event) => release(event, false));
  area.addEventListener("pointercancel", (event) => release(event, true));

  dots.forEach((dot, index) => dot.addEventListener("click", () => showCard(index)));
  showCard(0);
}

// ---------- Goals and the savings calculator ----------

function setUpSavings() {
  const goals = [...get("dreams").children];
  let chosen = goals[3];

  function show() {
    const daily = Number(get("daily").value);
    get("save-day").textContent = money(daily);
    get("save-week").textContent = money(daily * 7);
    get("save-month").textContent = money(daily * 30);
    get("save-year").textContent = money(daily * 365);
    get("daily").setAttribute("aria-valuetext", money(daily));

    const { name, price } = chosen.dataset;
    const days = Math.ceil(price / daily);
    get("dream-result").textContent =
      `${name}, ${money(Number(price))}: ${days} ${days === 1 ? "day" : "days"} at ${money(daily)} a day`;
    for (const goal of goals) goal.setAttribute("aria-pressed", goal === chosen);
  }

  for (const goal of goals) {
    goal.setAttribute("aria-label", goal.dataset.name);
    goal.addEventListener("click", () => {
      chosen = goal;
      show();
    });
  }
  get("daily").addEventListener("input", show);
  show();
}

// info.html has no cards or calculator.
if (get("phone-track")) {
  setUpCards();
  setUpSavings();
}
setUpExplore();

// ---------- People who are already signed in ----------

api("me").then(({ user, demo_only }) => {
  if (demo_only) { // the public website has no accounts
    get("login-link").hidden = true;
    for (const link of document.querySelectorAll(".start-link")) link.href = "app.html";
    return;
  }
  if (!user || user.is_demo) return;
  get("login-link").hidden = true;
  for (const link of document.querySelectorAll(".start-link")) {
    link.href = "app.html";
    link.textContent = "Open Dashboard";
  }
}).catch(() => {}); // the homepage still works without this
