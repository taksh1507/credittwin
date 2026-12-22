# CreditTwin

Improve your credit health with a plan. Enter your cash, bills and cards (or try the fictional sample) and CreditTwin shows how much of your card limit you are using, what to pay and when, what could go wrong, and how to check the result against your next statement and credit report. Entering a credit score is optional.

All sample data is fictional. No bank or bureau is connected, no money moves and no credit score is calculated or predicted.

## How this helps a credit score

Two habits matter to credit health, and the app is built around them: paying on time, and using less of your limits. **How this helps your score**, on Credit health and on the improvement plan, shows both with your own dates and figures, then asks you to record the score from your next report. It cannot say how many points a plan adds, or whether a score will change.

## The problem and the ₹1 challenge

"Use less of your limit" hides an important difference. The sample user has ₹15,000 to pay early. Putting all of it on Card A, or splitting it ₹12,500 / ₹2,500, both leave **55%** combined usage. If salary is a week late:

| | All to Card A | Split |
|---|---|---|
| Card B minimum | ₹1,500 still needed | covered |
| Cash after dues | ₹3,500 (₹1,500 below reserve) | ₹5,000 |

## Screens

| Address | Screen |
|---|---|
| `/`, `/score`, `/start` | Home, optional score, four questions (cash, income and bills, cards, payment choice) |
| `/health`, `/health/utilisation` | Credit health (with or without a score) and card utilisation |
| `/plan` | Improvement plan and payment calendar |
| `/simulator`, `/simulator/split`, `/simulator/timing`, `/simulator/goal` | Compare, split and ₹1 fix, pay now or wait, utilisation goal |
| `/stress`, `/stress/salary`, `/stress/expense` | Stress tests, late salary, extra expense |
| `/progress`, `/progress/score`, `/progress/statements` | Score history, record a score, check statements |
| `/plans`, `/plans/:id` | Saved plans and payment checklist |

The calculations are in `src/domain`: `simulate.ts`, `paths.ts` (payment schedules), `suggest.ts` (suggested payment), `repair.ts` (smallest correction), `target.ts` (goals), `stress.ts`, `timing.ts`, `evidence.ts` (statement checks), `scores.ts` (manual score entries) and `scenario.ts` (trial changes). The screens are in `src/components/views`.

## Local setup (Windows PowerShell)

Needs Node.js 22 or 24 (tested on 24.18.0) and PostgreSQL binaries (tested on 18.6). Google Chrome is needed only for the browser tests.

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

`npm run setup` creates a private PostgreSQL cluster in `.data/postgres` on `127.0.0.1:54329`, generates a random password, writes `DATABASE_URL` to `.env`, generates the Prisma client, creates the application and `_test` databases if they are missing, and applies migrations. It does not touch other databases. Stop it with `npm run db:stop`; start it again with `npm run db:start`.

- PostgreSQL not found: set `$env:PG_BIN` to its `bin` folder.
- Port busy: set `$env:CREDITTWIN_PG_PORT` before the **first** setup.
- Own server: copy `.env.example` to `.env`, set `DATABASE_URL`, run `npm run setup`.
- Docker: `docker-compose.yml` is provided but **has not been run** (no Docker daemon on the build machine).

There is no separate seed step. The fictional sample is in `src/domain/sample.ts` and `src/domain/demo.ts`. Sample score entries are added only when someone chooses **Try demo**.

If you set up before the redesign, run `npm run db:migrate` to add the score history migration.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 3100 |
| `npm run lint`, `npm run typecheck` | ESLint, strict TypeScript |
| `npm test` | Unit, acceptance, edge and invariant tests (no database) |
| `npm run test:integration` | API and database tests in a separate `credittwin_test` database |
| `npm run build` then `npm run test:e2e` | Browser tests against the production server (desktop and 360 px); also retakes `docs/screenshots` |
| `npm run check` | All of the above |
| `npm run package` | Creates `CreditTwin_Source.zip` |

## Architecture

```
Browser (React)  ──JSON, money as paise strings──▶  Route handlers (src/app/api)
  draft in sessionStorage                              │ session, origin, size, Zod
                                                       ▼
                                       Pure engine (src/domain, BigInt paise)
                                                       │
                                       Prisma ▶ PostgreSQL (plans, evidence, scores)
```

- The engine imports no UI, database or network code, so it is testable on its own.
- Every figure comes from the server. When a plan is saved the server recalculates it and ignores any client-computed result.
- Draft edits are debounced, cancelled when superseded, and tagged so a late response cannot overwrite a newer one.

## Data model

| Table | Holds | Notes |
|---|---|---|
| `Session` | SHA-256 digest of the cookie token, expiry | the token itself is never stored |
| `Plan` | immutable input and forecast snapshot, engine and rule versions, parent revision, sample or personal | unique `(sessionId, idempotencyKey)` |
| `PlanAction` | each planned transfer | money in `BIGINT` paise |
| `ScoreEntry` | manual score, bureau, report date, sample or personal | unique per session, data set, bureau and date; 300 to 900 |
| `Observation` | appended evidence, in sequence | unique `(planId, idempotencyKey)` and `(planId, seq)` |

Database triggers reject `UPDATE` on `Plan`, `PlanAction` and `Observation`. Deleting a session cascades.

## API

All POSTs and PUTs need `Content-Type: application/json`, a same-origin request and a body under 64 KB. The session is an `HttpOnly`, `SameSite=Strict` cookie.

