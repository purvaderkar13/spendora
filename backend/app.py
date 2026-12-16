"""Spendora web server: starts Flask, serves the pages, and handles accounts."""

import os
import secrets
import sqlite3
import sys
from pathlib import Path
from urllib.parse import urlsplit

from flask import Flask, jsonify, request, session
from werkzeug.security import check_password_hash, generate_password_hash

import database
import demo
from analysis import analyze
from api import api, read_json
from database import get_db
from validation import InputError, clean_email, clean_password, clean_text

BACKEND = Path(__file__).resolve().parent
FRONTEND = BACKEND.parent / "frontend"
SAMPLE = BACKEND / "data" / "sample_transactions.csv"

# Checking a password against this takes the same time as checking a real one,
# so the response time doesn't reveal which emails have accounts.
UNUSED_HASH = generate_password_hash("not a real password")


def get_secret_key(folder):
    """Make a random key once. Flask uses it to sign the login cookie."""
    path = folder / "secret_key.txt"
    if not path.exists():
        path.write_text(secrets.token_hex(32), encoding="utf-8")
    return path.read_text(encoding="utf-8")


def start_session(user_id):
    session.clear()
    session["user_id"] = user_id
    session.permanent = True  # stay signed in for 31 days


def create_app(data_folder=BACKEND / "instance", online=False):
    """online=True is for the public website. It offers only the demo, because free hosting
    erases saved files whenever the site restarts, and accounts would be lost."""
    data_folder = Path(data_folder)
    data_folder.mkdir(exist_ok=True)

    # Flask also serves the files in the frontend folder.
    app = Flask(__name__, static_folder=str(FRONTEND), static_url_path="")
    app.config.update(
        DATABASE=str(data_folder / "visionex.db"),
        SECRET_KEY=get_secret_key(data_folder),
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=online,  # the public website always uses https
        MAX_CONTENT_LENGTH=2 * 1024 * 1024,  # uploads up to 2 MB
    )
    database.init_app(app)
    app.register_blueprint(api)

    @app.before_request
    def block_other_sites():
        """Refuse changes that another website tries to send on a person's behalf."""
        origin = request.headers.get("Origin")
        if request.method != "GET" and origin and urlsplit(origin).netloc != request.host:
            return jsonify(error="This request came from another website."), 403

    @app.get("/")
    def home():
        return app.send_static_file("index.html")

    # ---------- Accounts ----------

    @app.before_request
    def demo_only():
        if online and request.path in ("/api/signup", "/api/login"):
            raise InputError("This website offers only the demo, so accounts are turned off.")

    @app.get("/api/me")
    def me():
        user = get_db().execute(
            "SELECT name, is_demo FROM users WHERE id = ?", (session.get("user_id"),)
        ).fetchone()
        return jsonify(user=dict(user) if user else None, demo_only=online)

    @app.post("/api/signup")
    def signup():
        data = read_json()
        name = clean_text(data.get("name"), "Name", 60)
        email = clean_email(data.get("email"))
        password = clean_password(data.get("password"))
        db = get_db()
        try:
            # Only a scrambled "hash" is stored, never the password itself.
            cursor = db.execute(
                "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
                (name, email, generate_password_hash(password)),
            )
        except sqlite3.IntegrityError:
            raise InputError("An account with this email already exists. Please log in.")
        db.commit()
        start_session(cursor.lastrowid)
        return jsonify(ok=True), 201

    @app.post("/api/login")
    def login():
        data = read_json()
        email, password = data.get("email"), data.get("password")
        if not isinstance(email, str) or not isinstance(password, str):
            raise InputError("Email and password are required.")
        user = get_db().execute(
            "SELECT id, password_hash FROM users WHERE email = ?", (email.strip().lower(),)
        ).fetchone()
        correct = check_password_hash(user["password_hash"] if user else UNUSED_HASH, password)
        if not user or not correct:
            return jsonify(error="The email or password is incorrect."), 401
        start_session(user["id"])
        return jsonify(ok=True)

    @app.post("/api/logout")
    def logout():
        session.clear()
        return jsonify(ok=True)

    @app.post("/api/demo")
    def start_demo():
        """Open a private copy of the sample data. Anyone signed in stays signed in."""
        db = get_db()
        user = db.execute("SELECT id FROM users WHERE id = ?", (session.get("user_id"),)).fetchone()
        if user is None:
            start_session(demo.create_demo_user(db))
        return jsonify(ok=True)

    # ---------- CSV analysis without an account (from the first version) ----------

    def send_analysis(file):
        try:
            return jsonify(analyze(file, request.args.get("month", "")))
        except ValueError as error:
            raise InputError(str(error))

    @app.get("/api/sample")
    def sample():
        return send_analysis(SAMPLE)

    @app.post("/api/analyze")
    def analyze_upload():
        file = request.files.get("file")
        if file is None or file.filename == "":
            raise InputError("Please select a CSV file.")
        return send_analysis(file)

    # ---------- Errors ----------

    @app.errorhandler(InputError)
    def bad_input(error):
        return jsonify(error=str(error)), 400

    @app.errorhandler(413)
    def file_too_large(_error):
        return jsonify(error="The file exceeds the 2 MB limit."), 413

    return app


if __name__ == "__main__":
    # Normally only this computer can open the site. "python app.py share" also lets
    # other devices on the same Wi-Fi open it.
    share = "share" in sys.argv[1:]
    if "online" in sys.argv[1:]:
        # The hosting service uses this (see render.yaml). Waitress is made for real visitors.
        from waitress import serve
        serve(create_app(online=True), host="0.0.0.0", port=int(os.environ.get("PORT", 8000)))
    else:
        create_app().run(host="0.0.0.0" if share else "127.0.0.1", port=5000)
