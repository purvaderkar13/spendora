"""Spendora CSV analysis: reads a CSV, summarizes spending, and flags transactions.

This file knows nothing about web pages. It only works with data.
"""

import numpy as np
import pandas as pd

REQUIRED_COLUMNS = ["date", "description", "category", "amount"]

# Change these two numbers to make the "unusually large" rule stricter or looser.
LARGE_MULTIPLIER = 3
MIN_CATEGORY_COUNT = 5

RULES = [
    "Repeated: the same date, description and amount appears more than once.",
    f"Unusually large: the amount is more than {LARGE_MULTIPLIER} times the median "
    f"(middle value) for its category. The category needs at least "
    f"{MIN_CATEGORY_COUNT} transactions.",
]


def load_transactions(file):
    """Read a CSV, check it, and return a clean table (a Pandas DataFrame)."""
    try:
        # Read everything as text first, so we can check each value ourselves.
        table = pd.read_csv(
            file, dtype=str, keep_default_na=False, index_col=False,
            encoding="utf-8-sig",
        )
    except (pd.errors.EmptyDataError, pd.errors.ParserError, UnicodeDecodeError):
        raise ValueError("The file could not be read. Please save it as a UTF-8 CSV.")

    # " Amount " and "amount" should both work.
    table.columns = table.columns.str.strip().str.lower()

    missing = [name for name in REQUIRED_COLUMNS if name not in table.columns]
    if missing:
        raise ValueError("Missing required columns: " + ", ".join(missing).title() + ".")
    if table.columns.duplicated().any():
        raise ValueError("Each column name must appear only once in the CSV.")
    if table.empty:
        raise ValueError("The CSV does not contain any transactions.")

    table = table[REQUIRED_COLUMNS].copy()
    table["description"] = table["description"].str.strip().replace("", "No description")
    table["category"] = (
        table["category"].str.strip().str.title().replace("", "Uncategorized")
    )

    # errors="coerce" turns a value that cannot be read into an empty value.
    table["date"] = pd.to_datetime(
        table["date"].str.strip(), format="%Y-%m-%d", errors="coerce"
    )
    table["amount"] = pd.to_numeric(table["amount"], errors="coerce").round(2)

    check_rows(table["date"].isna(), "requires a date in YYYY-MM-DD format, such as 2026-01-31")
    good_amount = np.isfinite(table["amount"]) & (table["amount"] > 0)
    check_rows(~good_amount, "requires an amount greater than 0, without commas or symbols")
    return table


def check_rows(is_bad, message):
    """Stop with a helpful message if any row is marked as bad."""
    if is_bad.any():
        first_bad = int(np.argmax(is_bad.to_numpy())) + 1
        raise ValueError(f"Transaction {first_bad} {message}.")


def add_flags(table):
    """Add two True/False columns, one for each rule."""
    table = table.copy()

    # Rule 1: repeated. Ignore capital letters when comparing descriptions.
    compare = table[["date", "description", "amount"]].copy()
    compare["description"] = compare["description"].str.lower()
    table["is_repeated"] = compare.duplicated(keep=False)

    # Rule 2: unusually large, compared with others in the same category.
    amounts = table.groupby("category")["amount"]
    table["median"] = amounts.transform("median")
    enough_data = amounts.transform("count") >= MIN_CATEGORY_COUNT
    is_big = table["amount"] > LARGE_MULTIPLIER * table["median"]
    table["is_large"] = np.logical_and(enough_data, is_big)
    return table


def flag_reasons(row):
    """Explain why one row was flagged. The list is empty if it was not."""
    reasons = []
    if row["is_repeated"]:
        reasons.append("Repeated: same date, description and amount")
    if row["is_large"]:
        times = row["amount"] / row["median"]
        reasons.append(f"Unusually large: {times:.1f} times the category median")
    return reasons


def total_by(table, column):
    """Add up the amounts for each value in a column ("category" or "month")."""
    totals = table.groupby(column)["amount"].sum()
    return [
        {"name": name, "total": round(float(total), 2)}
        for name, total in totals.items()
    ]


def analyze(file, month=""):
    """Run every step and return plain data that Flask can send as JSON.

    month is text like "2026-01". Leave it empty to include every month.
    """
    # Flag first and filter second, so each flag is based on the whole file.
    table = add_flags(load_transactions(file))
    table["month"] = table["date"].dt.strftime("%Y-%m")
    by_month = total_by(table, "month")  # always every month, for comparison

    if month:
        table = table[table["month"] == month]
        if table.empty:
            raise ValueError("There are no transactions for that month.")

    flagged = []
    for _, row in table[table["is_repeated"] | table["is_large"]].iterrows():
        flagged.append({
            "date": row["date"].strftime("%Y-%m-%d"),
            "description": row["description"],
            "category": row["category"],
            "amount": float(row["amount"]),
            "reasons": flag_reasons(row),
        })

    by_category = total_by(table, "category")
    by_category.sort(key=lambda item: item["total"], reverse=True)

    return {
        "total": round(float(table["amount"].sum()), 2),
        "count": len(table),
        "by_category": by_category,
        "by_month": by_month,
        "flagged": flagged,
        "rules": RULES,
    }
