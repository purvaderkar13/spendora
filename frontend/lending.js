// The Money Lent page. These records are private: they stay in localStorage
// on this device, and nothing in this file contacts the backend.

// Each record looks like: { name, amount, repaid, date, note }
let loans = readSaved("visionx-loans", []);
if (!Array.isArray(loans)) loans = [];
let editingLoan = null; // null means a new record is being added

const remainingOn = (loan) => roundMoney(loan.amount - loan.repaid);

function saveLoans() {
  const saved = save("visionx-loans", loans);
  showLoans();
  showMessage(saved ? "Records saved in this browser."
    : "This browser did not allow the change to be saved. It will be lost when the page closes.", !saved);
}

// Add up what each person owes. "Asha" and "asha " count as the same person.
function owedByPerson() {
  const people = new Map();
  for (const loan of loans) {
    if (remainingOn(loan) <= 0) continue;
    const key = loan.name.toLowerCase();
    const person = people.get(key) ?? { name: loan.name, total: 0 };
    person.total = roundMoney(person.total + remainingOn(loan));
    people.set(key, person);
  }
  return [...people.values()].sort((a, b) => b.total - a.total);
}

function showLoans() {
  const people = owedByPerson();
  const total = roundMoney(people.reduce((sum, person) => sum + person.total, 0));

  get("lending-total").textContent = money(total);
  get("owed-note").textContent = people.length === 0
    ? "No outstanding amounts recorded"
    : `From ${people.length} ${people.length === 1 ? "person" : "people"}`;

  get("people").replaceChildren(...people.map((person) => {
    const item = make("div");
    item.append(make("dt", person.name), make("dd", money(person.total)));
    return item;
  }));

  const newestFirst = [...loans].sort((a, b) => b.date.localeCompare(a.date));
  get("loans").replaceChildren(...newestFirst.map(makeLoanRow));
  get("loan-table").hidden = get("clear-loans").hidden = loans.length === 0;
  get("no-loans").hidden = loans.length > 0;
}

function makeLoanRow(loan) {
  const name = make("span", loan.name, "block strong");
  if (loan.note) name.append(make("span", loan.note, "sub"));

  const isRepaid = remainingOn(loan) <= 0;
  const buttons = make("div", "", "button-row row-actions");
  const addButton = (text, icon, onClick) => {
    const button = makeButton(text, "small", onClick, icon);
    button.setAttribute("aria-label", `${text}: ${loan.name}, ${money(loan.amount)}`);
    buttons.append(button);
  };
  if (!isRepaid) {
    addButton("Mark as Repaid", "check", () => {
      loan.repaid = loan.amount;
      saveLoans();
    });
  }
  addButton("Edit", "edit", () => openLoanForm(loan));
  addButton("Delete", "delete", () => {
    askToConfirm(`Delete the record of ${money(loan.amount)} lent to ${loan.name}? This cannot be undone.`,
      "Delete Record", () => {
        loans = loans.filter((item) => item !== loan);
        saveLoans();
      });
  });

  return makeRow(
    makeCell(name, "title-cell"),
    makeCell(readableDate(loan.date), "nowrap", "Date"),
    makeCell(money(loan.amount), "number", "Lent"),
    makeCell(money(loan.repaid), "number", "Repaid"),
    makeCell(isRepaid ? make("span", "Repaid", "status good") : money(remainingOn(loan)), "number strong", "Remaining"),
    makeCell(buttons),
  );
}

// ---------- The add and edit form ----------

function openLoanForm(loan = null) {
  editingLoan = loan;
  get("loan-title").textContent = loan ? "Edit Record" : "Add Record";
  get("loan-name").value = loan?.name ?? "";
  get("loan-amount").value = loan?.amount ?? "";
  get("loan-repaid").value = loan?.repaid ?? 0;
  get("loan-date").value = loan?.date ?? data.today;
  get("loan-note").value = loan?.note ?? "";
  checkRepaid();
  openDialog("loan");
}

// Nobody can repay more than they borrowed.
function checkRepaid() {
  const tooMuch = Number(get("loan-repaid").value) > Number(get("loan-amount").value);
  get("loan-repaid").setCustomValidity(tooMuch ? "Amount Repaid cannot be greater than Amount Lent." : "");
}
get("loan-amount").addEventListener("input", checkRepaid);
get("loan-repaid").addEventListener("input", checkRepaid);

get("loan-form").addEventListener("submit", () => {
  const details = {
    name: get("loan-name").value.trim(),
    amount: roundMoney(Number(get("loan-amount").value)),
    repaid: roundMoney(Number(get("loan-repaid").value)),
    date: get("loan-date").value,
    note: get("loan-note").value.trim(),
  };
  if (editingLoan) Object.assign(editingLoan, details);
  else loans.push(details);
  saveLoans();
});

get("add-loan").addEventListener("click", () => openLoanForm());
get("clear-loans").addEventListener("click", () => {
  askToConfirm("Delete every lending record on this device? This cannot be undone.", "Clear All Records", () => {
    loans = [];
    saveLoans();
  });
});