| Route | Purpose |
|---|---|
| `POST /api/demo` `{"action": "resume" \| "load_demo" \| "reset_demo" \| "clear_personal" \| "clear_session" \| "reset_draft" \| "blank_draft"}` | create, resume or reset a session |
| `POST /api/simulate` `{profile}` | calculate; writes nothing |
| `GET /api/plans` | list this session's plans |
| `POST /api/plans` `{profile, schedule, label, parentPlanId?, dataSet?, idempotencyKey}` | recalculate and save (201, or 200 on retry) |
| `GET /api/plans/:id`, `DELETE /api/plans/:id` | read or delete (with later versions); 404 for missing or someone else's |
| `POST /api/plans/:id/observations` `{idempotencyKey, observation}` | append evidence, or withdraw a record |
| `GET /api/scores`, `POST /api/scores` `{dataSet, bureau, reportDate, score, replace?}` | list or add score entries; 409 if that date exists |
| `PUT /api/scores/:id`, `DELETE /api/scores/:id` | edit or delete an entry |

```powershell
$base = "http://localhost:3100"
$demo = Invoke-RestMethod "$base/api/demo" -Method Post -ContentType "application/json" -Body '{"action":"resume"}' -SessionVariable s
$body = @{ profile = $demo.profile } | ConvertTo-Json -Depth 8
(Invoke-RestMethod "$base/api/simulate" -Method Post -ContentType "application/json" -Body $body -WebSession $s).capacity
```

Errors are `{"error": {"code", "message", "fields"}}`.

Requests are limited to 600 a minute per session, and the server creates at most 120 new sessions a minute. Over the limit returns 429. Dates must fall between 2000 and 2100, and forecast dates within two years of the "as of" date.

## One schedule, used everywhere

Every suggested schedule (the payment cycle, waiting, a goal plan and saved plans) is built by the same function, `scheduleFor` in `src/domain/paths.ts`, and judged by replaying the same ledger. Minimum payments count towards a goal payment, no card is paid more than it owes, and timing advice uses the scenario on screen. A goal whose replay breaks the reserve is reported as not safe, and a missing due date or minimum withholds the verdict.

## The repair algorithm and its complexity

Question: keeping the total and date of the early payment, what is the fewest paise that must move between cards so every minimum is met on time and cash never drops below the reserve?

1. Replay the ledger with the whole total leaving on the chosen date.
2. Walk cards by due date. For each, find how much of its shortfall can be paid *later*, on its last safe start date, from cash above the reserve. The rest must come from the early payment: that is the card's floor.
3. Raise short cards to their floors and take the same money from cards with surplus, later due date first.
4. If surplus is not enough, a later-due card may give up part of an already covered minimum, but only as far as every following due date still has spare cash.
5. Replay the result. It is offered only if the replay passes.

The increases made in step 3 are exactly the unavoidable ones, so money moved is minimal. This is checked against exhaustive search on 3,000 small generated profiles (`tests/unit/invariants.test.ts`). That search found a real bug in step 4 during the build.

With *C* cards (at most 4) and *R* ledger rows, one attempt is O(R log R + C·R + C²). At most three totals are tried. No amount is searched paise by paise.

If the fixed total cannot work, a **different total** is offered and labelled as such; if nothing works, the app says so. When the total changes, the result is verified but not claimed to be the smallest possible change.

## Calculation assumptions

- Same-day order: scheduled debits, then income, then card payments. A payment on payday depends on the salary arriving first.
- Cash leaves once, when a payment starts. The card is credited after the posting lag (default 1 day, calendar days).
- Opening cash already reflects everything before the "as of" date.
- Reporting estimate (rules `rbi-cic-2026-07`): reference days 9, 16, 23 and month-end; changed accounts submitted 4 days later; full files by the 5th of the next month; 3 days to ingest.
- No interest, fees, new purchases or weekends are modelled.

## Limitations

- `npm run start` listens on every network interface, so others on your network can reach the demo. On a shared network, run `npx next start -H 127.0.0.1 -p 3100`.
- No Content-Security-Policy or HSTS header is set.

- Manual entry only. No issuer, bank or bureau integration.
- No score prediction and no claim about what causes a score to change.
- Reporting dates are illustrative and are not checked against any lender.
- The forecast ends with the supplied events; the app warns when the horizon is incomplete.
- One bank account, up to four cards. The split comparison with a late salary needs at least two cards.
- Sessions are a demo boundary, not user accounts. Rate limits are held in memory by one server process; several instances would need a shared store or a proxy limit.
- The private-cluster setup script has not been run on Linux.
- Tested in Chrome only. No screen reader or automated contrast audit was run.
- Between about 840 and 1170 px wide, the header hides the "Sample data" / "Your entries" label.
- Reporting and card rules come from the project brief and were not re-checked against the live sources.

## Data retention and reset

- A session lasts 7 days. Expired sessions and their data are deleted when a new session is created.
- Sample data and your own entries are kept separately. The header menu offers **Reset sample data**, **Delete my entries** and **Delete everything**.
- Unsaved edits live in the browser tab's `sessionStorage`.
- Server logs record only a random reference and an error class.
- To erase everything: `npm run db:stop`, then delete `.data` and `.env`.

## References

- [TransUnion CIBIL: Understanding your credit report](https://www.cibil.com/content/dam/cibil/consumer/CIBIL-Report-Understanding.pdf)
- [RBI card directions](https://www.rbi.org.in/scripts/BS_ViewMasDirections.aspx?id=13155)
- [RBI credit information company amendment directions](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13189)
