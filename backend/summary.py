"""Every number on the dashboard is calculated here from the saved records.

Inside this file money is in whole paise. rupees() converts it just before it is sent.
"""

import calendar
from collections import Counter
from datetime import date, timedelta

import pandas as pd

from analysis import add_flags, flag_reasons

CATEGORIES = [
    "Food & Canteen", "Travel & Transport", "Shopping", "Entertainment",
    "College Supplies", "Hostel & Accommodation", "Subscriptions", "Other",
]
# Budgets for money that is kept, not spent.
SAVING_BUDGETS = ["Savings", "Emergency Fund"]


# ---------- Small helpers ----------

def rupees(paise):
    return paise / 100


def money(paise):
    """Write paise as text with Indian commas, such as ₹1,25,000 or ₹60.50."""
    whole, part = divmod(abs(paise), 100)
    digits = str(whole)
    head, tail = digits[:-3], digits[-3:]
    while head:
        tail = head[-2:] + "," + tail
        head = head[:-2]
    sign = "-" if paise < 0 else ""
    return f"{sign}₹{tail}" + (f".{part:02d}" if part else "")


def percent(part, whole):
    return round(part / whole * 100, 1) if whole else None


def month_name(month):
    return calendar.month_name[int(month[5:])] + " " + month[:4]


def shift_month(month, by):
    """shift_month("2026-01", -1) gives "2025-12"."""
    count = int(month[:4]) * 12 + int(month[5:]) - 1 + by
    return f"{count // 12}-{count % 12 + 1:02d}"


def days_in(month):
    return calendar.monthrange(int(month[:4]), int(month[5:]))[1]


def days_passed(month, today):
    """How many days of this month have happened, including today."""
    return today.day if month == today.strftime("%Y-%m") else days_in(month)


# ---------- Reading the database ----------

def read_transactions(db, user_id):
    rows = db.execute(
        "SELECT * FROM transactions WHERE user_id = ? ORDER BY date DESC, id DESC", (user_id,))
    return [dict(row) for row in rows]


def read_plan(db, user_id, month):
    """Return the plan for a month, or the most recent earlier one if it has none."""
    row = db.execute(
        "SELECT month, amount FROM allowances WHERE user_id = ? AND month <= ? ORDER BY month DESC LIMIT 1",
        (user_id, month)).fetchone()
    if row is None:
        return {"month": None, "allowance": 0, "budgets": {}}
    budgets = db.execute(
        "SELECT category, amount FROM budgets WHERE user_id = ? AND month = ? ORDER BY amount DESC, category",
        (user_id, row["month"]))
    return {"month": row["month"], "allowance": row["amount"],
            "budgets": {item["category"]: item["amount"] for item in budgets}}


def income_in(db, user_id, month):
    return db.execute(
        """SELECT COALESCE(SUM(amount), 0) FROM transactions
           WHERE user_id = ? AND type = 'income' AND substr(date, 1, 7) = ?""",
        (user_id, month)).fetchone()[0]


def saved_by_month(db, user_id):
    rows = db.execute(
        """SELECT substr(c.date, 1, 7) AS month, SUM(c.amount) AS total
           FROM contributions c JOIN goals g ON g.id = c.goal_id
           WHERE g.user_id = ? GROUP BY month""", (user_id,))
    return {row["month"]: row["total"] for row in rows}


