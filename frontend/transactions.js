// The Transactions page, the add and edit form, and CSV import.

const ROWS_AT_ONCE = 30;
let rowsShown = ROWS_AT_ONCE;
let editingTransaction = null; // null means a new one is being added
let transactionType = "expense";

// ---------- List ----------

function showTransactions() {
  const select = get("filters").elements.category;
  const chosen = select.value;
  select.replaceChildren(new Option("All Categories", ""), ...data.categories.map((name) => new Option(name, name)));
  select.value = data.categories.includes(chosen) ? chosen : "";
  filterTransactions();
}

function filterTransactions() {
  const filter = Object.fromEntries(new FormData(get("filters")));
  const search = filter.search.trim().toLowerCase();
  const rows = data.transactions.filter((row) =>
    (!search || `${row.description} ${row.notes}`.toLowerCase().includes(search))
    && (!filter.show || (filter.show === "flagged" ? row.flags.length > 0 : row.type === filter.show))
    && (!filter.category || row.category === filter.category)
    && (!filter.method || row.method === filter.method)
    && (!filter.from || row.date >= filter.from)
    && (!filter.to || row.date <= filter.to));

  // The server sends the newest first, so "newest" needs no sorting.
  if (filter.sort === "oldest") rows.reverse();
  if (filter.sort === "highest") rows.sort((a, b) => b.amount - a.amount);
  if (filter.sort === "lowest") rows.sort((a, b) => a.amount - b.amount);

  const spent = roundMoney(rows.reduce((sum, row) => sum + (row.type === "expense" ? row.amount : 0), 0));
  get("transaction-count").textContent = rows.length
    ? `${rows.length} ${rows.length === 1 ? "transaction" : "transactions"}, ${money(spent)} spent` : "";
  get("transaction-table").replaceChildren(rows.length ? makeTransactionTable(rows.slice(0, rowsShown), true)
    : makeEmpty(data.transactions.length ? "No transactions match these filters."
      : "No transactions yet. Add an expense, or import a CSV file."));
  get("show-more").hidden = rows.length <= rowsShown;
}

function startFiltering() {
  rowsShown = ROWS_AT_ONCE;
  filterTransactions();
}
get("filters").addEventListener("input", startFiltering);
get("filters").addEventListener("submit", (event) => event.preventDefault());
// The fields are cleared just after the reset event, so wait a moment.
get("filters").addEventListener("reset", () => setTimeout(startFiltering));
get("show-more").addEventListener("click", () => {
  rowsShown += ROWS_AT_ONCE;
  filterTransactions();
});

// Open this page with only the selected month, and one category if given.
function openTransactions({ category = "" }) {
  const filters = get("filters");
  filters.elements.search.value = filters.elements.method.value = "";
  filters.elements.show.value = "expense";
  filters.elements.category.replaceChildren(new Option(category, category)); // showTransactions adds the rest
  const [year, month] = data.month.split("-").map(Number);
  filters.elements.from.value = `${data.month}-01`;
  filters.elements.to.value = `${data.month}-${new Date(year, month, 0).getDate()}`; // day 0 is the last day of the month
  rowsShown = ROWS_AT_ONCE;
  location.hash = "transactions";
}

function makeTransactionTable(rows, withButtons) {
  const table = make("table");
  const headings = ["Description", "Category", "Date", "Payment Method", "Amount"];
  const top = make("tr");
  for (const text of headings) {
    const heading = make("th", text, text === "Amount" ? "number" : "");
    heading.scope = "col";
    top.append(heading);
  }
  if (withButtons) {
    const heading = make("th");
    heading.scope = "col";
    heading.append(make("span", "Actions", "visually-hidden"));
    top.append(heading);
  }
  const head = make("thead");
  head.append(top);
  const body = make("tbody");
  body.append(...rows.map((row) => makeTransactionRow(row, withButtons)));
  table.append(head, body);
  return table;
}

