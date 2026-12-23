# Testing

## Strategy

The engine is pure, so most behaviour is tested without a database or browser. The API and database are tested against real PostgreSQL, and the main journeys run in a real browser at desktop and mobile sizes.

| Category | Location | Covers |
|---|---|---|
| Acceptance | `tests/unit/acceptance.test.ts` | The sample figures, including the ₹1 correction |
| Edge and validation | `edge`, `validation`, `input-limits`, `form`, `rate-limit` | Missing data, dates, sizes, request limits |
| Invariants and oracle | `invariants`, `oracle` | Generated profiles checked against exhaustive search and an independent ledger |
| Regressions | `engine-regressions`, `safety-regressions`, `demo-scenarios`, `shock-state` | Previously confirmed defects |
| Integration | `tests/integration` | Sessions, isolation, idempotency, immutability, evidence, scores |
| Browser | `tests/e2e` | Journeys, 22 screens, error states, keyboard fix, no sideways scroll; `shocks.spec.ts` keeps active shocks through corrections, navigation, saving and editing |

## Commands

| Command | Needs |
|---|---|
| `npm test` | Nothing else |
| `npm run test:integration` | PostgreSQL; uses a separate `_test` database |
| `npm run test:e2e` | A production build and Google Chrome (or `PW_CHANNEL=chromium`); rewrites `docs/screenshots` |
| `npm run check` | Lint, types and all of the above |

## Local automated tests

**Date:** 24 December 2026, on the code of commit `06fb904`. Commit `4ed7314` then changed one line of on-screen wording. **Environment:** Windows 11 (build 26300), Node.js 24.18.0, PostgreSQL 18, Google Chrome.

| Step | Result |
|---|---|
| `npm audit` | 0 vulnerabilities |
| `npm run lint`, `npm run typecheck` | no errors |
| `npm test` | 153 passed |
| `npm run test:integration` | 24 passed |
| `npm run build` | succeeded |
| `npm run test:e2e` | 44 passed (22 tests at 1440×900 and 360×780) |

The nine tests in `shocks.spec.ts` were run before the fix they cover and all failed.

## GitHub Actions

`.github/workflows/ci.yml` runs the same steps on Ubuntu with PostgreSQL 17 for every push. 

| Commit | Result |
|---|---|
| `85cbef0` | passed |
| `06fb904` | failed: 153 unit and 24 integration tests passed; 42 of 44 browser tests passed. One journey test, at both sizes, matched the same phrase twice |
| `4ed7314` | passed after fixing that wording: 153 unit, 24 integration and 44 browser tests |

## Production checks

These run against <https://credittwin.vercel.app/> and are not part of CI. They use fictional data.

### Commit `4ed7314`, 24 December 2026

- **Smoke tests:** 6 of 6 passed (three workflows at desktop and mobile sizes). Delay then extra expense, extra expense then delay, and saving and reloading keep both shocks.

### Commit `85cbef0`, 23 December 2026

- **Browser tests:** 25 of 26 passed on the first run. One page (768 px layout check, mobile project) had not shown its heading after 10 seconds; that test passed on two reruns.
- **API smoke tests:** the sample figures, another session's plan (404), a cross-origin request (403) and invalid requests (400, 413, 415, 422).
