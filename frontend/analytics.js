// The Analytics and Monthly Comparison pages.

function showAnalytics() {
  const top = data.by_category[0];
  const lowest = data.trend.find((item) => item.lowest);
  get("analytics-stats").replaceChildren(
    makeStat("Highest Category", top?.name ?? "—", top ? `${money(top.total)}, ${percentText(top.percent)} of spending` : "No expenses yet", "trend"),
    makeStat("Lowest Spending Month", lowest ? readableMonth(lowest.month) : "—",
      lowest ? `${money(lowest.spent)}, of the finished months shown` : "Needs two finished months", "calendar"),
    makeStat("Average Daily Spending", money(data.daily_average), data.days_left ? "So far this month" : "For this month", "transactions"),
    makeStat("Allowance Used", data.used_percent === null ? "—" : percentText(data.used_percent),
      data.used_percent === null ? "Set an allowance first" : "Includes extra income", "wallet"),
  );

  showBars(get("category-bars"), data.by_category.map((item) => (
    { name: item.name, total: item.total, note: percentText(item.percent), key: categoryKey(item.name) }
  )), (category) => openTransactions({ category }));
  showTrend(get("page-analytics").querySelector(".trend"), data.trend);
  showBars(get("week-bars"), [
    { name: "Weekdays", total: data.week_split.weekday, key: "savings" },
    { name: "Weekends", total: data.week_split.weekend, key: "shield" },
  ]);
  showBars(get("needs"), data.needs.map((item) => (
    { name: item.name === "Need" ? "Needs" : item.name === "Want" ? "Wants" : item.name, total: item.total,
      note: percentText(item.percent), key: { Need: "savings", Want: "shield" }[item.name] ?? "other" }
  )));
  showInsights(get("analytics-insights"));
}

// ---------- Comparison ----------

function showComparison() {
  const [first, second] = [get("first-month"), get("second-month")];
  for (const [select, standard] of [[first, data.months[1]], [second, data.months[0]]]) {
    const chosen = select.value || standard;
    select.replaceChildren(...data.months.map((month) => new Option(readableMonth(month), month)));
    select.value = chosen;
  }
  loadComparison();
}

async function loadComparison() {
  const [first, second] = [get("first-month").value, get("second-month").value];
  try {
    const result = await api(`compare?first=${first}&second=${second}`);
    // Ignore an old answer if the months have changed since.
    if (first === get("first-month").value && second === get("second-month").value) drawComparison(result);
  } catch (error) {
    get("compare-insight").textContent = error.message;
    get("compare-results").replaceChildren();
  }
}
get("first-month").addEventListener("change", loadComparison);
get("second-month").addEventListener("change", loadComparison);

function drawComparison({ first, second, insight, categories }) {
  const unfinished = first.unfinished || second.unfinished;
  get("compare-insight").textContent = insight
    + (unfinished && first.month !== second.month ? " This month is still in progress, so its totals will change." : "");

  const cards = [first, second].map((side, index) => {
    const card = make("section", "", "card compare-card");
    const title = make("h2", "");
    title.append(make("span", "", `swatch compare-${index + 1}`), readableMonth(side.month));
    const list = make("dl");
    for (const [label, value] of [["Spent", money(side.spent)], ["Saved", money(side.saved)], ["Money Available", money(side.money_in)],
      ["Used", side.used_percent === null ? "—" : percentText(side.used_percent)], ["Expenses", side.count]]) {
      const item = make("div");
      item.append(make("dt", label), make("dd", value));
      list.append(item);
    }
    card.append(title, list);
    return card;
  });
  const pair = make("div", "", "grid two");
  pair.append(...cards);

  const table = make("section", "", "card");
  table.append(make("h2", "Category by Category"));
  const largest = Math.max(0, ...categories.flatMap((item) => [item.first, item.second]));
  if (!categories.length) table.append(makeEmpty("Neither month has any expenses."));
  for (const item of categories) {
    const row = make("div", "", "compare-row");
    const change = item.change === 0 ? "No change" : `${money(Math.abs(item.change))} ${item.change > 0 ? "more" : "less"}`;
    row.append(makeCategoryLabel(item.name), make("strong", change, item.change > 0 ? "more" : "less"));
    for (const [side, index] of [["first", 1], ["second", 2]]) {
      const line = make("div", "", "compare-line");
      const track = make("span", "", "compare-track");
      const bar = make("span", "", `bar compare-${index}`);
      bar.style.width = `${(item[side] / largest) * 100}%`;
      track.append(bar);
      const month = shortMonth(side === "first" ? first.month : second.month);
      line.append(make("span", month, "muted"), track, make("span", money(item[side])));
      row.append(line);
    }
    table.append(row);
  }
  get("compare-results").replaceChildren(pair, table);
}
