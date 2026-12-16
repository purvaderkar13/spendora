// The Overview page.

function showOverview() {
  const { plan, income, used_percent: used } = data;
  get("start-card").hidden = plan.month !== null;

  showNumber(get("allowance"), plan.allowance);
  get("allowance-note").textContent = income ? `Plus ${money(income)} extra income` : "For this month";
  showNumber(get("spent"), data.spent);
  get("spent-note").textContent = used === null ? "Set an allowance to compare" : `${percentText(used)} of your money`;
  showNumber(get("available"), data.available);
  get("available-note").textContent = data.available < 0 ? "You have spent more than you have"
    : data.days_left ? `${data.days_left} ${data.days_left === 1 ? "day" : "days"} left this month` : "Left at the end of the month";
  showNumber(get("saved"), data.savings_total);
  get("saved-note").textContent = `${money(data.savings_month)} added this month`;

  showSafeToSpend();
  showDonut(get("donut"), data.by_category, data.spent, (category) => openTransactions({ category }));
  showInsights(get("overview-insights"), 2); // Analytics shows them all

  const budgets = data.budgets.filter((item) => !item.saving).slice(0, 5);
  get("overview-budgets").replaceChildren(...(budgets.length ? budgets.map(makeBudgetSummary)
    : [makeEmpty("No category budgets yet. Select “Manage Budgets” to add some.")]));

  showTrend(get("page-overview").querySelector(".trend"), data.trend);
  const recent = data.transactions.slice(0, 5);
  get("recent").replaceChildren(recent.length ? makeTransactionTable(recent, false)
    : makeEmpty("No transactions yet. Select “Add Expense” to record your first one."));
}

function showSafeToSpend() {
  const safe = data.safe_to_spend;
  if (safe === null) {
    delete get("safe").dataset.value;
    get("safe").textContent = "—";
    get("safe-note").textContent = data.days_left
      ? "Set your monthly allowance to see this." : "Only shown for the current month.";
    return;
  }
  // Whole rupees are easier to remember. Round down, so it stays safe.
  const daily = safe >= 1 ? Math.floor(safe) : safe;
  showNumber(get("safe"), daily);
  get("safe-note").textContent = `Your suggested daily limit: ${money(data.available)} available ÷ ${data.days_left} `
    + `${data.days_left === 1 ? "day" : "days"}. Planned savings are not taken out.`;
}

function showInsights(list, limit = 10) {
  list.replaceChildren(...(data.insights.length ? data.insights.slice(0, limit).map((text) => make("li", text))
    : [make("li", "Add expenses to see insights about your spending.", "muted")]));
}

function makeBudgetSummary(item) {
  const row = make("div", "", "budget-row");
  const top = make("div", "", "budget-top");
  top.append(makeCategoryLabel(item.name), makeStatus(item));
  const details = make("p", "", "budget-details");
  details.append(make("span", `${money(item.spent)} of ${money(item.budget)}`),
    make("strong", item.remaining < 0 ? `${money(-item.remaining)} over` : `${money(item.remaining)} left`));
  row.append(top, makeMeter(item.percent, item.status, `${item.name} budget used`), details);
  return row;
}

function makeStatus(item) {
  const words = item.percent > 100 ? "Over Budget" : item.percent === 100 ? "Fully Used"
    : { good: "On Track", warning: "Getting Close", danger: "Near Limit" }[item.status];
  return make("span", `${words} · ${percentText(item.percent)}`, `status ${item.status}`);
}
