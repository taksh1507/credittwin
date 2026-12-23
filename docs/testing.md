# Testing

## Strategy

The engine is pure, so most behaviour is tested without a database or browser. The API and database are tested against real PostgreSQL, and the main journeys run in a real browser at desktop and mobile sizes.

| Category | Location | Covers |
|---|---|---|
| Acceptance | `tests/unit/acceptance.test.ts` | The sample figures, including the ₹1 correction |
| Edge and validation | `edge`, `validation`, `input-limits`, `form`, `rate-limit` | Missing data, dates, sizes, request limits |
| Invariants and oracle | `invariants`, `oracle` | Generated profiles checked against exhaustive search and an independent ledger |
| Regressions | `engine-regressions`, `safety-regressions`, `demo-scenarios` | Previously confirmed defects |
| Integration | `tests/integration` | Sessions, isolation, idempotency, immutability, evidence, scores |
| Browser | `tests/e2e` | Journeys, 22 screens, error states, keyboard fix, no sideways scroll |

## Commands

| Command | Needs |
|---|---|
| `npm test` | Nothing else |
| `npm run test:integration` | PostgreSQL; uses a separate `_test` database |
| `npm run test:e2e` | A production build and Google Chrome (or `PW_CHANNEL=chromium`); rewrites `docs/screenshots` |
| `npm run check` | Lint, types and all of the above |

## Verified results

**Commit:** `7b1930a` (the last commit that changes code, scripts or dependencies).
**Date:** 23 December 2026.
**Environment:** Windows 11 (build 26300), Node.js 24.18.0, npm 11.16.0, PostgreSQL 18, Google Chrome. Fresh clone, `npm ci` from the lock file, new database cluster.

| Step | Result |
|---|---|
| `npm ci`, `npm run setup` (client generation, both migrations) | succeeded |
| `npm audit` | 0 vulnerabilities |
| `npm run lint`, `npm run typecheck` | no errors |
| `npm test` | 144 passed |
| `npm run test:integration` | 24 passed |
| `npm run build` | succeeded |
| `npm run test:e2e` | 26 passed (13 tests at 1440×900 and 360×780) |

The same suite was run on the code before the repository cleanup, with the same counts. Of 44 screenshots compared between the two, 39 were identical and 5 differed only in sub-pixel text rendering.

GitHub Actions (`.github/workflows/ci.yml`) runs the same steps on Ubuntu with PostgreSQL 17 for every push. It passed for commit `2298cac`, which has the same code as `7b1930a`.

## Not verified

- `docker-compose.yml`, and `npm run setup` on Linux or macOS (CI uses its own PostgreSQL).
- Firefox, Safari, Edge and physical phones.
- Screen reader use, a full keyboard pass of every screen, and measured colour contrast.
- Load testing, and security testing beyond the API tests.
- A hosted deployment.
- Month and leap-year handling through the interface (unit tested only).
