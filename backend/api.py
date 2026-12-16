"""The data routes. Every one needs a signed-in user, and only touches that user's rows."""

import csv
import io
from datetime import date, timedelta

from flask import Blueprint, Response, g, jsonify, request, session
from werkzeug.security import check_password_hash, generate_password_hash

import moneymate
import summary
from analysis import load_transactions
from database import get_db
from validation import InputError, clean_choice, clean_date, clean_money, clean_month, clean_password, clean_text

api = Blueprint("api", __name__, url_prefix="/api")

METHODS = ["UPI", "Cash", "Debit Card", "Credit Card", "Other"]
GOAL_ICONS = ["target", "headphones", "plane", "laptop", "shield", "book", "shopping"]
CHALLENGE_DAYS = [3, 5, 7]

# CSV files often use short names. Any other name becomes a custom category.
CATEGORY_NAMES = {
    "Food": "Food & Canteen",
    "Transport": "Travel & Transport",
    "Travel": "Travel & Transport",
    "Education": "College Supplies",
    "Housing": "Hostel & Accommodation",
    "Uncategorized": "Other",
}


@api.before_request
def require_user():
    g.user = get_db().execute("SELECT * FROM users WHERE id = ?", (session.get("user_id"),)).fetchone()
    if g.user is None:
        return jsonify(error="Please log in to continue."), 401


def read_json():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise InputError("The request was not understood.")
    return data


def done(status=200):
    get_db().commit()
    return jsonify(ok=True), status


def check_found(cursor):
    """Stop if the row doesn't exist or belongs to someone else."""
    if cursor.rowcount == 0:
        raise InputError("That record was not found.")


@api.get("/state")
def state():
    """Everything the dashboard shows, calculated for one month."""
    today = date.today()
    month = clean_month(request.args.get("month") or today.strftime("%Y-%m"), today)
    return jsonify(summary.build_state(get_db(), g.user, month, today))


@api.get("/compare")
def compare():
    today = date.today()
    first = clean_month(request.args.get("first"), today)
    second = clean_month(request.args.get("second"), today)
    return jsonify(summary.compare_months(get_db(), g.user["id"], first, second, today))


@api.post("/moneymate")
def ask_moneymate():
    question = clean_text(read_json().get("question"), "Question", 300)
    return jsonify(answer=moneymate.answer(get_db(), g.user, question, date.today()))


# ---------- Transactions ----------

def clean_category(value):
    """Reuse an existing spelling, so "shopping" and "Shopping" stay one category."""
    name = clean_text(value, "Category", 40)
    used = get_db().execute(
        """SELECT category FROM transactions WHERE user_id = :id
           UNION SELECT category FROM budgets WHERE user_id = :id""", {"id": g.user["id"]})
    for known in summary.CATEGORIES + summary.SAVING_BUDGETS + [row["category"] for row in used]:
        if known.lower() == name.lower():
            return known
    return name


def clean_transaction(data):
    kind = clean_choice(data.get("type"), "Type", ["expense", "income"])
    is_expense = kind == "expense"
    return {
        "type": kind,
        "amount": clean_money(data.get("amount"), "Amount"),
        "description": clean_text(data.get("description"), "Description", 100),
        "category": clean_category(data.get("category")) if is_expense else "Income",
        "date": clean_date(data.get("date"), "Date", latest=date.today()),
        "method": clean_choice(data.get("method"), "Payment Method", METHODS),
        "need": clean_choice(data.get("need", ""), "Need or Want", ["", "Need", "Want"]) if is_expense else "",
        "notes": clean_text(data.get("notes"), "Notes", 300, required=False),
        "user_id": g.user["id"],
    }


INSERT_TRANSACTION = """
    INSERT INTO transactions (user_id, type, amount, description, category, date, method, need, notes)
    VALUES (:user_id, :type, :amount, :description, :category, :date, :method, :need, :notes)"""


@api.post("/transactions")
def add_transaction():
    get_db().execute(INSERT_TRANSACTION, clean_transaction(read_json()))
    return done(201)


