# Architecture

CreditTwin is one Next.js application: React screens, JSON route handlers, a framework-free calculation engine and a PostgreSQL database.

```mermaid
flowchart TB
  subgraph Browser
    Pages["Screens<br/>src/components/views, start"]
    Store["Workspace state<br/>src/client/store.tsx"]
    Sim["Calculation cache<br/>src/client/useSim.ts"]
    Client["API client<br/>src/client/api.ts"]
    Pages --> Store --> Sim --> Client
    Store <-.-> SS[("sessionStorage<br/>unsaved drafts")]
  end
  subgraph Server["Next.js server"]
    Routes["Route handlers<br/>src/app/api"]
    Guard["Session, origin, size,<br/>rate limit: src/server"]
    Engine["Engine (pure)<br/>src/domain"]
    Routes --> Guard
    Routes --> Engine
  end
  DB[("PostgreSQL<br/>via Prisma")]
  Client -- "JSON over HTTP, session cookie" --> Routes
  Guard --> DB
  Routes --> DB
```

## Source layout

| Path | Responsibility |
|---|---|
| `src/app` | Routes. Each `page.tsx` only mounts a screen; global CSS and layout |
| `src/app/api` | HTTP endpoints ([reference](api-reference.md)) |
| `src/components/views` | Screens, grouped by section: `health`, `plan`, `plans`, `progress`, `score`, `simulator`, `stress` |
| `src/components/start` | The four-step setup form and its mapping to engine input (`form.ts`) |
| `src/components/ui` | Reusable fields, charts, art and formatting |
| `src/components` | `Shell` (navigation, dialogs) and `Guard` (waits for a calculation) |
| `src/client` | Browser state and server calls |
| `src/domain` | Money, dates, ledger, schedules, repair, goals, stress, timing, evidence, validation schemas ([details](financial-engine.md)) |
| `src/server` | Database client, request handling, sessions, rate limit, plan and score persistence |
| `prisma` | Schema and migrations |
| `scripts` | Local database cluster, integration test runner, summary PDF |
| `tests` | `unit`, `integration`, `e2e` |

## Data flow

1. A screen edits the active *workspace* (sample or personal, never mixed). Drafts stay in `sessionStorage`.
2. `useSim` waits 140 ms, then posts the profile to `/api/simulate`. Identical inputs share one request and a cached result, and a response for older inputs never replaces a newer one.
3. The handler validates the body with the Zod `profileSchema`, which turns paise strings into `BigInt`.
4. `simulate()` returns one result object that all screens read. `BigInt` values go back as strings.
5. Saving a plan sends the inputs, not the results. The server recalculates and stores an immutable snapshot.
6. Evidence (payments made, statement balances) is appended to a plan and compared with its snapshot.

The browser formats figures and totals what the user is typing. Schedules, verdicts, utilisation and repairs come from the engine; the scenario helpers in `src/domain/scenario.ts` build trial inputs.

## Database

| Table | Holds | Rules |
|---|---|---|
| `Session` | SHA-256 digest of the cookie token, expiry | Deleting a session cascades to everything it owns |
| `Plan` | Input and forecast snapshot, engine and rule versions, parent revision, data set | Unique `(sessionId, idempotencyKey)`; updates rejected by a trigger |
| `PlanAction` | Each planned transfer | Money in `BIGINT` paise; updates rejected by a trigger |
| `Observation` | Appended evidence, in sequence | Unique `(planId, idempotencyKey)` and `(planId, seq)`; updates rejected by a trigger |
| `ScoreEntry` | Manual score, bureau, report date, data set | Unique per session, data set, bureau and date; checked 300 to 900 |

Migrations are in `prisma/migrations`. Writes that append evidence lock the plan row (`SELECT … FOR UPDATE`) so two requests cannot both spend the same remaining amount.

## Sessions

`POST /api/demo` creates or resumes a session and sets the `ct_session` cookie. Every other API call requires it. See [security and privacy](security-and-privacy.md).
