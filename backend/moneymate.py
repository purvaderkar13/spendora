"""MoneyMate answers questions with fixed rules and the user's own records.

It is not AI: it looks for key words, then calculates the matching answer.
"""

import re
from datetime import date

from summary import (
    by_category, days_in, income_in, money, month_name, percent, read_goals, read_plan,
    read_transactions, shift_month, spending, total, describe_change,
)

# Spending that is usually easier to reduce than rent or study costs.
FLEXIBLE = ["Food & Canteen", "Shopping", "Entertainment", "Subscriptions"]
MOST_TO_CUT = 0.3  # never suggest cutting a category by more than 30%

# Words that point to a category.
CATEGORY_WORDS = {
    "food": "Food & Canteen", "canteen": "Food & Canteen", "travel": "Travel & Transport",
    "transport": "Travel & Transport", "bus": "Travel & Transport", "shopping": "Shopping",
    "entertainment": "Entertainment", "movie": "Entertainment", "supplies": "College Supplies",
    "books": "College Supplies", "hostel": "Hostel & Accommodation", "rent": "Hostel & Accommodation",
    "subscription": "Subscriptions",
}

HELP = ("I can answer questions about your top categories, what you can spend, your budgets, your goals, "
        "how two months compare, and ways to save. Try one of the suggested questions.")


def answer(db, user, question, today):
    text = question.lower()
    rows = read_transactions(db, user["id"])
    month = today.strftime("%Y-%m")

    def has(*words):
        return any(word in text for word in words)

    if not any(row["type"] == "expense" for row in rows):
        return "You have no expenses yet. Add a few, and I can start finding patterns in them."
    if has("compare", "last two months", "last month"):
        return compare_finished_months(rows, month)
    if has("increase", "went up", "gone up", "rise", "grew"):
        return category_increase(rows, month, today)
    if has("goal"):
        return goal_progress(db, user["id"], today)
    if has("save", "saving", "cut"):
        return ways_to_save(rows, text, month)
    if has("can i spend", "safe", "left", "balance", "available", "afford"):
        return what_is_left(db, user["id"], rows, month, today)
    if has("budget", "limit"):
        return budget_check(db, user["id"], rows, month)
    for word, category in CATEGORY_WORDS.items():
        if re.search(rf"\b{word}", text):
            amount = dict(by_category(spending(rows, month))).get(category, 0)
            return f"You have spent {money(amount)} on {category} in {month_name(month)}."
    if has("most", "where", "top", "biggest", "largest", "spent", "spend"):
        return top_categories(rows, month)
    return HELP


def top_categories(rows, month):
    expenses = spending(rows, month)
    if not expenses:
        return f"You have no expenses in {month_name(month)} yet."
    spent = total(expenses)
    parts = [f"{name} ({money(amount)}, {percent(amount, spent):g}%)" for name, amount in by_category(expenses)[:3]]
    return f"You have spent {money(spent)} in {month_name(month)}. Most of it went to: {', '.join(parts)}."


def what_is_left(db, user_id, rows, month, today):
    money_in = read_plan(db, user_id, month)["allowance"] + income_in(db, user_id, month)
    if not money_in:
        return "Please enter your monthly allowance on the Budgets page first, so I can work this out."
    available = money_in - total(spending(rows, month))
    if available <= 0:
        return f"You have no money left for {month_name(month)}. You are {money(-available)} over."
    days_left = days_in(month) - today.day + 1
    daily = available // days_left // 100 * 100  # rounded down to whole rupees
    week_days = min(7 - today.weekday(), days_left)  # today until Sunday, or the end of the month
    return (f"You have {money(available)} available for the next {days_left} day{'s' if days_left > 1 else ''}. "
            f"That is about {money(daily)} a day, or {money(daily * week_days)} for the rest of this week. "
            "Money you plan to save is not taken out of this figure.")


def category_increase(rows, month, today):
    """Compare this month so far with the same days of last month."""
    before = shift_month(month, -1)
    now = dict(by_category(spending(rows, month)))
    old = dict(by_category(spending(rows, before, today.day)))
    changes = sorted(((now[name] - old.get(name, 0), name) for name in now), reverse=True)
    if not old:
        return f"There are no expenses in the same days of {month_name(before)} to compare with."
    if not changes or changes[0][0] <= 0:
        return f"No category has increased compared with the same days of {month_name(before)}. Well done!"
    gap, name = changes[0]
    return (f"{name} increased the most: {money(now[name])} so far this month, compared with "
            f"{money(old.get(name, 0))} in the same days of {month_name(before)}. That is {money(gap)} more.")


def compare_finished_months(rows, month):
    second, first = shift_month(month, -1), shift_month(month, -2)
    new, old = total(spending(rows, second)), total(spending(rows, first))
    if not new or not old:
        return "I need expenses in your last two finished months to compare them."
    return (f"Your last two finished months: {money(old)} in {month_name(first)} and {money(new)} in "
            f"{month_name(second)}. You spent {describe_change(new, old)} {month_name(first)}.")


def ways_to_save(rows, text, month):
    found = re.search(r"\d[\d,]*", text)
    target = int(found.group().replace(",", "")) * 100 if found else 100_000  # ₹1,000 unless a number is given
    if not 0 < target <= 1_000_000_000:
        return "Please ask about an amount between ₹1 and ₹1 crore."
    # Use the last finished month, or this month if there isn't one.
    source = shift_month(month, -1)
    if not spending(rows, source):
        source = month
    flexible = [(name, amount) for name, amount in by_category(spending(rows, source)) if name in FLEXIBLE]
    possible = sum(int(amount * MOST_TO_CUT) for _, amount in flexible)
    if not possible:
        return f"I could not find flexible spending in {month_name(source)} to reduce."
    share = min(target / possible, 1)
    parts = [f"{name} by {money(round(amount * MOST_TO_CUT * share / 1000) * 1000)}" for name, amount in flexible
             if round(amount * MOST_TO_CUT * share / 1000)]
    if not parts:
        return f"{money(target)} is a small step: one snack less should cover it."
    plan = f"Based on {month_name(source)}, you could reduce {', '.join(parts)}."
    if target > possible:
        return (f"{plan} That saves about {money(possible // 100 * 100)}, which is less than {money(target)}. "
                "Larger cuts would be hard, so consider a longer plan or extra income.")
    return f"To save about {money(target)}: {plan[0].lower()}{plan[1:]}"


def goal_progress(db, user_id, today):
    goals = [goal for goal in read_goals(db, user_id, today) if not goal["complete"]]
    if not goals:
        return "You have no unfinished goals. You can create one on the Savings Goals page."
    parts = []
    for goal in goals:
        day = date.fromisoformat(goal["target_date"])
        need = "its target date has passed" if goal["overdue"] else (
            f"save about {money(round(goal['monthly'] * 100))} a month to finish by {day.day} {day:%B %Y}")
        parts.append(f"{goal['name']} is {goal['percent']:g}% complete ({need})")
    return ". ".join(parts) + "."


def budget_check(db, user_id, rows, month):
    budgets = read_plan(db, user_id, month)["budgets"]
    if not budgets:
        return "You have no category budgets yet. You can add them on the Budgets page."
    spent = dict(by_category(spending(rows, month)))
    close = [f"{name} ({spent.get(name, 0) / amount * 100:.0f}% used)" for name, amount in budgets.items()
             if spent.get(name, 0) / amount >= 0.7]
    if not close:
        return "Every category is below 70% of its budget. You are on track."
    return f"These budgets need attention: {', '.join(close)}."