def read_goals(db, user_id, today):
    rows = db.execute(
        """SELECT g.*, COALESCE(SUM(c.amount), 0) AS saved
           FROM goals g LEFT JOIN contributions c ON c.goal_id = g.id
           WHERE g.user_id = ? GROUP BY g.id ORDER BY g.target_date, g.id""", (user_id,))
    goals = []
    for row in rows:
        end = date.fromisoformat(row["target_date"])
        remaining = max(row["target"] - row["saved"], 0)
        # Part of a month still counts as one month in which to save.
        months_left = max((end.year - today.year) * 12 + end.month - today.month, 1)
        goals.append({
            "id": row["id"], "name": row["name"], "icon": row["icon"],
            "description": row["description"], "target_date": row["target_date"],
            "target": rupees(row["target"]), "saved": rupees(row["saved"]),
            "remaining": rupees(remaining),
            "percent": min(percent(row["saved"], row["target"]), 100),
            "complete": remaining == 0,
            "overdue": remaining > 0 and end < today,
            "monthly": rupees(-(-remaining // months_left)),  # rounded up to a whole paisa
        })
    return goals


def read_challenges(db, user_id, today):
    """A challenge ends as soon as any expense is recorded on one of its days."""
    spending_days = {row["date"] for row in db.execute(
        "SELECT DISTINCT date FROM transactions WHERE user_id = ? AND type = 'expense'", (user_id,))}
    challenges = []
    for row in db.execute("SELECT * FROM challenges WHERE user_id = ? ORDER BY id DESC", (user_id,)):
        start = date.fromisoformat(row["start_date"])
        days = [start + timedelta(days=n) for n in range(row["days"])]
        if any(day.isoformat() in spending_days for day in days):
            status = "ended"
        elif today > days[-1]:
            status = "completed"
        else:
            status = "active"
        done = 0
        for day in days:
            if day >= today or day.isoformat() in spending_days:
                break
            done += 1
        challenges.append({"id": row["id"], "days": row["days"], "start_date": row["start_date"],
                           "status": status, "done": done})
    return challenges


# ---------- Calculations ----------

def spending(rows, month, last_day=31):
    """The expenses of one month, up to a chosen day."""
    return [row for row in rows if row["type"] == "expense"
            and row["date"][:7] == month and int(row["date"][8:]) <= last_day]


def total(rows):
    return sum(row["amount"] for row in rows)


def by_category(rows):
    """Return (category, total) pairs, largest first."""
    totals = Counter()
    for row in rows:
        totals[row["category"]] += row["amount"]
    return totals.most_common()


def find_flags(rows):
    """Use the same two review rules as the CSV analysis. A flag is not proof of fraud."""
    expenses = [row for row in rows if row["type"] == "expense"]
    if not expenses:
        return {}
    table = add_flags(pd.DataFrame(expenses))
    flagged = table[table["is_repeated"] | table["is_large"]]
    return {int(row["id"]): flag_reasons(row) for _, row in flagged.iterrows()}


def budget_status(used):
    """Green below 70%, amber from 70%, red from 90%."""
    return "danger" if used >= 90 else "warning" if used >= 70 else "good"


def budget_rows(plan, spent):
    result = []
    for name, amount in plan["budgets"].items():
        used = spent.get(name, 0)
        result.append({
            "name": name, "budget": rupees(amount), "spent": rupees(used),
            "remaining": rupees(amount - used), "percent": percent(used, amount),
            "status": budget_status(used / amount * 100), "saving": name in SAVING_BUDGETS,
        })
    return result


def build_trend(db, user_id, rows, saved, month, today, length=6):
    """The last six months. The lowest month ignores empty and unfinished months."""
    result = []
    for step in range(1 - length, 1):
        name = shift_month(month, step)
        expenses = spending(rows, name)
        result.append({
            "month": name, "spent": rupees(total(expenses)), "saved": rupees(saved.get(name, 0)),
            "allowance": rupees(read_plan(db, user_id, name)["allowance"]),
            "finished": name < today.strftime("%Y-%m"), "has_data": bool(expenses),
        })
    finished = [item for item in result if item["finished"] and item["has_data"]]
    lowest = min(finished, key=lambda item: item["spent"])["month"] if len(finished) > 1 else None
    for item in result:
        item["lowest"] = item["month"] == lowest
    return result


def week_split(rows, month, today):
    """Average spending per weekday and per weekend day."""
    sums, counts = {"weekday": 0, "weekend": 0}, {"weekday": 0, "weekend": 0}
    daily = Counter()
    for row in spending(rows, month):
        daily[int(row["date"][8:])] += row["amount"]
    for day in range(1, days_passed(month, today) + 1):
        kind = "weekend" if date(int(month[:4]), int(month[5:]), day).weekday() >= 5 else "weekday"
        counts[kind] += 1
        sums[kind] += daily[day]
    return {kind: rupees(round(sums[kind] / counts[kind])) if counts[kind] else 0 for kind in sums}


def describe_change(new, old, when=""):
    """Turn two totals into words, such as "18% less than in"."""
    change = round((new - old) / old * 100)
    if change == 0:
        return f"about the same{when} as in"
    return f"{abs(change)}% {'more' if change > 0 else 'less'}{when} than in"


def build_insights(rows, month, today):
    """Short sentences, each one calculated from the recorded expenses."""
    last_day = days_passed(month, today)
    unfinished = last_day < days_in(month)
    before = shift_month(month, -1)
    # An unfinished month is compared with the same days of the month before.
    now_rows = spending(rows, month)
    old_rows = spending(rows, before, last_day if unfinished else 31)
    period = f"the first {last_day} days of " if unfinished else ""
    insights = []

    now, old = total(now_rows), total(old_rows)
    if now and old:
        insights.append(f"You spent {describe_change(now, old)} {period}{month_name(before)}.")

    now_totals, old_totals = dict(by_category(now_rows)), dict(by_category(old_rows))
    shared = [name for name in now_totals if name in old_totals and now_totals[name] != old_totals[name]]
    if shared:
        name = max(shared, key=lambda item: abs(now_totals[item] - old_totals[item]))
        gap = now_totals[name] - old_totals[name]
        insights.append(f"{name} changed the most: {money(abs(gap))} "
                        f"{'more' if gap > 0 else 'less'} than in {period}{month_name(before)}.")

    if now:
        name, amount = by_category(now_rows)[0]
        insights.append(f"{name} is your largest category, at {percent(amount, now):g}% of spending.")
        split = week_split(rows, month, today)
        if split["weekday"] and split["weekend"]:
            high, low = ("weekend", "weekday") if split["weekend"] > split["weekday"] else ("weekday", "weekend")
            insights.append(f"You spend more on a typical {high} day than on a {low} day."
                            .replace("weekday day", "weekday"))
    return insights


def build_badges(db, user_id, rows, goals, challenges, today):
    """Achievements, plus the number of finished months in a row within the allowance."""
    this_month = today.strftime("%Y-%m")
    months = sorted({row["date"][:7] for row in rows if row["type"] == "expense"})
    within = []
    for month in months:
        if month < this_month:
            money_in = read_plan(db, user_id, month)["allowance"] + income_in(db, user_id, month)
            if money_in and total(spending(rows, month)) <= money_in:
                within.append(month)
    streak, month = 0, shift_month(this_month, -1)
    while month in within:
        streak, month = streak + 1, shift_month(month, -1)

    days = Counter(day[:7] for day in {row["date"] for row in rows if row["type"] == "expense"})
    best_days = max(days.values(), default=0)
    finished_goals = sum(goal["complete"] for goal in goals)
    finished_challenges = sum(item["status"] == "completed" for item in challenges)
    return streak, [
        {"name": "Budget Keeper", "icon": "wallet", "text": "Finish a month within your money",
         "value": min(len(within), 1), "goal": 1},
        {"name": "Goal Getter", "icon": "target", "text": "Complete a savings goal",
         "value": min(finished_goals, 1), "goal": 1},
        {"name": "No-Spend Star", "icon": "star", "text": "Complete a no-spend challenge",
         "value": min(finished_challenges, 1), "goal": 1},
        {"name": "Steady Recorder", "icon": "check", "text": "Record expenses on 10 days of one month",
         "value": min(best_days, 10), "goal": 10},
    ]


def build_notices(month, budgets, goals, flag_count, plan_total, money_in):
    notices = []
    if plan_total > money_in:
        notices.append({"text": f"Your budgets exceed your available money by {money(plan_total - money_in)}.",
                        "page": "budgets"})
    for item in budgets:
        if not item["saving"] and item["status"] != "good":
            notices.append({"text": f"{item['name']}: {item['percent']:g}% of the {month_name(month)} budget used.",
                            "page": "budgets"})
    for goal in goals:
        if goal["overdue"]:
            notices.append({"text": f"{goal['name']} has passed its target date.", "page": "goals"})
    if flag_count:
        word = "transaction is" if flag_count == 1 else "transactions are"
        notices.append({"text": f"{flag_count} {word} worth a second look.", "page": "transactions"})
    return notices


# ---------- What the browser receives ----------

def build_state(db, user, month, today):
    user_id = user["id"]
    rows = read_transactions(db, user_id)
    plan = read_plan(db, user_id, month)
    income = income_in(db, user_id, month)
    expenses = spending(rows, month)
    spent = total(expenses)
    categories = by_category(expenses)
    money_in = plan["allowance"] + income
    available = money_in - spent
    allocated = sum(plan["budgets"].values())
    saved = saved_by_month(db, user_id)

    goals = read_goals(db, user_id, today)
    challenges = read_challenges(db, user_id, today)
    budgets = budget_rows(plan, dict(categories))
    flags = find_flags(rows)
    streak, badges = build_badges(db, user_id, rows, goals, challenges, today)

    is_current = month == today.strftime("%Y-%m")
    days_left = days_in(month) - today.day + 1 if is_current else 0  # includes today
    known = set(CATEGORIES + SAVING_BUDGETS)
    extra = {row["category"] for row in rows if row["type"] == "expense"} | set(plan["budgets"])
    needs = Counter()
    for row in expenses:
        needs[row["need"] or "Not Marked"] += row["amount"]

    first_month = min([row["date"][:7] for row in rows] + [shift_month(today.strftime("%Y-%m"), -5)])
    months = []
    name = today.strftime("%Y-%m")
    while name >= first_month:
        months.append(name)
        name = shift_month(name, -1)

    return {
        "user": {"name": user["name"], "email": user["email"], "is_demo": bool(user["is_demo"])},
        "today": today.isoformat(), "month": month, "months": months,
        "categories": CATEGORIES + sorted(extra - known), "saving_budgets": SAVING_BUDGETS,
        "plan": {"month": plan["month"], "allowance": rupees(plan["allowance"]),
                 "allocated": rupees(allocated), "unallocated": rupees(money_in - allocated)},
        "budgets": budgets,
        "income": rupees(income), "spent": rupees(spent), "available": rupees(available),
        "used_percent": percent(spent, money_in),
        "savings_total": rupees(sum(saved.values())), "savings_month": rupees(saved.get(month, 0)),
        "safe_to_spend": rupees(max(available, 0) // days_left) if is_current and money_in else None,
        "days_left": days_left,
        "by_category": [{"name": name, "total": rupees(amount), "percent": percent(amount, spent)}
                        for name, amount in categories],
        "needs": [{"name": name, "total": rupees(needs[name]), "percent": percent(needs[name], spent)}
                  for name in ("Need", "Want", "Not Marked") if needs[name]],
        "trend": build_trend(db, user_id, rows, saved, month, today),
        "daily_average": rupees(round(spent / days_passed(month, today))),
        "week_split": week_split(rows, month, today),
        "insights": build_insights(rows, month, today),
        "goals": goals, "challenges": challenges, "badges": badges, "budget_streak": streak,
        "notices": build_notices(month, budgets, goals,
                                 sum(row["id"] in flags for row in expenses), allocated, money_in),
        "transactions": [
            {key: row[key] for key in ("id", "type", "description", "category", "date", "method", "need", "notes")}
            | {"amount": rupees(row["amount"]), "flags": flags.get(row["id"], [])} for row in rows],
    }


def compare_months(db, user_id, first, second, today):
    rows = read_transactions(db, user_id)
    saved = saved_by_month(db, user_id)
    this_month = today.strftime("%Y-%m")
    totals, sides = [], []
    for month in (first, second):
        expenses = spending(rows, month)
        money_in = read_plan(db, user_id, month)["allowance"] + income_in(db, user_id, month)
        totals.append(dict(by_category(expenses)))
        sides.append({"month": month, "spent": rupees(total(expenses)), "count": len(expenses),
                      "saved": rupees(saved.get(month, 0)), "money_in": rupees(money_in),
                      "used_percent": percent(total(expenses), money_in),
                      "unfinished": month == this_month})

    old, new = sum(totals[0].values()), sum(totals[1].values())
    if first == second:
        insight = "Choose two different months to compare."
    elif not old or not new:
        empty = [month_name(side["month"]) for side in sides if not side["count"]]
        insight = f"There are no expenses in {' or '.join(empty)}."
    else:
        when = f" in {month_name(second)}"
        insight = f"You spent {describe_change(new, old, when)} {month_name(first)}."
    names = sorted(totals[0].keys() | totals[1].keys(),
                   key=lambda name: -max(totals[0].get(name, 0), totals[1].get(name, 0)))
    return {
        "first": sides[0], "second": sides[1], "insight": insight,
        "categories": [{"name": name, "first": rupees(totals[0].get(name, 0)),
                        "second": rupees(totals[1].get(name, 0)),
                        "change": rupees(totals[1].get(name, 0) - totals[0].get(name, 0))} for name in names],
    }
