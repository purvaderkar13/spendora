"""Checks everything a person types before it reaches the database."""

import re
from datetime import date
from decimal import Decimal, InvalidOperation

MAX_AMOUNT = 10_000_000  # ₹1 crore


class InputError(ValueError):
    """A problem the person can fix. app.py sends the message to the browser."""


def clean_text(value, label, limit, required=True):
    text = value.strip() if isinstance(value, str) else ""
    if required and not text:
        raise InputError(f"{label} is required.")
    if len(text) > limit:
        raise InputError(f"{label} must be {limit} characters or fewer.")
    return text


def clean_email(value):
    email = clean_text(value, "Email", 254).lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise InputError("Email must look like name@example.com.")
    return email


def clean_password(value):
    if not isinstance(value, str) or not 8 <= len(value) <= 128:
        raise InputError("Password must have 8 to 128 characters.")
    return value


def clean_money(value, label, allow_zero=False):
    """Turn rupees such as 120.50 into whole paise such as 12050."""
    try:
        amount = Decimal(str(value).strip())
    except InvalidOperation:
        raise InputError(f"{label} must be a number.")
    if not amount.is_finite():
        raise InputError(f"{label} must be a number.")
    if amount < 0 or (amount == 0 and not allow_zero):
        raise InputError(f"{label} must be {'0 or more' if allow_zero else 'greater than 0'}.")
    if amount > MAX_AMOUNT:
        raise InputError(f"{label} must be ₹1 crore or less.")
    if amount != round(amount, 2):
        raise InputError(f"{label} can have at most two decimal places.")
    return int(amount * 100)


def clean_date(value, label, latest=None):
    try:
        day = date.fromisoformat(value)
    except (TypeError, ValueError):
        raise InputError(f"{label} must be a valid date.")
    if day.year < 2000:
        raise InputError(f"{label} must be in the year 2000 or later.")
    if latest and day > latest:
        raise InputError(f"{label} cannot be in the future.")
    return day.isoformat()


def clean_month(value, today):
    """Accept months like 2026-03, up to the current month."""
    if not isinstance(value, str) or not re.fullmatch(r"20\d\d-(0[1-9]|1[0-2])", value):
        raise InputError("Month must look like 2026-03.")
    if value > today.strftime("%Y-%m"):
        raise InputError("Month cannot be in the future.")
    return value


def clean_choice(value, label, choices):
    if value not in choices:
        raise InputError(f"{label} must be one of: {', '.join(c for c in choices if c)}.")
    return value
