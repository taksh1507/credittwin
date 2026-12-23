# API reference

JSON endpoints served by the application. Money is a **decimal string of paise** (`"150000"` is ₹1,500). Dates are `YYYY-MM-DD`. Example responses were captured from a local build and shortened.

## Conventions

**Session.** `POST /api/demo` sets the `ct_session` cookie. Every other endpoint requires it and answers 401 without it.

**Writes.** `POST` and `PUT` need `Content-Type: application/json`, a body of at most 64 KB and, from a browser, the same origin. `DELETE` also checks the origin.

**Errors** share one shape; `fields` is present for field-level problems:

```json
{ "error": { "code": "validation_failed", "message": "Check the highlighted fields.", "fields": { "score": "Scores go up to 900" } } }
```

| Status | Code | When |
|---|---|---|
| 400 | `invalid_json` | Body is not JSON |
| 401 | `session_expired` | No valid session |
| 403 | `forbidden_origin` | Cross-site request |
| 404 | `not_found` | Missing, or owned by another session |
| 409 | `idempotency_conflict`, `duplicate_date` | Key reused with different content; score date taken |
| 413 | `too_large` | Body over 64 KB |
| 415 | `unsupported_type` | Not JSON content type |
| 422 | `validation_failed` | Schema or rule failure |
| 429 | `rate_limited`, `plan_limit`, `observation_limit`, `score_limit` | Limits reached |
| 500 | `server_error` | Unexpected; the message carries a reference |

## Session

### `POST /api/demo`

Creates or resumes a session and performs one data action. No session required.

| `action` | Effect |
|---|---|
| `resume` | Return the session's data |
| `load_demo` | Also add the sample score entries |
| `reset_demo` | Delete sample plans and scores, then add the sample scores again |
| `clear_personal` | Delete your own plans and scores |
| `clear_session` | Delete everything and start a new session |
| `reset_draft` | Same response as `resume` |
| `blank_draft` | Return an empty profile |

```json
{ "action": "load_demo" }
```

`200`, with `Set-Cookie` when a session is created:

```json
{
  "expired": false,
  "expiresAt": "2026-12-30T13:57:47.919Z",
  "profile": { "displayName": "Asha", "asOf": "2026-12-22", "openingCash": "5000000", "reserve": "500000", "events": [], "cards": [] },
  "plans": [],
  "scores": []
}
```

## Calculation

### `POST /api/simulate`

Calculates a profile. Writes nothing.

Request: `{ "profile": Profile }`

| Profile field | Rule |
|---|---|
| `displayName` | 1 to 60 characters |
| `asOf`, `reviewOn` | Date; `reviewOn` may be `null` |
| `openingCash`, `reserve` | Paise |
| `postingLagDays` | 0 to 14 |
| `balanceBasis` | `posted_by_reference_date` or `unknown` |
| `events` | Up to 60 of `{ id, kind, label?, on, amount }`; `kind` is `essential`, `emi`, `salary`, `other_income` or `other_expense`; `on` not before `asOf` |
| `cards` | 1 to 4 of `{ id, name?, limitGroup, limit, current, statementDue, minimumDue, overdue?, dueOn, lastReportedOn, reportedBalance, balanceIncludesShared? }`; unknown values are `null` |
| `target` | `{ usageBps: 0–10000, postedBy }` or `null` |
| `draft` | `{ initiateOn, total, byCard }`; the card amounts must add up to `total` |
| `stress` | `{ salaryEventId, delayDays: 0–60, emergency: { on, amount } }` |
| `score` | Optional `{ value: 300–900, bureau, observedOn }` |

Also enforced: `statementDue ≤ current`, `minimumDue ≤ statementDue`, `overdue ≤ minimumDue`, unique IDs, equal limits within a limit group, and dates within two years of `asOf`.

`200`:

```json
{
  "engineVersion": "1.2.0",
  "reportingRuleVersion": "rbi-cic-2026-07",
  "health": { "billed": "7000000", "minimums": "350000", "nextDue": "2027-01-04" },
  "capacity": { "payable": "7000000", "early": "1500000", "cycle": "5500000", "settleOn": "2026-12-30" },
  "suggestion": { "safe": true },
  "repair": { "status": "not_needed", "moved": "0" },
  "target": { "status": "feasible", "required": "5000000", "earliestPosting": "2026-12-31" },
  "timing": { "recommendation": "pay_early", "headline": "Paying early could show 55% instead of 70%" }
}
```

