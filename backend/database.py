"""The SQLite database: one file that stores every account and its records.

Money is stored as whole paise (₹1 = 100 paise), because whole numbers add up exactly.
"""

import sqlite3

from flask import current_app, g

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE,              -- empty for demo accounts
    password_hash TEXT,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
    amount INTEGER NOT NULL CHECK (amount > 0),
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    date TEXT NOT NULL,             -- YYYY-MM-DD
    method TEXT NOT NULL,
    need TEXT NOT NULL DEFAULT '',  -- 'Need', 'Want' or empty
    notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS transactions_by_user ON transactions (user_id, date);

-- A month without its own plan uses the most recent earlier plan.
CREATE TABLE IF NOT EXISTS allowances (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month TEXT NOT NULL,            -- YYYY-MM
    amount INTEGER NOT NULL CHECK (amount >= 0),
    PRIMARY KEY (user_id, month)
);
CREATE TABLE IF NOT EXISTS budgets (
    user_id INTEGER NOT NULL,
    month TEXT NOT NULL,
    category TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK (amount > 0),
    PRIMARY KEY (user_id, month, category),
    FOREIGN KEY (user_id, month) REFERENCES allowances(user_id, month) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS goals (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    target INTEGER NOT NULL CHECK (target > 0),
    target_date TEXT NOT NULL,
    icon TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- The saved amount of a goal is the sum of its contributions.
CREATE TABLE IF NOT EXISTS contributions (
    id INTEGER PRIMARY KEY,
    goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL,        -- negative when a saved amount is corrected downwards
    date TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS challenges (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    days INTEGER NOT NULL,
    start_date TEXT NOT NULL
);
"""


def get_db():
    """Open the database once for each request."""
    if "db" not in g:
        g.db = sqlite3.connect(current_app.config["DATABASE"])
        g.db.row_factory = sqlite3.Row  # lets us write row["name"]
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


def close_db(_error=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_app(app):
    app.teardown_appcontext(close_db)
    with app.app_context():
        get_db().executescript(SCHEMA)