function makeTransactionRow(row, withButtons) {
  const name = make("div");
  name.append(make("strong", row.description));
  const details = [row.need, row.notes].filter(Boolean).join(" · ");
  if (details) name.append(make("span", details, "sub"));
  for (const reason of row.flags) {
    const flag = make("span", "", "sub review");
    flag.append(makeIcon("flag"), `Please Review. ${reason}`);
    name.append(flag);
  }

  const isIncome = row.type === "income";
  const cells = [
    makeCell(name, "title-cell"),
    makeCell(makeCategoryLabel(row.category), "", "Category"),
    makeCell(readableDate(row.date), "nowrap", "Date"),
    makeCell(row.method, "", "Payment Method"),
    makeCell(`${isIncome ? "+" : "−"}${money(row.amount)}`, isIncome ? "number strong income" : "number strong", "Amount"),
  ];
  if (withButtons) {
    const buttons = make("div", "", "button-row row-actions");
    const edit = makeButton("Edit", "small", () => openTransactionForm(row.type, row), "edit");
    const remove = makeButton("Delete", "small", () => deleteTransaction(row), "delete");
    edit.setAttribute("aria-label", `Edit ${row.description}, ${readableDate(row.date)}`);
    remove.setAttribute("aria-label", `Delete ${row.description}, ${readableDate(row.date)}`);
    buttons.append(edit, remove);
    cells.push(makeCell(buttons));
  }
  return makeRow(...cells);
}

function deleteTransaction(row) {
  askToConfirm(`Delete “${row.description}” (${money(row.amount)})? This cannot be undone.`, "Delete", async () => {
    await api(`transactions/${row.id}`, "DELETE");
    refresh("Transaction deleted.");
  });
}

// ---------- Add and edit form ----------

const transactionFields = get("transaction-form").elements;
const CUSTOM = "new category"; // the value of the last choice in the list

function openTransactionForm(type, row = null) {
  editingTransaction = row;
  transactionType = type;
  const word = type === "income" ? "Income" : "Expense";
  get("transaction-title").textContent = `${row ? "Edit" : "Add"} ${word}`;
  get("transaction-form").reset();
  transactionFields.category.replaceChildren(
    ...data.categories.map((name) => new Option(name, name)), new Option("Add a New Category…", CUSTOM));
  for (const part of get("transaction-form").querySelectorAll(".expense-only")) part.hidden = type === "income";

  transactionFields.date.max = data.today;
  transactionFields.date.value = row?.date ?? data.today;
  if (row) {
    for (const name of ["amount", "description", "method", "notes", "need"]) transactionFields[name].value = row[name];
    if (type === "expense") transactionFields.category.value = row.category;
  }
  showCustomCategory();
  openDialog("transaction");
}

function showCustomCategory() {
  const isCustom = transactionType === "expense" && transactionFields.category.value === CUSTOM;
  get("custom-category").hidden = !isCustom;
  transactionFields.custom.required = isCustom;
}
transactionFields.category.addEventListener("change", () => {
  showCustomCategory();
  if (!get("custom-category").hidden) transactionFields.custom.focus();
});

handleForm(get("transaction-form"), async (values) => {
  values.type = transactionType;
  if (values.category === CUSTOM) values.category = values.custom;
  if (editingTransaction) await api(`transactions/${editingTransaction.id}`, "PUT", values);
  else await api("transactions", "POST", values);
  get("transaction-dialog").close();
  const word = transactionType === "income" ? "Income" : "Expense";
  await refresh(`${word} ${editingTransaction ? "updated" : "added"}.`);
});

// ---------- CSV import ----------

const fileInput = get("import-form").elements.file;

function showFileName() {
  get("file-name").textContent = fileInput.files[0]?.name ?? "Choose a CSV file, or drop it here";
}
function openImportForm() {
  get("import-form").reset();
  showFileName();
  openDialog("import");
}
fileInput.addEventListener("change", showFileName);

get("drop-area").addEventListener("dragover", (event) => {
  event.preventDefault(); // allow dropping here
  get("drop-area").classList.add("over");
});
get("drop-area").addEventListener("dragleave", () => get("drop-area").classList.remove("over"));
get("drop-area").addEventListener("drop", (event) => {
  event.preventDefault();
  get("drop-area").classList.remove("over");
  if (event.dataTransfer.files.length) fileInput.files = event.dataTransfer.files;
  showFileName();
});

handleForm(get("import-form"), async () => {
  const body = new FormData();
  body.append("file", fileInput.files[0]);
  const { added } = await api("import", "POST", body);
  get("import-dialog").close();
  await refresh(`${added} ${added === 1 ? "expense" : "expenses"} imported.`);
});