@api.put("/transactions/<int:row_id>")
def edit_transaction(row_id):
    values = clean_transaction(read_json()) | {"id": row_id}
    check_found(get_db().execute(
        """UPDATE transactions SET type = :type, amount = :amount, description = :description,
           category = :category, date = :date, method = :method, need = :need, notes = :notes
           WHERE id = :id AND user_id = :user_id""", values))
    return done()


@api.delete("/transactions/<int:row_id>")
def delete_transaction(row_id):
    check_found(get_db().execute(
        "DELETE FROM transactions WHERE id = ? AND user_id = ?", (row_id, g.user["id"])))
    return done()


@api.post("/import")
def import_csv():
    """Add every row of a CSV as an expense. If any row is wrong, nothing is added."""
    file = request.files.get("file")
    if file is None or file.filename == "":
        raise InputError("Please select a CSV file.")
    try:
        table = load_transactions(file)
    except ValueError as error:
        raise InputError(str(error))

    rows = []
    for number, row in enumerate(table.itertuples(), start=1):
        try:
            rows.append(clean_transaction({
                "type": "expense",
                "amount": row.amount,
                "description": row.description,
                "category": CATEGORY_NAMES.get(row.category, row.category),
                "date": row.date.date().isoformat(),
                "method": "Other",
            }))
        except InputError as error:
            raise InputError(f"Transaction {number}: {error}")
    get_db().executemany(INSERT_TRANSACTION, rows)
    get_db().commit()
    return jsonify(added=len(rows)), 201


