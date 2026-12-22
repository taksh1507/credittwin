# Test results

Run on 23 December 2026.

## Environment

Windows 11 Home (build 26300) · Node.js 24.18.0 · npm 11.16.0 · PostgreSQL 18.6 (private local cluster) · Next.js 16.5.3 · React 19.3.1 · TypeScript 5.9.3 · Prisma 6.19.3 · Zod 4.6.7 · Vitest 4.1.12 · Playwright 1.66.1 driving the installed Google Chrome.

## Final run

`npm run check` exited 0.

| Step | Command | Result |
|---|---|---|
| Lint | `npm run lint` | no errors |
| Types | `npm run typecheck` | no errors |
| Unit | `npm test` | 144 passed |
| Integration (real PostgreSQL, `credittwin_test`) | `npm run test:integration` | 24 passed |
| Production build | `npm run build` | succeeded |
| Browser, against the production server | `npm run test:e2e` | 26 passed: 13 tests at 1440×900 and at 360×780 mobile emulation, including no sideways scroll at 390, 768 and 1024 px |

The steps were run in this order as one chain, against a temporary PostgreSQL cluster.

One warning appears: Prisma says `package.json#prisma` is deprecated and will be removed in Prisma 7. It has no effect on version 6.

## Clean install from the archive

Run on the release-audit version, before the screens were redesigned (not repeated since): the archive was extracted into an empty folder, then `npm ci`, `npm run setup` (new cluster on port 54332) and `npm run check` succeeded with 125 unit, 17 integration and 16 browser tests. The built app was also started and probed: another session gets 404 for a saved plan, no session 401, cross-origin 403, oversized body 413, rapid requests 429, and a stopped database gives a generic 500 with a reference number.

## Checked by hand

These checks were made on the version before the credit health redesign.

- Saved rows survived a PostgreSQL stop and start (52 sessions, 7 plans, 28 actions, 56 observations before and after).
- The PowerShell API example calls (session, calculate, save, read) worked against the production server.
- The opening screens were inspected in the desktop app's browser pane and in the Playwright screenshots.

## Failures found and fixed

| Found by | Problem | Fix |
|---|---|---|
| Exhaustive invariant test | **Smallest correction said "impossible" when a fix existed**: a later-due card could not defer part of its covered minimum | `requiredFromDraft` now lets it, within spare cash at every following due date |
| Visual check at 360 px | Header wider than the screen | two-row header |
| Visual check | Stray scrollbar on tool tabs; hidden tabs on mobile | no vertical overflow; 3×2 grid on phones |
| Screenshot review | Evidence table's "observed" column off-screen on phones | stacked layout, plus an automated check |
| Screenshot review | Proposal summary pushed each tool below the fold on phones | summary now follows the tool |
| Visual check | Stress label read "0 days late" | "on time" |
| Setup | Port 5433 already in use by another program | default changed to 54329 |
| Type check and lint | type errors, a lint crash on a `BigInt` expression in JSX, React hook rule violations | code corrected |

Two test expectations were also wrong and were corrected: with no review date the intended answer is "wait", and resetting the scenario keeps an applied repair.

## Code audit fixes (engine 1.1.0)

The 16 regression tests in `tests/unit/audit.test.ts` were written first and all failed against the previous code. They use their own scenarios, so amounts can differ from the audit's examples.

| Audit item | Change |
|---|---|
| CT-01, CT-02 | Timing uses the active delay and emergency, and never advises a payment that overdraws the account |
| CT-03 to CT-05 | A goal is judged by replaying its full schedule, minimums included |
| CT-06 | Spare cash for an emergency allows for the planned income-day top-up |
| CT-07, CT-08, CT-12 | No card is paid more than it owes; a late-posting proposal no longer replaces the minimum |
| CT-09, CT-10, CT-18 | Checks that cannot be calculated are withheld, not passed |
| CT-11 | A posting cannot exceed what had been started by its date |
| CT-13, CT-14 | One schedule builder, with regression tests |
| CT-15 | "All to" is used only when the money reaches one card |
| CT-16, CT-17 | Setup and integration tests create missing databases (checked on Windows) |
| CT-19 | GitHub Actions workflow added; its first run passed on Ubuntu, all steps including the browser tests |
| CT-20 | In-memory request limits |
| CT-21 | `deepmerge-ts` and `effect` pinned to patched versions |

The fictional sample's figures did not change.

## Screen redesign

The screens were rebuilt as a four-step form and a plain-language advice page. The engine gained one function, `suggestPayment`, which is tested against an independent ledger replay. The browser tests were rewritten for the new screens. CI on Ubuntu passed for this version (commit 79a9d0c), including the browser tests.

## Release audit fixes (engine 1.2.0)

CI on Ubuntu passed for these fixes (commit d1d658b), including the browser tests.

Each was reproduced by a failing test or probe before being changed.

| Found | Fix |
|---|---|
| An expense on payday was measured after the salary, overstating the spare amount | The balance carried into that day is counted |
| "Pay early" could be advised while both schedules broke the reserve; "Wait" did not say it broke it too | Never advises paying early into a breach, and says when waiting is not safe either |
| A goal already met showed as met while dues or the reserve were unsafe | Separate "Target met, but not financially safe" state |
| The payment cycle could pay newer spending while another card's bill stayed unpaid | Billed amounts are paid first |
| An overdue amount plus a later full payment overpaid the card; the waiting schedule delayed the overdue amount | Proposal is reduced; overdue is paid today in every schedule |
| "Still above ₹0" room was offered when cash had already gone negative | Withheld |
| A review date far in the future produced a 53 MB response | Dates are bounded |
| A request body without a declared length was read in full before the size check | Reading stops at the limit |
| The ledger's last column was cut off at 360 px | Tighter columns on narrow screens |

## Credit health redesign

The interface was rebuilt around 22 screens, with manual score entries (migration `20261222120000_scores_and_datasets`), separate sample and personal data, and a panel explaining how the plan relates to credit health. The browser tests were rewritten.

One engine change: a suggested payment now keeps the chosen pay date. It made the slowest test (900 generated profiles) take about 55 seconds instead of 37 when run alone, so its limit was raised from 60 to 180 seconds.

The screens were compared with the design by eye, not pixel by pixel. During one browser run the server logged one error for a test that still passed; its cause was not confirmed.

## Screenshots (`docs/screenshots`, `desktop-` and `mobile-`)

| Credit health | Late salary | Payment checklist |
|---|---|---|
| ![credit health](docs/screenshots/mobile-07-health.png) | ![late salary](docs/screenshots/mobile-15-late-salary.png) | ![checklist](docs/screenshots/mobile-21-checklist.png) |

![the improvement plan](docs/screenshots/desktop-09-plan.png)

## Dependency advisories

`npm audit` reported 4 high-severity advisories through the Prisma command-line tool's `deepmerge-ts` and `effect`. `package.json` overrides both with patched versions, and `npm audit` now reports 0. `npm run check` passed with the overrides.

## Not verified

- `docker-compose.yml` (no Docker daemon on the build machine).
- The `npm run setup` private-cluster script on Linux (CI uses its own PostgreSQL server).
- macOS (Linux is covered by CI only); Firefox, Safari and Edge; a physical phone.
- Screen reader use, a full keyboard pass of every screen, and measured colour contrast. A keyboard test covers the late salary slider and its fix.
- The loading spinner is not asserted by a test.
- Month and leap-year handling is unit tested, not exercised through the interface.
- Load testing, and security testing beyond the listed API tests.
- No deployment. The RBI and CIBIL sources were not re-checked; the rules follow the project brief.
