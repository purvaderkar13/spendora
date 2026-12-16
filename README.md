# Spendora

**Track Every Paisa. Own Every Dream.**

**Open it here:** <https://spendora-itnl.onrender.com> (the first visit can take about a minute)

A money companion for students. It tracks expenses against a monthly allowance, with
budgets, savings goals, charts and simple insights.

This is a learning project. Please use made-up data. Spendora never connects to a bank or
moves money, and **a flagged transaction is only a reminder to look again, not proof of fraud.**

## Set Up (Windows)

1. Install Python 3 from [python.org](https://www.python.org/downloads/).
2. Open a terminal in the project folder and run these one at a time:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python app.py
```

3. Open <http://127.0.0.1:5000>. Press `Ctrl+C` in the terminal to stop.

Next time, you only need `cd backend` and the last command. On Mac or Linux, use
`python3 -m venv .venv`, then `.venv/bin/python` in place of `.venv\Scripts\python`.

**To open it on another laptop on the same Wi-Fi**, start it with
`.venv\Scripts\python app.py share`. The terminal shows two addresses. On the other laptop, use the
one that is not `127.0.0.1`. Windows may ask whether to allow Python on this network. Everyone on
that Wi-Fi can then open the site, and the connection is not encrypted, so use only the demo or
invented passwords. Press `Ctrl+C` to stop sharing.

## Put It Online

Anyone can then open Spendora with a link, on any laptop or phone, without installing anything.

1. Open [render.com/deploy](https://render.com/deploy?repo=https://github.com/purvaderkar13/spendora) and
   sign in with GitHub.
2. Check that the plan is **Free**, then select **Apply** or **Deploy**.
3. After a few minutes, Render shows the website's address.

`render.yaml` holds the settings. The online version offers only the demo, without accounts. The free
plan sleeps when nobody visits, so the first visit can take about a minute. Demo changes are erased
whenever it restarts.

## Tests

To run the tests from the `backend` folder:

```powershell
.venv\Scripts\python -m unittest
```

## Two Ways In

- **Demo account, no login needed.** Explore Dashboard, the homepage buttons and every dashboard
  address open a private copy of the demo data. A yellow bar marks it as demo data.
- **Get Started** is optional. It creates an account with an empty dashboard. Start on **Budgets** by entering
  your monthly allowance. A forgotten password cannot be reset.

## The Pages

| Page | What it does |
|---|---|
| Overview | Allowance, spending, balance, savings, charts and recent activity |
| Transactions | Add, edit, delete, search and filter. Import or export a CSV |
| Budgets | Share the allowance between categories |
| Savings Goals | Goals, no-spend challenges and achievements |
| Analytics | Spending patterns for one month |
| Monthly Comparison | Any two months side by side |
| MoneyMate | Answers questions using fixed rules. It is not AI |
| Money Lent | Private records that stay in this browser |
| Settings | Name, password, theme, export and account deletion |

## How It Works

1. The browser asks Flask for `/api/state?month=2026-12`.
2. Flask checks the login cookie to see who is asking.
3. `summary.py` reads that person's records from the database and calculates every number.
4. Flask sends the results as JSON (structured text).
5. The JavaScript files turn the JSON into cards, charts and tables.

After every change, the browser asks for the results again. That is why all totals and
charts update together.

## The Main Calculations

| Number | Calculation |
|---|---|
| Available Balance | Monthly allowance + extra income − total spent |
| Safe to Spend Each Day | Available balance ÷ days left, including today |
| Budget used | Spent ÷ budget × 100 |
| Suggested monthly saving | Amount remaining ÷ months until the target date |

**Example:** with ₹10,000 allowance and ₹5,329 spent, ₹4,671 is available. With 16 days left,
that is about ₹291 a day.

- **Budget colors:** green below 70%, amber from 70%, red from 90%.
- **Savings are separate.** Adding money to a goal does not reduce the available balance.
- **A budget continues** into later months until you save a new one.
- **An unfinished month** is compared with the same days of the month before in the insights.
  The Monthly Comparison page uses full totals and says when a month is still in progress.

## Review Rules

- **Repeated:** the same date, description and amount appears more than once.
- **Unusually large:** more than 3 times the median (middle value) of its category, when the
  category has at least 5 expenses.

Two real bus tickets can look repeated, and a planned purchase can look large. A person decides.

## CSV Format

```csv
date,description,category,amount
2026-01-15,Canteen Lunch,Food,120
```

Dates are `YYYY-MM-DD`. Amounts are greater than 0, without commas or ₹. Every row is added as
an expense. If one row has a problem, nothing is imported. Importing the same file twice adds
its rows twice. Food, Transport, Travel, Education and Housing are matched to the Spendora
categories. Other names become custom categories.

## Where Data Is Stored

- **Accounts and records:** `backend/instance/visionex.db`, on the computer that runs Spendora.
  Passwords are stored only as a scrambled hash. The other records are not encrypted.
- **Money Lent and the theme:** in the browser's `localStorage`, never sent to the server.
- **Demo copies:** removed after a week, the next time someone opens a demo.

Don't share or upload the `backend/instance` folder. It also holds the key that protects logins.
The page fonts load from Google Fonts. Without internet, the site uses your computer's fonts.

`python app.py` is for use on your own computer. Offering real accounts on the internet would need
storage that is not erased, limits on login attempts and a way to reset passwords.

## Files

**Backend**

| File | Job |
|---|---|
| `app.py` | Starts Flask, serves the pages, handles sign-up and login |
| `api.py` | Saves and changes records for the signed-in person |
| `summary.py` | All dashboard calculations |
| `moneymate.py` | MoneyMate's rules |
| `analysis.py` | Reads CSV files and applies the review rules, with Pandas and NumPy |
| `validation.py` | Checks everything people type |
| `database.py` | The database tables |
| `demo.py` | Creates the demo data |
| `test_app.py`, `test_analysis.py` | Automatic tests |

**Frontend**

| File | Job |
|---|---|
| `index.html`, `home.js`, `home.css` | Homepage. `HOMEPAGE_DESIGN.md` explains how it should feel |
| `motion.js` | The spring that moves the homepage cards, the menus and the pop-up forms |
| `login.html`, `login.js` | Login and sign-up |
| `info.html` | Contact, privacy and terms |
| `app.html`, `app.css` | Dashboard layout and design |
| `app.js` | Loads data, switches pages, runs the menus |
| `overview.js`, `transactions.js`, `budgets.js`, `goals.js`, `analytics.js`, `moneymate.js`, `lending.js`, `settings.js` | One file for each page. `analytics.js` also runs Monthly Comparison |
| `charts.js` | The charts |
| `ui.js`, `helpers.js` | Shared tools |
| `style.css`, `theme.js`, `icons.svg` | Colors, themes and icons |

The `backups` folder holds earlier versions. It stays on the project laptop and is not on GitHub.

The main color is `#F6EBCE`. The light theme has a white background with cream cards and panels.
The dark theme uses the cream for text and buttons. Change colors at the top of `style.css`. The project folder and the database file keep
the earlier name, VisionEx, so that existing accounts still open.

## Who Presents What

- **S (presentation and research):** the student problem, the homepage, and why we use made-up data.
- **P (solution and design):** the dashboard pages, budget colors, themes and phone layout.
- **PR (programming):** the five steps in "How It Works", one calculation in `summary.py`, and one test.

**Demo:** select Explore Dashboard, add an expense and watch the balance change, open Budgets,
add money to a goal, ask MoneyMate a question, then switch to dark mode.
