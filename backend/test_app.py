"""Tests for accounts, saved records and calculations. Each test uses its own empty database."""

import io
import tempfile
import unittest
from contextlib import closing
from datetime import date, timedelta
import sqlite3

import demo
import summary
from app import create_app

TODAY = date.today()
MONTH = TODAY.strftime("%Y-%m")


class AppTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.app = create_app(folder.name)
        self.user = self.sign_up("a@example.com")

    def sign_up(self, email):
        client = self.app.test_client()
        reply = client.post("/api/signup", json={"name": "Asha", "email": email, "password": "test-pass-1"})
        self.assertEqual(reply.status_code, 201)
        return client

    def add(self, client=None, **changes):
        values = {"type": "expense", "amount": "120.50", "description": "Lunch", "category": "Food & Canteen",
                  "date": TODAY.isoformat(), "method": "UPI"} | changes
        return (client or self.user).post("/api/transactions", json=values)

    def state(self, client=None, month=MONTH):
        return (client or self.user).get(f"/api/state?month={month}").json

    def save_budget(self, allowance, categories, month=MONTH):
        return self.user.put("/api/budget", json={"month": month, "allowance": allowance, "categories": categories})

    # Accounts

    def test_new_account_is_empty(self):
        state = self.state()
        self.assertEqual((state["spent"], state["available"], state["transactions"]), (0, 0, []))

    def test_login_logout_and_wrong_password(self):
        self.user.post("/api/logout")
        self.assertEqual(self.user.get("/api/state").status_code, 401)
        login = {"email": "A@example.com ", "password": "wrong-pass"}
        self.assertEqual(self.user.post("/api/login", json=login).status_code, 401)
        login["password"] = "test-pass-1"
        self.assertEqual(self.user.post("/api/login", json=login).status_code, 200)
        self.assertEqual(self.user.get("/api/state").status_code, 200)

    def test_signup_checks(self):
        for name, email, password in [("", "b@example.com", "test-pass-1"), ("B", "wrong", "test-pass-1"),
                                      ("B", "b@example.com", "short"), ("B", "a@example.com", "test-pass-1")]:
            reply = self.app.test_client().post(
                "/api/signup", json={"name": name, "email": email, "password": password})
            self.assertEqual(reply.status_code, 400)

    def test_users_cannot_touch_each_others_records(self):
        self.add()
        row_id = self.state()["transactions"][0]["id"]
        other = self.sign_up("b@example.com")
        self.assertEqual(self.state(other)["transactions"], [])
        self.assertEqual(other.delete(f"/api/transactions/{row_id}").status_code, 400)
        self.assertEqual(len(self.state()["transactions"]), 1)

    def test_password_change(self):
        self.assertEqual(self.user.put("/api/password", json={"current": "no", "password": "new-pass-1"}).status_code, 400)
        self.assertEqual(
            self.user.put("/api/password", json={"current": "test-pass-1", "password": "new-pass-1"}).status_code, 200)

    def test_delete_account_removes_everything(self):
        self.add()
        self.user.delete("/api/profile")
        with closing(sqlite3.connect(self.app.config["DATABASE"])) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM transactions").fetchone()[0], 0)

    def test_other_websites_are_refused(self):
        reply = self.user.post("/api/logout", headers={"Origin": "https://other.example"})
        self.assertEqual(reply.status_code, 403)

    def test_public_website_offers_only_the_demo(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        visitor = create_app(folder.name, online=True).test_client()
        details = {"name": "Asha", "email": "c@example.com", "password": "test-pass-1"}
        for address in ("/api/signup", "/api/login"):
            self.assertEqual(visitor.post(address, json=details).status_code, 400)
        reply = visitor.post("/api/demo", base_url="https://spendora.example")
        self.assertIn("Secure", reply.headers["Set-Cookie"])
        self.assertTrue(visitor.get("/api/state", base_url="https://spendora.example").json["user"]["is_demo"])

    # Transactions and budgets

    def test_expense_updates_totals(self):
        self.save_budget(1000, {"Food & Canteen": 200})
        self.add()
        self.add(type="income", amount=500, description="Tutoring")
        state = self.state()
        self.assertEqual((state["spent"], state["income"], state["available"]), (120.5, 500, 1379.5))
        self.assertEqual(state["budgets"][0]["percent"], 60.2)
        row_id = next(row["id"] for row in state["transactions"] if row["type"] == "expense")
        self.user.delete(f"/api/transactions/{row_id}")
        self.assertEqual(self.state()["available"], 1500)

    def test_bad_transactions_are_refused(self):
        tomorrow = (TODAY + timedelta(days=1)).isoformat()
        for change in [{"amount": -5}, {"amount": 0}, {"amount": "abc"}, {"amount": "nan"}, {"amount": 1.005},
                       {"amount": 1e12}, {"date": tomorrow}, {"date": "2026-02-30"}, {"description": " "},
                       {"method": "Barter"}, {"category": ""}, {"type": "gift"}]:
            self.assertEqual(self.add(**change).status_code, 400, change)
        self.assertEqual(self.state()["transactions"], [])

    def test_budgets_cannot_exceed_allowance(self):
        self.assertEqual(self.save_budget(1000, {"Shopping": 600, "Savings": 400}).status_code, 200)
        self.assertEqual(self.save_budget(1000, {"Shopping": 600, "Savings": 401}).status_code, 400)
        self.assertEqual(self.state()["plan"]["unallocated"], 0)

    def test_budget_colours(self):
        self.assertEqual([summary.budget_status(used) for used in (69.9, 70, 89.9, 90, 120)],
                         ["good", "warning", "warning", "danger", "danger"])

    def test_plan_continues_until_changed(self):
        before = summary.shift_month(MONTH, -2)
        self.save_budget(800, {}, month=before)
        self.assertEqual(self.state()["plan"]["allowance"], 800)
        self.save_budget(900, {})
        self.assertEqual(self.state(month=before)["plan"]["allowance"], 800)

    def test_similar_category_names_are_joined(self):
        self.add(category="Gym")
        self.add(category="gym")
        self.assertEqual(len(self.state()["by_category"]), 1)
        self.save_budget(1000, {"Yoga": 200})
        self.add(category="yoga")
        self.assertEqual(self.state()["budgets"][0]["spent"], 120.5)

    # CSV

    def test_import_then_export(self):
        text = "date,description,category,amount\n2026-01-02,Lunch,Food,100\n2026-01-03,=1+1,Pets,50.5\n"
        reply = self.user.post("/api/import", data={"file": (io.BytesIO(text.encode()), "a.csv")})
        self.assertEqual((reply.status_code, reply.json), (201, {"added": 2}))
        exported = self.user.get("/api/export").text
        self.assertIn("2026-01-02,Lunch,Food & Canteen,100.00", exported)
        self.assertIn("'=1+1", exported)

    def test_bad_import_adds_nothing(self):
        text = "date,description,category,amount\n2026-01-02,Lunch,Food,100\n2026-01-03,Tea,Food,-5\n"
        reply = self.user.post("/api/import", data={"file": (io.BytesIO(text.encode()), "a.csv")})
        self.assertEqual(reply.status_code, 400)
        self.assertEqual(self.state()["transactions"], [])

    # Goals and challenges

    def test_goal_progress(self):
        goal = {"name": "Trip", "target": 1000, "saved": 250, "icon": "plane",
                "target_date": (TODAY + timedelta(days=200)).isoformat()}
        self.assertEqual(self.user.post("/api/goals", json=goal).status_code, 201)
        saved = self.state()["goals"][0]
        self.user.post(f"/api/goals/{saved['id']}/contributions", json={"amount": 750})
        saved = self.state()["goals"][0]
        self.assertEqual((saved["saved"], saved["percent"], saved["complete"]), (1000, 100, True))
        self.user.put(f"/api/goals/{saved['id']}", json=goal | {"saved": 100})
        self.assertEqual(self.state()["savings_total"], 100)
        self.assertEqual(self.user.post("/api/goals", json=goal | {"target_date": "2020-01-01"}).status_code, 400)

    def test_challenge_ends_after_an_expense(self):
        self.assertEqual(self.user.post("/api/challenges", json={"days": 4}).status_code, 400)
        self.user.post("/api/challenges", json={"days": 3})
        self.assertEqual(self.state()["challenges"][0]["status"], "active")
        self.assertEqual(self.user.post("/api/challenges", json={"days": 3}).status_code, 400)
        self.add()
        self.assertEqual(self.state()["challenges"][0]["status"], "ended")

    # Text, demo data and MoneyMate

    def test_money_text(self):
        self.assertEqual([summary.money(value) for value in (0, 6050, 12500000, -100000)],
                         ["₹0", "₹60.50", "₹1,25,000", "-₹1,000"])

    def test_demo_works_on_any_day(self):
        for today in (date(2026, 1, 1), date(2026, 3, 31), date(2028, 2, 29), date(2026, 12, 16)):
            with self.app.app_context():
                from database import get_db
                db = get_db()
                user = db.execute("SELECT * FROM users WHERE id = ?", (demo.create_demo_user(db, today),)).fetchone()
                state = summary.build_state(db, user, today.strftime("%Y-%m"), today)
                self.assertTrue(state["user"]["is_demo"])
                self.assertEqual(state["available"],
                                 round(state["plan"]["allowance"] + state["income"] - state["spent"], 2))
                self.assertEqual(state["challenges"][0]["status"], "completed")
                self.assertGreaterEqual(state["plan"]["unallocated"], 0)

    def test_moneymate_answers(self):
        self.assertIn("no expenses yet", self.ask(self.user, "Where did my money go?"))
        client = self.app.test_client()
        client.post("/api/demo")
        for question in ["Where did most of my money go?", "How much can I spend this week?",
                         "Which category increased this month?", "How can I save ₹1,000 next month?",
                         "Compare my last two months.", "How are my goals?", "Check my budgets", "food?"]:
            self.assertNotIn("I can answer questions", self.ask(client, question), question)
        self.assertIn("I can answer questions", self.ask(client, "Tell me a joke"))

    def ask(self, client, question):
        return client.post("/api/moneymate", json={"question": question}).json["answer"]


if __name__ == "__main__":
    unittest.main()
