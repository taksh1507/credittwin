# <img src="public/logo.png" alt="CreditTwin" width="260">

**Test a card payment before you make it.**

CreditTwin turns your cash, bills and credit cards into a dated payment plan that protects due dates and lowers card utilisation, then stress-tests that plan before any money moves.

It is a demonstration built with fictional data. It connects to no bank or credit bureau, moves no money, and does not calculate, predict or guarantee a credit score.

## The problem

Credit advice usually stops at "pay on time and use less of your limit". A person still has to decide which card gets how much, when, and what happens if salary is late.

"Use less of your limit" also hides a real difference. In the sample household, ₹15,000 can all go to Card A, or be split ₹12,500 / ₹2,500. Both leave **55%** combined utilisation. If salary arrives a week late:

| | All to Card A | Split |
|---|---|---|
| Card B minimum | ₹1,500 still needed | Covered |
| Cash after dues | ₹3,500 (₹1,500 below the reserve) | ₹5,000 |

## The solution

CreditTwin replays every payment against a dated cash ledger. It suggests a payment that keeps your reserve and meets every minimum, shows what breaks under stress, proposes the smallest correction, and later compares your statements with what it forecast.

It supports the two habits it can actually influence: paying on time and using less of your limits. A credit score is optional. If you have one from a report, you can record it and later ones to see your history.

## Screenshots

| Credit health | Split a payment |
|---|---|
| ![Credit health with utilisation and next steps](docs/screenshots/desktop/07-health.png) | ![Payment split across two cards](docs/screenshots/desktop/11-split.png) |

| Late salary | Payment checklist |
|---|---|
| ![Late salary stress test with a suggested fix](docs/screenshots/desktop/15-late-salary.png) | ![Saved plan shown as a payment checklist](docs/screenshots/desktop/21-checklist.png) |

All 22 screens are in [desktop](docs/screenshots/desktop) and [mobile](docs/screenshots/mobile) sizes.

## Features

- **Four-step setup**: cash and reserve, income and bills, cards, payment choice.
- **Credit health**: utilisation per card and combined, minimums due, what to check next.
- **Improvement plan**: a dated payment calendar.
- **Simulator**: compare splits, pay now or wait, and work back from a utilisation goal.
- **Stress tests**: delayed salary and unexpected expenses, with the point at which each breaks.
- **Saved plans**: immutable snapshots, a payment checklist, revisions and deletion.
- **Verification**: record what posted and what your statement shows, then compare with the forecast.
- **Score history**: manual entries from dated reports.

## What makes it different

- **Due dates and cash come before percentages.** Two splits with equal utilisation are judged by their actual consequences.
- **Smallest correction.** For a fixed total, it moves the fewest paise between cards that makes the plan hold.
- **Verdicts come from replay.** A goal or suggestion is called safe only after the whole schedule passes the ledger.
- **Exact money.** Every amount is an integer number of paise.
- **It says what it does not know.** A missing limit or due date withholds the result instead of assuming zero.

## User journey

1. Choose **Try demo**, or **Start check** and enter your own made-up figures.
2. Read your credit health.
3. Open the improvement plan and save it.
4. Try a late salary or an extra expense, and apply a fix if one is offered.
5. Mark payments as made, then check them against a later statement.

**Three-minute reviewer path:** Try demo → How this helps your score → Stress tests → Late salary → Use this fix → Simulator → Split, set Card A to `13501` → Use this split → Improvement plan → Save plan → Mark paid → Progress.

## Architecture

```
Browser (React)  ──JSON, money as paise strings──▶  Route handlers (src/app/api)
  drafts in sessionStorage                            │ session, origin, size, validation
                                                      ▼
                                      Calculation engine (src/domain, BigInt)
                                                      │
                                      Prisma ──▶ PostgreSQL (plans, evidence, scores)
```

The engine imports no UI, database or network code. The server recalculates every figure it stores. See [architecture](docs/architecture.md).

## Technology

Next.js 16 (App Router) · React 19 · TypeScript (strict) · Zod · PostgreSQL · Prisma 6 · Vitest · Playwright

## Run it locally

Needs Node.js 22 or 24 and PostgreSQL binaries. Google Chrome is needed only for the browser tests.

```powershell
npm ci
```

```powershell
npm run setup
```

```powershell
npm run build
```

```powershell
npm run start
```

Open http://localhost:3100.

### Database setup

`npm run setup` creates a private PostgreSQL cluster in `.data/postgres` on `127.0.0.1:54329` with a random password, writes `DATABASE_URL` to `.env`, creates the application and `_test` databases, and applies migrations. It does not touch other databases. There is no seed step: sample data is in code.

### Environment variables

| Variable | Needed | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes (written by setup) | PostgreSQL connection string |
| `PG_BIN` | No | PostgreSQL `bin` folder, if it is not found automatically |
| `CREDITTWIN_PG_PORT` | No | Port of the private cluster (default `54329`); set before the first setup |
| `CREDITTWIN_PGDATA` | No | Data folder of the private cluster |

To use your own server, copy `.env.example` to `.env`, set `DATABASE_URL`, then run `npm run setup`. More in [deployment](docs/deployment.md).

## Development commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 3100 |
| `npm run lint`, `npm run typecheck` | ESLint and TypeScript |
| `npm run db:start`, `npm run db:stop` | Start or stop the private cluster |
| `npm run db:migrate` | Apply migrations |
| `npm run docs:summary` | Build `docs/assets/CreditTwin_Summary.pdf` locally (not committed) |
| `npm run package` | Zip the committed source |

## Tests

| Command | What it runs |
|---|---|
| `npm test` | Unit, acceptance, edge and invariant tests; no database |
| `npm run test:integration` | API and database tests in a separate `_test` database |
| `npm run build`, then `npm run test:e2e` | Browser tests on desktop and mobile; also retakes the screenshots |
| `npm run check` | All of the above, with lint and type check |

Results and coverage are in [testing](docs/testing.md).

## Security and privacy

Demo sessions use an opaque `HttpOnly`, `SameSite=Strict` cookie; only its hash is stored. Requests are validated, size-limited, origin-checked and rate-limited. Data expires after 7 days. These are demo boundaries, **not** user authentication. Enter made-up figures only. See [security and privacy](docs/security-and-privacy.md).

## Known limitations

- Manual entry only. No issuer, bank or bureau integration.
- No score prediction, and no claim about what causes a score to change.
- Interest, fees, new purchases, weekends and holidays are not modelled.
- Reporting dates are illustrative rules, not checked against any lender.
- One bank account and up to four cards. The forecast ends with the events you enter.
- No Content-Security-Policy or HSTS header. `npm run start` listens on all network interfaces.
- No hosted deployment. `docker-compose.yml` is provided but has not been run.
- Tested in Chrome only. No screen reader or automated contrast audit.
- Between about 840 and 1170 px wide, the header hides the "Sample data" / "Your entries" label.

## Documentation

- [Architecture](docs/architecture.md)
- [Financial engine](docs/financial-engine.md)
- [API reference](docs/api-reference.md)
- [Security and privacy](docs/security-and-privacy.md)
- [Testing](docs/testing.md)
- [Deployment](docs/deployment.md)
- [Submission note](docs/submission-note.md)

## Author

**Taksh Ashish Gandhi**, St. Francis Institute of Technology, Mumbai · [github.com/taksh1507](https://github.com/taksh1507)

Built for the Product Engineer Intern assignment from Vittancial Technovations Private Limited (Sure Financials): *create a solution that helps users improve their credit score.*

No open-source licence is granted.
