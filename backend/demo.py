"""Creates a demo account filled with invented data, so people can explore without signing up."""

import random
from datetime import date, timedelta

from summary import days_in, shift_month

# description, category, payment method, need or want, lowest ₹, highest ₹, times a month
HABITS = [
    ("Canteen Lunch", "Food & Canteen", "UPI", "Need", 80, 130, 9),
    ("Coffee", "Food & Canteen", "Cash", "Want", 40, 70, 6),
    ("Dinner With Friends", "Food & Canteen", "UPI", "Want", 180, 320, 2),
    ("Metro Card", "Travel & Transport", "UPI", "Need", 100, 200, 2),
    ("Auto Ride", "Travel & Transport", "Cash", "Want", 50, 110, 4),
    ("Online Order", "Shopping", "Debit Card", "Want", 250, 600, 2),
    ("Movie Ticket", "Entertainment", "UPI", "Want", 180, 280, 1),
    ("Stationery", "College Supplies", "Cash", "Need", 40, 150, 3),
]
# description, category, payment method, need or want, ₹, day of the month
MONTHLY = [
    ("Hostel Mess Fee", "Hostel & Accommodation", "UPI", "Need", 2500, 2),
    ("Bus Pass", "Travel & Transport", "UPI", "Need", 300, 3),
    ("Music Subscription", "Subscriptions", "Debit Card", "Want", 59, 5),
]
BUDGETS = {
    "Hostel & Accommodation": 2900, "Food & Canteen": 2500, "Travel & Transport": 1100, "Shopping": 900,
    "Savings": 1000, "College Supplies": 400, "Entertainment": 400, "Subscriptions": 100, "Emergency Fund": 500,
}
# name, target, icon, description, months from now, saved each month (oldest first)
GOALS = [
    ("New Headphones", 3000, "headphones", "For music and online classes", 1, [600, 600, 600, 600, 600, 0]),
    ("College Trip", 5000, "plane", "Trip with classmates", 4, [0, 300, 400, 400, 400, 500]),
    ("Emergency Fund", 10000, "shield", "For unexpected costs", 10, [200, 200, 300, 300, 300, 300]),
]


def create_demo_user(db, today=None):
    today = today or date.today()
    # Demo copies are temporary. Remove those older than a week.
    db.execute("DELETE FROM users WHERE is_demo = 1 AND created < datetime('now', '-7 days')")
    user_id = db.execute("INSERT INTO users (name, is_demo) VALUES ('Demo Student', 1)").lastrowid

    this_month = today.strftime("%Y-%m")
    months = [shift_month(this_month, step) for step in range(-5, 1)]
    chance = random.Random(7)  # the same "random" data every time

    def add(month, day, kind, amount, description, category, method, need=""):
        when = date(int(month[:4]), int(month[5:]), day)
        if when <= today:
            db.execute(
                """INSERT INTO transactions (user_id, type, amount, description, category, date, method, need)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                (user_id, kind, amount * 100, description, category, when.isoformat(), method, need))

    for month in months:
        for description, category, method, need, amount, day in MONTHLY:
            add(month, day, "expense", amount, description, category, method, need)
        for description, category, method, need, low, high, times in HABITS:
            # Days 20 to 22 stay empty for the finished no-spend challenge below.
            free_days = [day for day in range(1, days_in(month) + 1) if day not in (20, 21, 22)]
            for day in sorted(chance.sample(free_days, times)):
                add(month, day, "expense", round(chance.randint(low, high), -1), description, category, method, need)

    last_month = months[-2]
    add(last_month, 12, "income", 1000, "Tutoring", "Income", "UPI")
    add(last_month, 15, "expense", 150, "Canteen Snacks", "Food & Canteen", "UPI", "Want")  # repeated on purpose
    add(last_month, 15, "expense", 150, "Canteen Snacks", "Food & Canteen", "UPI", "Want")
    add(months[-3], 18, "expense", 1450, "Running Shoes", "Shopping", "Debit Card", "Want")  # large on purpose

    db.execute("INSERT INTO allowances VALUES (?, ?, ?)", (user_id, months[0], 10000 * 100))
    db.executemany("INSERT INTO budgets VALUES (?, ?, ?, ?)",
                   [(user_id, months[0], name, amount * 100) for name, amount in BUDGETS.items()])

    for name, target, icon, description, months_ahead, savings in GOALS:
        goal_id = db.execute(
            "INSERT INTO goals (user_id, name, target, target_date, icon, description) VALUES (?, ?, ?, ?, ?, ?)",
            (user_id, name, target * 100, f"{shift_month(this_month, months_ahead)}-28", icon, description)).lastrowid
        for month, amount in zip(months, savings):
            if amount:
                when = min(f"{month}-04", today.isoformat())
                db.execute("INSERT INTO contributions (goal_id, amount, date) VALUES (?, ?, ?)",
                           (goal_id, amount * 100, when))

    db.execute("INSERT INTO challenges (user_id, days, start_date) VALUES (?, 3, ?)", (user_id, f"{last_month}-20"))
    db.commit()
    return user_id