The full result also has `baseline`, `candidate`, `cycle`, `wait`, `alternative`, `strategies`, `challenge`, `stress`, `warnings`, `assumptions` and `trace`. Its type is `SimulationResult` in `src/domain/simulate.ts`.

## Plans

### `GET /api/plans`

`200` `{ "plans": PlanSummary[] }`, newest first. A summary has `id`, `parentId`, `dataSet`, `revision`, `label`, `schedule`, `totalPaise`, `createdAt`, `observations`, `cardCount`, `paidPaise`, `postedPaise`, `actionCount`, `actionsPaid`, `nextOn`, `delayDays`, `expensePaise`.

### `POST /api/plans`

Recalculates and saves a plan.

| Field | Rule |
|---|---|
| `profile` | As above |
| `schedule` | `required`, `cycle`, `wait` or `target` |
| `label` | 1 to 80 characters |
| `parentPlanId` | Optional UUID of a plan in this session (makes a revision) |
| `dataSet` | `demo` or `personal` (default) |
| `idempotencyKey` | 8 to 80 characters: letters, numbers, `-`, `_` |

`201` when created, `200` when the same key and content are repeated:

```json
{
  "id": "430c0550-dc26-46d9-8d1e-168cfc3c4ae2",
  "plan": { "id": "430c0550-…", "revision": 1, "label": "December plan", "schedule": "cycle", "totalPaise": "5500000", "input": {}, "result": {}, "progress": {} }
}
```

Errors: 404 unknown parent, 409 key reused, 422 no feasible target schedule, 429 `plan_limit` (50).

### `GET /api/plans/:id`

`200`: the plan with `input`, the stored `result` (`actions`, `path`, `warnings`, `assumptions`, …) and current `progress` (`actions`, `cards`, `usage`, `timeline`). `404` if missing or not yours.

### `DELETE /api/plans/:id`

Deletes the plan, its evidence and later revisions of it. `200` `{ "plans": [] }` with what remains.

### `POST /api/plans/:id/observations`

Appends evidence. Request: `{ "idempotencyKey", "observation" }`, where `observation` is one of:

| `type` | Other fields |
|---|---|
| `initiation`, `posting` | `actionId`, `amount` (above zero), `on` |
| `balance` | `cardId`, `balance`, `reportedOn`, `viewedOn`, `source` |
| `loan_status` | `loan`, `status` (`closed` or `active`), `reportedOn`, `viewedOn`, `source` |
| `score` | `value`, `bureau`, `observedOn` |
| `reversal` | `targetId` of an earlier record |

```json
{ "idempotencyKey": "example-obs-0001",
  "observation": { "type": "initiation", "actionId": "draft-A-2026-12-22", "amount": "1250000", "on": "2026-12-22" } }
```

`201` when appended, `200` on a repeat. The body is the plan as in `GET /api/plans/:id`; for example:

```json
{ "actionId": "draft-A-2026-12-22", "initiated": "1250000", "posted": "0", "remainingToPost": "1250000", "status": "initiated" }
```

Errors: 404, 409 key reused, 422 (for example posting more than was started), 429 `observation_limit` (200).

## Scores

An entry is `{ dataSet, bureau: "TransUnion CIBIL", reportDate, score: 300–900, replace? }`. `reportDate` cannot be in the future. Responses are `{ "scores": [{ id, dataSet, bureau, reportDate, score }] }`, oldest first.

| Endpoint | Purpose | Success | Errors |
|---|---|---|---|
| `GET /api/scores` | List | 200 | 401 |
| `POST /api/scores` | Add | 201 new; 200 repeat or replaced | 409 `duplicate_date` unless `replace`; 422; 429 (120) |
| `PUT /api/scores/:id` | Edit | 200 | 404, 409, 422 |
| `DELETE /api/scores/:id` | Delete | 200 | 404 |

```json
{ "dataSet": "personal", "bureau": "TransUnion CIBIL", "reportDate": "2026-11-01", "score": 720 }
```

## Example (PowerShell)

```powershell
$base = "http://localhost:3100"
$demo = Invoke-RestMethod "$base/api/demo" -Method Post -ContentType "application/json" -Body '{"action":"resume"}' -SessionVariable s
$body = @{ profile = $demo.profile } | ConvertTo-Json -Depth 8
(Invoke-RestMethod "$base/api/simulate" -Method Post -ContentType "application/json" -Body $body -WebSession $s).capacity
```
