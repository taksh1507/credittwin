<div align="center">

<img src="public/logo.png" alt="CreditTwin logo" width="320">

# CreditTwin

**A Digital Twin for Better Credit Health**

*Understand your credit. Simulate your decisions. Build a better financial future.*

**Live application: [credittwin.vercel.app](https://credittwin.vercel.app/)** (choose **Try demo**; use made-up figures only)

[![CI](https://github.com/taksh1507/credittwin/actions/workflows/ci.yml/badge.svg)](https://github.com/taksh1507/credittwin/actions/workflows/ci.yml)

![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-20232a?logo=react&logoColor=61dafb)
![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-14%2B-4169e1?logo=postgresql&logoColor=white)
![Prisma 6](https://img.shields.io/badge/Prisma-6-2d3748?logo=prisma&logoColor=white)
![Vitest 4](https://img.shields.io/badge/Vitest-4-6e9f18?logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-1.66-2ead33)

</div>

---

## Product overview

CreditTwin is an intelligent credit health and financial decision-support platform designed to help users improve their credit health through personalised payment planning, financial simulations, risk assessment and progress verification.

Instead of simply displaying a credit score, CreditTwin helps users understand the potential consequences of their financial decisions before making them.

Its deterministic financial engine evaluates available cash, income, expenses, credit card balances, payment deadlines and emergency reserves to generate actionable improvement strategies.

CreditTwin focuses on two important credit health factors: **payment behaviour** and **credit utilisation**. It does not predict or guarantee credit score increases. It is a demonstration application: it connects to no bank or credit bureau and moves no money.

## The problem

- **A score is not a next step.** Knowing the number does not say what to do about it.
- **Generic advice ignores constraints.** "Use less of your limit" takes no account of your income, bills or cash.
- **Lower utilisation can create payment risk.** A payment that improves a percentage can leave another card's minimum unfunded.
- **Plans break.** A late salary or an unexpected expense can disrupt repayment.
- **Choices are hard to compare.** It is difficult to see two allocations side by side before paying.
- **Follow-through is hard to check.** A later statement may or may not reflect what you did.

## Product showcase

<p align="center">
  <img src="docs/screenshots/desktop/01-home.png" alt="CreditTwin home page" width="900">
</p>

| Credit health | Improvement plan |
|:---:|:---:|
| <img src="docs/screenshots/desktop/07-health.png" alt="Credit health dashboard" width="440"> | <img src="docs/screenshots/desktop/09-plan.png" alt="Dated improvement plan" width="440"> |
| **Split a payment** | **Utilisation goal** |
| <img src="docs/screenshots/desktop/11-split.png" alt="Payment split across two cards" width="440"> | <img src="docs/screenshots/desktop/13-goal.png" alt="Reverse utilisation planning" width="440"> |
| **Late salary** | **Progress** |
| <img src="docs/screenshots/desktop/15-late-salary.png" alt="Late salary stress test" width="440"> | <img src="docs/screenshots/desktop/17-progress.png" alt="Score history and plan progress" width="440"> |

<p align="center">
  <b>Statement verification</b><br>
  <img src="docs/screenshots/desktop/19-statements.png" alt="Comparing statements with the forecast" width="700">
</p>

### On mobile

<p align="center">
  <img src="docs/screenshots/mobile/01-home.png" alt="Home on mobile" width="200">
  <img src="docs/screenshots/mobile/11-split.png" alt="Payment split on mobile" width="200">
  <img src="docs/screenshots/mobile/15-late-salary.png" alt="Late salary test on mobile" width="200">
  <img src="docs/screenshots/mobile/17-progress.png" alt="Progress on mobile" width="200">
</p>

All 22 screens are available in [desktop](docs/screenshots/desktop/) and [mobile](docs/screenshots/mobile/) sizes. All figures shown are fictional sample data.

## Core features

| Feature | Description |
|---|---|
| Credit Health Dashboard | Utilisation per card and combined, minimums due and what to check next |
| Personalised Improvement Plan | A dated payment calendar built from your cash, income, bills and cards |
| Decision Simulator | Compare alternative payments before making one |
| Payment Optimisation | A suggested payment across cards that is offered as safe only after it passes the cash ledger |
| Minimum Correction Engine | The smallest change that repairs an unsafe allocation |
| Reverse Goal Planning | Work backwards from a target utilisation |
| Financial Stress Testing | Delay the salary or add an unexpected expense |
| Intelligent Payment Timing | Compare paying now with waiting for income |
| Saved Plans | Snapshots with a payment checklist, revisions and deletion |
| Statement Verification | Compare the forecast with what you later observe |
| Credit Score History | Record the actual scores from your reports, by hand |
| Responsive Experience | Desktop and mobile layouts |

## What makes CreditTwin different

The examples use the built-in fictional household, dated 22 December 2026:

| | |
|---|---|
| Cash and protected reserve | ₹50,000 and ₹5,000 |
| Card A | ₹40,000 of ₹50,000; minimum ₹2,000 due 4 January |
| Card B | ₹30,000 of ₹50,000; minimum ₹1,500 due 5 January |
| Money in and out | Salary ₹70,000 on 30 December; EMI ₹24,000 on 26 December; other essential costs |
| Posting delay | 1 day |

They are checked by [`tests/unit/acceptance.test.ts`](tests/unit/acceptance.test.ts). The model assumes no new purchases, interest or fees.

### 1. Same money, different consequences

₹15,000 can go entirely to Card A, or be split ₹12,500 / ₹2,500. Both leave **55%** combined utilisation. If salary arrives 7 days late:

| | All to Card A | Balanced split |
|---|---|---|
| Card B's ₹1,500 minimum after today's payment | Still outstanding | Covered |
| Lowest cash, if both minimums are paid | ₹3,500 (₹1,500 below the reserve) | ₹5,000 (reserve intact) |

With all money on Card A, the choice is to spend ₹1,500 of the reserve or leave the minimum unpaid. With salary on time, neither problem appears.

### 2. Smallest possible correction

For an unsafe split, the engine finds the fewest paise that must move between cards, keeping the total and date unchanged, so that every minimum is met on time and cash stays above the reserve. In the delayed-salary case that is exactly ₹1,500 from Card A to Card B:

| Moved to Card B | Card B minimum still outstanding |
|---:|---:|
| ₹1,499 | ₹1 |
| ₹1,500 | ₹0 |

The ₹1 is a boundary, not a general fix: it matters only because everything else is already covered. If no split of the same total works, the engine offers a smaller total and labels it as a change of amount, or reports that the problem cannot be solved by changing this payment.

### 3. Reverse credit utilisation planning

Choose a target percentage and a date. The engine works out the amount needed, replays it against your cash, and reports whether it is affordable, the earliest posting date and any remaining gap.

In the sample, reaching 20% needs ₹50,000. By 31 December it is feasible and leaves ₹10,000 after the January EMI. By 23 December it is short by ₹35,000.

### 4. Financial breaking-point analysis

Salary delays are replayed day by day to find the last that passes and the first that fails. With everything on Card A, the sample keeps its reserve with a 5-day delay and loses it at 6. For expenses, the engine finds the largest extra amount the plan can absorb: with the balanced split, one extra rupee on 25 December breaks the reserve.

### 5. Intelligent payment timing

Paying now and waiting for salary are compared for cash available, due dates, posting delay and an illustrative reporting calendar. In the sample, with a review on 1 January, paying early could show 55% instead of 70%, at the cost of parting with ₹15,000 sooner. Reporting dates are estimates and are not checked against any lender.

### 6. Prediction verification

A saved plan keeps its forecast unchanged. You add what was paid, what posted and what your statement shows, and CreditTwin reports a match, a discrepancy, or that the data is too old or too early to tell. These are **financial projections** of balances and cash, not credit score predictions. Score changes are never attributed to the plan.

## How CreditTwin works

```mermaid
flowchart TD
    A[User financial profile] --> B[Credit health analysis]
    B --> C[Personalised improvement plan]
    C --> D[Financial decision simulation]
    D --> E[Risk and stress testing]
    E -->|Risk found: revise| C
    E -->|Plan holds| F[Payment plan execution tracking]
    F --> G[Statement verification]
    G --> H[Credit health progress]
    H -->|New figures| A
```

## System architecture

```mermaid
flowchart TB
    subgraph Client["Browser"]
        UI["React screens<br/>Next.js App Router"]
        State["Client state<br/>drafts in sessionStorage"]
        API["API client"]
        UI --> State --> API
    end

    subgraph Server["Next.js server"]
        Routes["API route handlers"]
        Guard["Session, origin, size<br/>and rate-limit checks"]
        Zod["Zod validation"]
        Engine["Deterministic financial engine<br/>src/domain"]
        ORM["Prisma ORM"]
        Routes --> Guard --> Zod --> Engine
        Routes --> ORM
    end

    DB[("PostgreSQL")]
    API -->|"JSON, money as paise strings"| Routes
    ORM --> DB

    subgraph Tests["Automated testing"]
        Unit["Vitest unit"]
        Integration["Vitest integration"]
        E2E["Playwright browser"]
    end
    Unit -.-> Engine
    Integration -.-> Routes
    E2E -.-> UI
```

- The **financial engine is independent** of the UI, database and network layers: the same input gives the same output.
- **Persisted financial results are recalculated on the server.** A saved plan is sent as inputs, not results. Payment records, statement balances and scores are user-entered observations.
- There are no external financial services and no AI models.

More in [architecture](docs/architecture.md) and [financial engine](docs/financial-engine.md).

## Repository structure

```text
CreditTwin/
├── .github/workflows/   CI: audit, lint, types, tests and build
├── docs/                Project documentation and screenshots
├── prisma/              Database schema and migrations
├── public/              Static assets (logo)
├── scripts/             Local database cluster, test runner, summary PDF
├── src/
│   ├── app/             Routes, pages, API handlers and global styles
│   ├── client/          Browser state and server calls
│   ├── components/      Screens and reusable UI
│   ├── domain/          Financial engine and validation schemas
│   └── server/          Database, sessions, request handling, persistence
├── tests/
│   ├── unit/            Engine, validation and regression tests
│   ├── integration/     API and database tests
│   └── e2e/             Browser journeys and screen checks
├── .env.example         Environment variable template
├── docker-compose.yml   Optional PostgreSQL service (not verified)
├── package.json         Scripts and dependencies
└── README.md
```

## Technology stack

| Technology | Version | Responsibility |
|---|---|---|
| Next.js | 16.5.3 | App Router pages and API route handlers |
| React | 19.3.1 | User interface |
| TypeScript | 5.9.3 | Strict typing across client, server and engine |
| Zod | 4.6.7 | Server-side input validation |
| PostgreSQL | 14 or newer | Sessions, plans, evidence and scores |
| Prisma | 6.19.3 | Database access and migrations |
| Vitest | 4.1.12 | Unit and integration tests |
| Playwright | 1.66.1 | Browser tests on desktop and mobile viewports |
| ESLint | 9.39.5 | Static analysis |
| GitHub Actions | — | Continuous integration |

Money is held as `BigInt` paise, so calculations use no floating-point currency.

## Run it locally

**Requirements**

- Node.js 24 (tested with 24.18.0 locally and Node 24 in CI).
- PostgreSQL 14 or newer, with its server binaries installed (tested with 18 locally and 17 in CI).
- Google Chrome, only for the browser tests.

This repository is private, so cloning it requires granted access.

```powershell
git clone https://github.com/taksh1507/credittwin.git
```

```powershell
cd credittwin
```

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

The recorded test runs used Windows 11 (local) and Ubuntu (CI, with its own PostgreSQL). `npm run setup` has not been verified on Linux or macOS.

### Database setup

`npm run setup` creates a private PostgreSQL cluster in `.data/postgres` on `127.0.0.1:54329` with a random password, writes `DATABASE_URL` to `.env`, creates the application and `_test` databases, and applies migrations. It does not touch other databases. There is no seed step: sample data is in code.

To use your own server, copy `.env.example` to `.env`, set `DATABASE_URL`, then run `npm run setup`.

| Variable | Needed | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes (written by setup) | PostgreSQL connection string |
| `PG_BIN` | No | PostgreSQL `bin` folder, if it is not found automatically |
| `CREDITTWIN_PG_PORT` | No | Port of the private cluster (default `54329`); set before the first setup |
| `CREDITTWIN_PGDATA` | No | Data folder of the private cluster |

More in [deployment](docs/deployment.md).

### Development commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 3100 |
| `npm run lint`, `npm run typecheck` | ESLint and TypeScript |
| `npm run db:start`, `npm run db:stop` | Start or stop the private cluster |
| `npm run db:migrate` | Apply migrations |
| `npm test` | Unit tests; no database needed |
| `npm run test:integration` | API and database tests in a separate `_test` database |
| `npm run test:e2e` | Browser tests; run `npm run build` first. Retakes the screenshots |
| `npm run check` | Lint, types, all tests and build |

## Testing and engineering quality

Recorded result of [CI run 51350127400](https://github.com/taksh1507/credittwin/actions/runs/51350127400), **commit `d528703`, 23 December 2026** (Ubuntu, Node.js 24, PostgreSQL 17, Chromium). The badge above shows the current status.

| Test category | Passed |
|---|---:|
| Unit tests | 153 |
| Integration tests | 24 |
| End-to-end tests | 44 |
| **Total** | **221** |

The same run completed the production build, ESLint, the TypeScript check and `npm audit` with 0 vulnerabilities. The end-to-end figure is 22 tests, each at 1440×900 and 360×780. These are local and CI results; checks run against the live site are listed separately in [testing](docs/testing.md#production-checks).

| Practice | Why it matters |
|---|---|
| Acceptance tests | Pin the sample figures quoted here, including the ₹1 boundary |
| Independent calculation checks | Generated profiles are compared with exhaustive search and a separately written ledger |
| Regression tests | Keep previously confirmed defects fixed |
| API isolation tests | One session cannot read or change another's data |
| Responsive browser tests | Main journeys work, with no sideways scroll, at both sizes |

More in [testing](docs/testing.md).

## Security and privacy

**Use fictional financial information only.**

- **Session isolation:** every query is scoped to the session, with ownership checks on plans and scores.
- **Cookies:** opaque, `HttpOnly`, `SameSite=Strict`, `Secure` over HTTPS; only a hash of the token is stored.
- **Requests:** server-side validation, a 64 KB size limit, origin validation and rate limiting.
- **Integrity:** plans are recalculated on the server, and money is calculated in integers.
- **Retention:** sessions last 7 days; you can delete your data from the header menu.

Demo sessions are **not** user authentication, and CreditTwin holds no security certification. See [security and privacy](docs/security-and-privacy.md).

## Known limitations

- No connection to banks, card issuers or credit bureaus. All figures and scores are entered by hand.
- No credit score prediction or guarantee, and no claim about what causes a score to change.
- A limited financial model: one bank account, up to four cards, and a forecast that ends with the events you enter.
- Interest, fees, new purchases, weekends and holidays are not modelled.
- Reporting dates are illustrative rules, not checked against any lender.
- The Content-Security-Policy still allows inline scripts and styles. `npm run start` listens on all network interfaces.
- The hosted copy is a demonstration on free plans, with no user accounts and no firewall rate limit. `docker-compose.yml` is provided but has not been run.
- Browser tests run in Chrome or Chromium only. Firefox, Safari, Edge and physical phones are untested.
- No screen reader testing, full keyboard pass or measured colour contrast.
- No load or penetration testing.
- Between about 840 and 1170 px wide, the header hides the "Sample data" / "Your entries" label.

## Three-minute reviewer journey

Open the [live application](https://credittwin.vercel.app/), or run it locally, then:

1. **Launch the demo:** on the home page, choose **Try demo**.
2. **Explore credit health:** read utilisation and "What to check next".
3. **Review the plan:** choose **See my plan**.
4. **Compare allocations:** **Simulator** → **Split**, then read "Same ₹15,000. Different outcomes."
5. **The ₹1 correction:** set **Card A amount** to `13501`. Card B shows ₹1 short. Choose **Use this split**.
6. **Delayed salary:** **Stress tests** → **Late salary** → **Use this fix**, then **Reset to original**.
7. **Reverse planning:** **Simulator** → **Goal**; set **Exact target** to `20`.
8. **Save and verify:** **Improvement plan** → **Save plan** (confirm in the dialog). On the Card A payment choose **Mark paid**, then **Confirm posted**. Choose **Check statements**, enter Card A **Observed balance** `27500`, **As of** 23 December 2026, and **Add observation**.
9. **Score history:** open **Progress**.

## Documentation

- [Architecture](docs/architecture.md)
- [Financial engine](docs/financial-engine.md)
- [API reference](docs/api-reference.md)
- [Security and privacy](docs/security-and-privacy.md)
- [Testing](docs/testing.md)
- [Deployment](docs/deployment.md)
- [Submission note](docs/submission-note.md)
- [Desktop screenshots](docs/screenshots/desktop/)
- [Mobile screenshots](docs/screenshots/mobile/)

## Author

**Taksh Ashish Gandhi**<br>
B.E. Information Technology<br>
St. Francis Institute of Technology, Mumbai<br>
Graduation year: 2027<br>
GitHub: [github.com/taksh1507](https://github.com/taksh1507)

Developed for the Product Engineer Intern assignment from Vittancial Technovations Private Limited (Sure Financials): *create a solution that helps users improve their credit score.*

No open-source licence is granted.
