// The charts. They are drawn with plain HTML and SVG, without a chart library.

// ---------- Donut ----------

// categories looks like [{ name, total, percent }]. onSelect receives a category name.
function showDonut(container, categories, total, onSelect) {
  if (categories.length === 0) {
    container.replaceChildren(makeEmpty("No expenses this month. Add one to see where your money goes."));
    return;
  }
  const radius = 70;
  const around = 2 * Math.PI * radius; // the length of the whole ring
  const gap = categories.length > 1 ? 3 : 0;

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 180 180");
  svg.setAttribute("aria-hidden", "true"); // the list beside it has the same information
  let start = 0;
  for (const item of categories) {
    const length = (item.total / total) * around;
    const slice = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    slice.setAttribute("class", `cat-${categoryKey(item.name)}`);
    slice.setAttribute("cx", 90);
    slice.setAttribute("cy", 90);
    slice.setAttribute("r", radius);
    // Each slice is one long dash, moved to where the last slice ended.
    slice.setAttribute("stroke-dasharray", `${Math.max(length - gap, 1)} ${around}`);
    slice.setAttribute("stroke-dashoffset", -start);
    slice.addEventListener("click", () => onSelect(item.name));
    addTooltip(slice, `${item.name}: ${money(item.total)} (${percentText(item.percent)})`);
    svg.append(slice);
    start += length;
  }

  const ring = make("div", "", "donut-ring");
  const middle = make("p", "", "donut-middle");
  middle.append(make("strong", money(total)), make("span", "Total Spent"));
  ring.append(svg, middle);

  const list = make("ul", "", "donut-list");
  for (const item of categories) {
    const button = make("button", "", "row-button");
    button.type = "button";
    button.append(makeCategoryLabel(item.name), make("span", percentText(item.percent), "muted"),
      make("strong", money(item.total)));
    button.addEventListener("click", () => onSelect(item.name));
    const row = make("li");
    row.append(button);
    list.append(row);
  }
  const layout = make("div", "", "donut-layout");
  layout.append(ring, list);
  container.replaceChildren(layout);
}

// ---------- Horizontal bars ----------

// rows looks like [{ name, total, key, note }]. The largest row fills the width.
function showBars(container, rows, onSelect = null) {
  const largest = Math.max(...rows.map((row) => row.total));
  if (!(largest > 0)) {
    container.replaceChildren(makeEmpty("There is nothing to show for this month yet."));
    return;
  }
  container.replaceChildren(...rows.map((row) => {
    const line = make(onSelect ? "button" : "div", "", onSelect ? "bar-row row-button" : "bar-row");
    if (onSelect) {
      line.type = "button";
      line.addEventListener("click", () => onSelect(row.name));
    }
    const bar = make("span", "", `bar cat-${row.key}`);
    bar.style.width = `${(row.total / largest) * 100}%`;
    line.append(make("span", row.name), make("strong", `${money(row.total)}${row.note ? ` · ${row.note}` : ""}`), bar);
    return line;
  }));
}

// ---------- Six-month chart ----------

const MEASURES = { spent: "Spending", saved: "Savings", allowance: "Allowance" };
const hiddenMeasures = new Set(); // measures the person has switched off

// Find a round number for the top of the chart, such as 10,000 for 8,099.
function roundTop(number) {
  if (number <= 0) return 100;
  const size = 10 ** Math.floor(Math.log10(number));
  return [1, 2, 4, 5, 8, 10].find((step) => step * size >= number) * size;
}

function showTrend(container, trend) {
  const toggles = make("div", "", "trend-toggles");
  for (const [key, label] of Object.entries(MEASURES)) {
    const box = make("input");
    box.type = "checkbox";
    box.checked = !hiddenMeasures.has(key);
    box.addEventListener("change", () => {
      if (box.checked) hiddenMeasures.delete(key);
      else hiddenMeasures.add(key);
      drawTrend(chart, trend);
    });
    const toggle = make("label");
    toggle.append(box, make("span", "", `swatch measure-${key}`), label);
    toggles.append(toggle);
  }
  const chart = make("div", "", "trend-chart");
  drawTrend(chart, trend);
  container.replaceChildren(toggles, chart);
}

function drawTrend(chart, trend) {
  const measures = Object.keys(MEASURES).filter((key) => !hiddenMeasures.has(key));
  const top = roundTop(Math.max(0, ...trend.flatMap((item) => measures.map((key) => item[key]))));

  const lines = make("div", "", "trend-lines");
  for (const part of [1, 0.5, 0]) {
    const line = make("span", money(top * part));
    line.style.bottom = `${part * 100}%`;
    lines.append(line);
  }

  const groups = trend.map((item) => {
    const group = make("button", "", "trend-group");
    group.type = "button";
    if (item.month === data.month) group.setAttribute("aria-current", "true");
    const bars = make("span", "", "trend-bars");
    for (const key of measures) {
      const bar = make("span", "", `measure-${key}`);
      bar.style.height = `${Math.max((item[key] / top) * 100, 0)}%`;
      bars.append(bar);
    }
    group.append(bars, make("span", shortMonth(item.month), "trend-month"));
    if (item.lowest) group.append(make("span", "Lowest", "lowest"));

    const details = Object.entries(MEASURES).map(([key, label]) => `${label}: ${money(item[key])}`).join("\n");
    const note = item.lowest ? "\nLowest spending" : item.finished ? "" : "\nStill in progress";
    addTooltip(group, `${readableMonth(item.month)}\n${details}${note}`);
    group.setAttribute("aria-label", `${readableMonth(item.month)}. ${details}${note}`);
    group.addEventListener("click", () => {
      hideTooltip();
      loadData(item.month);
    });
    return group;
  });
  const plot = make("div", "", "trend-groups");
  plot.append(...groups);
  chart.replaceChildren(lines, plot);
}
