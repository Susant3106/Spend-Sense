# Spend Sense

A full-stack expense tracker. Users register, log in, record expenses by category, set monthly budgets per category, and see spending summaries as charts. Every request is scoped to the signed-in user.

**Live demo:** https://spendsense-iota-three.vercel.app
**API health check:** https://spendsense-api-48xp.onrender.com/health

![App screenshot](docs/screenshot.png)

## Tech stack

- **Frontend:** React (Create React App), React Router, Axios, Chart.js (react-chartjs-2)
- **Backend:** Node.js, Express 5, MongoDB Atlas (Mongoose 9)
- **Auth:** JWT, bcryptjs, input validation on register and login
- **Tests:** Jest, Supertest, mongodb-memory-server (10 tests)
- **Hosting:** Vercel (frontend), Render (backend), MongoDB Atlas (database)

## Features

- Register and log in with email and password (passwords hashed with bcrypt, JWT for sessions)
- Add, edit and delete expenses with categories, a category filter and pagination
- Monthly totals and per-category totals, computed in MongoDB with aggregation pipelines
- Bar chart (monthly trend) and pie chart (categories) on the Reports page
- Monthly budgets per category with spent, remaining, percent used and an over-budget flag

## Security and data safety

- Every query includes the signed-in user's ID. Another user's expense or budget returns 404, the same as an ID that does not exist.
- Expense updates accept only five fields (title, amount, category, date, description). A client cannot change `userId` or anything else.
- Register and login validate input (valid email, password of 8 to 72 characters, name length) and return clean 400 errors. Duplicate emails are rejected in any letter case.
- Update and delete check ownership and apply the change in a single database query.

## Benchmark: expense history query

Query: the 20 newest expenses of one user, `find({ userId }).sort({ date: -1 }).limit(20)`. Data: 50,000 expenses (10 users x 5,000), MongoDB Atlas free tier. Measured with `explain("executionStats")`, median of runs 2 to 4 (the first run is a warm-up).

| | Before | After |
|---|---|---|
| Index | none (only `_id`) | compound `{ userId: 1, date: -1 }` |
| Scan type | COLLSCAN | IXSCAN |
| Documents examined | 50,000 | 20 |
| Server execution time | 37 ms | under 1 ms (reported as 0 ms) |

MongoDB reports whole milliseconds, so "0 ms" means under one millisecond. Timings on a shared free-tier cluster vary from run to run. The drop in documents examined is the more reliable number. The live database also holds this benchmark data under test accounts with `@bench.test` emails.

Reproduce it with the scripts in `backend/scripts`:

```bash
cd backend
node scripts/seed.js      # creates 50,000 test expenses (refuses to run unless the database is named "spendsense")
node scripts/explain.js   # prints scan type, documents examined and execution time
```

## API overview

All routes except register, login and health need `Authorization: Bearer <token>`.

| Method and path | Purpose |
|---|---|
| `POST /api/auth/register`, `POST /api/auth/login` | Create an account, get a token |
| `GET /api/expenses?page=1&limit=20&category=Food` | One page of expenses, newest first. Returns `{ expenses, page, limit, total, pages }`. Limit is capped at 100. |
| `POST /api/expenses`, `PUT /api/expenses/:id`, `DELETE /api/expenses/:id` | Add, update (allowlisted fields) and delete |
| `GET /api/expenses/summary/monthly`, `GET /api/expenses/summary/category` | Aggregated totals |
| `GET /api/budgets?month=12&year=2026` | Budgets with spent and remaining for a month (default: current month) |
| `PUT /api/budgets`, `DELETE /api/budgets/:category` | Set or remove a monthly limit |

## Run it locally

You need Node 18 or newer and a MongoDB Atlas connection string.

```bash
git clone https://github.com/Susant3106/Spend-Sense.git
cd Spend-Sense

# backend
cd backend
npm install
cp .env.example .env        # then fill in MONGO_URI and JWT_SECRET
npm run dev                 # http://localhost:5000

# frontend (new terminal)
cd frontend
npm install
cp .env.example .env        # REACT_APP_API_URL, leave as is for local development
npm start                   # http://localhost:3000
```

Run the tests with `cd backend && npm test`. They use an in-memory MongoDB and need no keys. The first run downloads a MongoDB binary.

## Known limitations

- **Free-tier hosting:** the Render server sleeps when idle, so the first request after a quiet period can take up to a minute.
- **No rate limiting** on the login and register routes yet, and no email verification or password reset.
- **Token storage:** the JWT is kept in the browser's localStorage and lasts 7 days with no revocation. An XSS bug would expose it.
- **Pagination uses skip and limit**, which gets slower on very deep pages. Cursor-based pagination would fix that.
- **Budgets are per calendar month (UTC)** with no rollover, and there are no alerts or notifications.
- **The summary endpoints aggregate every expense a user has.** That is fine at this scale but is not paginated.