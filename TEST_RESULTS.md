# Test results

Run on 22 December 2026.

## Environment

Windows 11 Home (build 26300) · Node.js 24.18.0 · npm 11.16.0 · PostgreSQL 18.6 (private local cluster) · Next.js 16.5.3 · React 19.3.1 · TypeScript 5.9.3 · Prisma 6.19.3 · Zod 4.6.7 · Vitest 4.1.12 · Playwright 1.66.1 driving the installed Google Chrome.

## Final run

`npm run check` exited 0.

| Step | Command | Result |
|---|---|---|
| Lint | `npm run lint` | no errors |
| Types | `npm run typecheck` | no errors |
| Unit | `npm test` | 67 passed: 28 acceptance, 19 edge, 3 invariant, 16 audit regressions, 1 rate limit |
| Integration (real PostgreSQL, `credittwin_test`) | `npm run test:integration` | 17 passed |
| Production build | `npm run build` | succeeded |
| Browser, against the production server | `npm run test:e2e` | 16 passed: 8 tests at 1440×900 and at 360×780 mobile emulation |

One warning appears: Prisma says `package.json#prisma` is deprecated and will be removed in Prisma 7. It has no effect on version 6.

## Clean install from the archive

This was run on the first version, before the audit fixes, and has not been repeated.

The archive was extracted into an empty folder, then `npm ci`, `npm run setup` (new database on port 54331) and `npm run check` all succeeded: 50 unit, 17 integration and 16 browser tests passed. The archive held no `.env`, database, `node_modules` or build output, and a search for the generated database password found nothing. The only later edit is this paragraph and any dependency note below.

## Checked by hand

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

## Screenshots (`docs/screenshots`, `desktop-` and `mobile-`)

| The ₹1 difference | Combined shock repair | Saved evidence |
|---|---|---|
| ![₹1 short](docs/screenshots/mobile-03-one-rupee-short.png) | ![shock repair](docs/screenshots/mobile-06-shock-repair.png) | ![evidence](docs/screenshots/mobile-13-saved-evidence.png) |

![same total, different result](docs/screenshots/desktop-02-same-total-different-result.png)

## Dependency advisories

`npm audit` reported 4 high-severity advisories through the Prisma command-line tool's `deepmerge-ts` and `effect`. `package.json` overrides both with patched versions, and `npm audit` now reports 0. `npm run check` passed with the overrides.

## Not verified

- `docker-compose.yml` (no Docker daemon on the build machine).
- The `npm run setup` private-cluster script on Linux (CI uses its own PostgreSQL server).
- macOS (Linux is covered by CI only); Firefox, Safari and Edge; a physical phone.
- Screen reader use, a full keyboard pass of every screen, and measured colour contrast. Keyboard tests cover the opening decision, the repair and tab arrow keys.
- The loading spinner is not asserted by a test.
- Month and leap-year handling is unit tested, not exercised through the interface.
- Load testing, and security testing beyond the listed API tests.
- No deployment. The RBI and CIBIL sources were not re-checked; the rules follow the project brief.