@api.get("/export")
def export_csv():
    """Download expenses in the same format that the import accepts."""
    rows = get_db().execute(
        """SELECT date, description, category, amount FROM transactions
           WHERE user_id = ? AND type = 'expense' ORDER BY date, id""", (g.user["id"],))
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["date", "description", "category", "amount"])
    for row in rows:
        # A leading ' stops spreadsheet programs from running text as a formula.
        texts = ["'" + text if text[0] in "=+-@" else text for text in (row["description"], row["category"])]
        writer.writerow([row["date"], *texts, f"{row['amount'] / 100:.2f}"])
    return Response(output.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": "attachment; filename=spendora-expenses.csv"})


# ---------- Allowance and budgets ----------

@api.put("/budget")
def save_budget():
    """Save the allowance and every category budget for one month."""
    data = read_json()
    month = clean_month(data.get("month"), date.today())
    allowance = clean_money(data.get("allowance"), "Monthly Allowance", allow_zero=True)
    categories = data.get("categories")
    if not isinstance(categories, dict) or len(categories) > 50:
        raise InputError("The budget categories were not understood.")

    budgets = {}
    for name, value in categories.items():
        name = clean_category(name)
        amount = clean_money(value, name, allow_zero=True)
        if amount:
            budgets[name] = budgets.get(name, 0) + amount

    db, user_id = get_db(), g.user["id"]
    money_in = allowance + summary.income_in(db, user_id, month)
    if sum(budgets.values()) > money_in:
        over = summary.money(sum(budgets.values()) - money_in)
        raise InputError(f"The category budgets exceed your available money by {over}.")

    db.execute("DELETE FROM allowances WHERE user_id = ? AND month = ?", (user_id, month))  # also removes budgets
    db.execute("INSERT INTO allowances VALUES (?, ?, ?)", (user_id, month, allowance))
    db.executemany("INSERT INTO budgets VALUES (?, ?, ?, ?)",
                   [(user_id, month, name, amount) for name, amount in budgets.items()])
    return done()


# ---------- Savings goals ----------

def clean_goal(data):
    return {
        "name": clean_text(data.get("name"), "Goal Name", 60),
        "target": clean_money(data.get("target"), "Target Amount"),
        "target_date": clean_date(data.get("target_date"), "Target Date"),
        "icon": clean_choice(data.get("icon"), "Icon", GOAL_ICONS),
        "description": clean_text(data.get("description"), "Description", 200, required=False),
        "user_id": g.user["id"],
    }


def set_saved_amount(goal_id, saved):
    """Add one contribution that brings the goal to the saved amount the person typed."""
    db = get_db()
    current = db.execute("SELECT COALESCE(SUM(amount), 0) FROM contributions WHERE goal_id = ?",
                         (goal_id,)).fetchone()[0]
    if saved != current:
        db.execute("INSERT INTO contributions (goal_id, amount, date) VALUES (?, ?, ?)",
                   (goal_id, saved - current, date.today().isoformat()))


@api.post("/goals")
def add_goal():
    data = read_json()
    goal = clean_goal(data)
    saved = clean_money(data.get("saved", 0), "Saved Amount", allow_zero=True)
    if goal["target_date"] <= date.today().isoformat():
        raise InputError("Target Date must be in the future.")
    cursor = get_db().execute(
        """INSERT INTO goals (user_id, name, target, target_date, icon, description)
           VALUES (:user_id, :name, :target, :target_date, :icon, :description)""", goal)
    set_saved_amount(cursor.lastrowid, saved)
    return done(201)


@api.put("/goals/<int:goal_id>")
def edit_goal(goal_id):
    data = read_json()
    saved = clean_money(data.get("saved", 0), "Saved Amount", allow_zero=True)
    check_found(get_db().execute(
        """UPDATE goals SET name = :name, target = :target, target_date = :target_date,
           icon = :icon, description = :description WHERE id = :id AND user_id = :user_id""",
        clean_goal(data) | {"id": goal_id}))
    set_saved_amount(goal_id, saved)
    return done()


@api.delete("/goals/<int:goal_id>")
def delete_goal(goal_id):
    check_found(get_db().execute(
        "DELETE FROM goals WHERE id = ? AND user_id = ?", (goal_id, g.user["id"])))
    return done()


@api.post("/goals/<int:goal_id>/contributions")
def add_contribution(goal_id):
    amount = clean_money(read_json().get("amount"), "Amount")
    check_found(get_db().execute(
        """INSERT INTO contributions (goal_id, amount, date)
           SELECT id, ?, ? FROM goals WHERE id = ? AND user_id = ?""",
        (amount, date.today().isoformat(), goal_id, g.user["id"])))
    return done(201)


# ---------- No-spend challenges ----------

@api.post("/challenges")
def start_challenge():
    days = read_json().get("days")
    if days not in CHALLENGE_DAYS:
        raise InputError("Choose a 3, 5 or 7 day challenge.")
    db, today = get_db(), date.today()
    if any(item["status"] == "active" for item in summary.read_challenges(db, g.user["id"], today)):
        raise InputError("Please finish or end your current challenge first.")
    # Start tomorrow if there is already an expense today.
    spent_today = db.execute("SELECT 1 FROM transactions WHERE user_id = ? AND type = 'expense' AND date = ?",
                             (g.user["id"], today.isoformat())).fetchone()
    start = today + timedelta(days=1) if spent_today else today
    db.execute("INSERT INTO challenges (user_id, days, start_date) VALUES (?, ?, ?)",
               (g.user["id"], days, start.isoformat()))
    return done(201)


@api.delete("/challenges/<int:challenge_id>")
def end_challenge(challenge_id):
    check_found(get_db().execute(
        "DELETE FROM challenges WHERE id = ? AND user_id = ?", (challenge_id, g.user["id"])))
    return done()


# ---------- Profile ----------

@api.put("/profile")
def edit_profile():
    name = clean_text(read_json().get("name"), "Name", 60)
    get_db().execute("UPDATE users SET name = ? WHERE id = ?", (name, g.user["id"]))
    return done()


@api.put("/password")
def change_password():
    data = read_json()
    if g.user["is_demo"]:
        raise InputError("The demo account has no password.")
    if not check_password_hash(g.user["password_hash"], str(data.get("current"))):
        raise InputError("The current password is incorrect.")
    get_db().execute("UPDATE users SET password_hash = ? WHERE id = ?",
                     (generate_password_hash(clean_password(data.get("password"))), g.user["id"]))
    return done()


@api.delete("/profile")
def delete_profile():
    """Delete the account. The database removes its records too (ON DELETE CASCADE)."""
    get_db().execute("DELETE FROM users WHERE id = ?", (g.user["id"],))
    session.clear()
    return done()
