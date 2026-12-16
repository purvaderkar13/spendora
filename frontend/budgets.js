// The Budgets page. All amounts are typed into one form and saved together.

function showBudgets() {
  const { plan } = data;
  get("budget-stats").replaceChildren(
    makeStat("Allowance", money(plan.allowance), data.income ? `Plus ${money(data.income)} income` : "For this month", "wallet"),
    makeStat("Allocated", money(plan.allocated), "Given to categories", "budgets"),
    makeStat("Spent", money(data.spent), "Recorded expenses", "transactions"),
    makeStat("Available", money(data.available), "Not spent yet", "savings"),
    makeStat("Unallocated", money(plan.unallocated), plan.unallocated < 0 ? "Allocated too much" : "Not given to a category", "other"),
  );

  get("budget-heading").textContent = `Budget for ${readableMonth(data.month)}`;
  get("budget-source").textContent = plan.month === null ? "Enter your allowance, then share it between categories."
    : plan.month === data.month ? "This plan also continues into later months, until you change it."
      : `Continued from ${readableMonth(plan.month)}. Saving creates a separate plan from this month onwards.`;

  get("allowance-input").value = plan.month === null ? "" : plan.allowance;
  const budgets = new Map(data.budgets.map((item) => [item.name, item]));
  const spending = data.categories.map((name) => makeBudgetField(name, budgets.get(name)));
  const saving = data.saving_budgets.map((name) => makeBudgetField(name, budgets.get(name), true));
  get("budget-rows").replaceChildren(...spending);
  get("saving-rows").replaceChildren(...saving);
  get("budget-form").querySelector(".form-error").textContent = "";
  checkAllocation();
}

function makeBudgetField(name, item, isSaving = false) {
  const row = make("div", "", "budget-row budget-field");
  const label = make("label");
  const input = make("input");
  Object.assign(input, { type: "number", min: "0", max: "10000000", step: "0.01", placeholder: "0", value: item?.budget ?? "" });
  input.dataset.category = name;
  input.inputMode = "decimal";
  label.append(makeCategoryLabel(name), make("span", "budget in rupees", "visually-hidden"), input);
  row.append(label);

  const spent = item?.spent ?? data.by_category.find((category) => category.name === name)?.total ?? 0;
  if (item && !isSaving) {
    const details = make("p", "", "budget-details");
    details.append(make("span", `${money(item.spent)} spent, ${item.remaining < 0
      ? `${money(-item.remaining)} over` : `${money(item.remaining)} left`}`), makeStatus(item));
    row.append(makeMeter(item.percent, item.status, `${name} budget used`), details);
  } else if (spent) {
    row.append(make("p", `${money(spent)} spent`, "budget-details"));
  }
  return row;
}

const budgetInputs = () => [...get("budget-form").querySelectorAll("[data-category]")];

// Show what is left to allocate while the person types.
function checkAllocation() {
  const moneyIn = Number(get("allowance-input").value) + data.income;
  const allocated = budgetInputs().reduce((sum, input) => sum + Number(input.value), 0);
  const left = roundMoney(moneyIn - allocated);
  get("allocation").textContent = left < 0
    ? `Your categories are ${money(-left)} above your available money. Please reduce them before saving.`
    : `${money(roundMoney(allocated))} allocated. ${money(left)} is not allocated yet.`;
  get("allocation").className = left < 0 ? "status-line danger" : "status-line good";
  get("budget-form").querySelector("[type=submit]").disabled = left < 0;
}
get("budget-form").addEventListener("input", checkAllocation);

function addCategory() {
  const name = get("new-category").value.trim();
  if (!name) {
    get("new-category").focus();
    return;
  }
  let input = budgetInputs().find((item) => item.dataset.category.toLowerCase() === name.toLowerCase());
  if (!input) {
    const row = makeBudgetField(name);
    get("budget-rows").append(row);
    input = row.querySelector("input");
  }
  get("new-category").value = "";
  input.focus();
}
get("add-category").addEventListener("click", addCategory);
get("new-category").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault(); // Enter would save the whole form
  addCategory();
});

handleForm(get("budget-form"), async () => {
  const categories = {};
  for (const input of budgetInputs()) {
    if (Number(input.value)) categories[input.dataset.category] = input.value;
  }
  await api("budget", "PUT", { month: data.month, allowance: get("allowance-input").value, categories });
  await refresh("Budget saved.");
});
