# Financial engine

Everything under `src/domain` is pure TypeScript: the same input gives the same output, with no database, network or UI imports. `simulate()` in `simulate.ts` runs one calculation. Engine version `1.2.0`, reporting rules `rbi-cic-2026-07`.

## Input

A profile (validated by `schema.ts`):

| Field | Meaning |
|---|---|
| `asOf`, `reviewOn` | Plan start date; optional date a lender will look |
| `openingCash`, `reserve` | Cash today; cash that must stay untouched |
| `events` | Dated `salary`, `other_income`, `essential`, `emi`, `other_expense` |
| `cards` (1 to 4) | Limit and limit group, current balance, statement due, minimum due, overdue, due date |
| `postingLagDays` | Days from starting a payment to the card being credited (0 to 14) |
| `draft` | The proposed early payment: date, total and amount per card |
| `stress` | Salary delay in days and one extra expense |
| `target` | Optional utilisation target and date |

Validation rejects inconsistent figures, such as a minimum above the statement or card amounts that do not add to the total.

## Money and dates

Amounts are `BigInt` paise, bounded by the signed 64-bit column limit, and travel as decimal strings. `parseRupees` rejects more than two decimals instead of rounding. Percentages are formatted with integer arithmetic. Dates are `YYYY-MM-DD` India-local calendar dates computed in UTC.

## Cash-flow simulation (`ledger.ts`)

A running balance over dated rows. On the same day: expenses are debited, then income arrives, then card payments leave. A payment on payday is marked conditional. Cash leaves when a payment is **started**; the card is credited after the posting lag.

The headroom for a payment on a date is the lowest balance from the end of that day onwards, minus the reserve. So a payment today is limited by an EMI next week.

## Payment allocation (`allocation.ts`, `paths.ts`)

A total can be split as equal amounts, equal utilisation, or clearing the smallest bill first. Equal utilisation is found by bisection, with leftover paise going to the card with the highest ratio.

One function, `scheduleFor`, builds every schedule (full cycle, waiting, goal, saved plan):

1. the early payments;
2. any overdue amount, paid today, and any minimum that would be late if it waited for the top-up;
3. a top-up that brings the total to the target, billed amounts before newer spending.

No card is paid more than it owes. If a required payment has to come on top of the proposal, the proposal is reduced and the result says so.

## Minimum-payment coverage

Each card's minimum is reported as `covered_by_draft`, `planned`, `unfunded`, `late`, `none_due` or `unknown`. Minimums not covered by the early payment are scheduled on the last date that still posts by the due date. When reserve and minimum collide, the cost of each way out is shown.

## Credit utilisation (`usage.ts`)

Total balance over total limit, counting each shared limit once. It is **withheld** when a limit is missing, or a shared balance is repeated on several cards. A missing value is never treated as zero.

## Reserve protection and suggested payment (`suggest.ts`)

The suggestion pays as much of the billed amount as the headroom allows, evens out utilisation, and replays it. If it fails, the smallest correction is applied. If nothing passes, the suggestion is zero, with `safe: false` when even that does not hold.

## Smallest correction (`repair.ts`)

Keeping the total and date of the early payment, what is the fewest paise that must move between cards so every minimum is met on time and cash never drops below the reserve?

1. Replay the ledger with the whole total leaving on the chosen date.
2. Walk cards by due date. For each, find how much of its shortfall can be paid *later*, on its last safe start date, from cash above the reserve. The rest must come from the early payment: the card's floor.
3. Raise short cards to their floors, taking from cards with surplus, later due date first.
4. If surplus is not enough, a later-due card may give up part of a covered minimum, only as far as every following due date still has spare cash.
5. Replay the result. It is offered only if it passes.

If the total cannot work, a **different total** is offered and labelled so; otherwise the answer is "impossible". Minimality is claimed only when the total is unchanged, and is checked against exhaustive search on 3,000 generated profiles (`tests/unit/invariants.test.ts`).

With *C* cards (at most 4) and *R* ledger rows, one attempt is O(R log R + C·R + C²), with at most three totals tried. No amount is searched paise by paise.

## Reverse goal planning (`target.ts`)

`allowed = floor(total limit × target)`, `required = balance − allowed`. The engine then replays a full schedule on each candidate date and reports one of: already met, met but not safe, feasible, not by that date, at risk, cutoff missed, infeasible, or blocked by missing data. It also reports the earliest posting date and the ledger row that limits the amount.

## Payment timing (`timing.ts`)

Compares paying now with waiting for income. Both end with the same balances per card. Reporting estimate: reference days 9, 16, 23 and month-end; changed accounts submitted 4 days later; full files by the 5th of the next month; 3 days to process. Paying early is advised only when an earlier balance could be processed before the review date **and** cash, reserve and minimums hold.

## Stress simulation (`stress.ts`)

- **Salary delay**: the selected income event is moved, not duplicated. Each delay from 0 to 45 days is replayed to find the last that passes and the first that fails, per constraint.
- **Emergency expense**: the largest extra amount that keeps the reserve, and keeps cash above ₹0, on the chosen date.
- **Posting lag**: tested from 0 to 14 days.

A constraint that cannot be calculated is left out and explained, never reported as passing.

## Statement verification (`evidence.ts`)

Records are appended: payment started, payment posted, statement balance, loan status, score, or a reversal withdrawing an earlier record. Money cannot post before it was started or exceed what was planned. A statement balance is reported as match, waiting for newer data, stale, pending posting, before the plan, or discrepancy. The saved forecast is never rewritten, and a score change is never attributed to the plan.

## Worked examples

From `tests/unit/acceptance.test.ts`. Sample: ₹50,000 cash, ₹5,000 reserve; Card A ₹40,000 of ₹50,000 (minimum ₹2,000, due 4 Jan); Card B ₹30,000 of ₹50,000 (minimum ₹1,500, due 5 Jan); salary ₹70,000 on 30 Dec; EMI ₹24,000 on 26 Dec.

| Case | Result |
|---|---|
| Starting utilisation | 70% (A 80%, B 60%) |
| Most that can be paid today / across the cycle | ₹15,000 / ₹55,000 |
| Salary 7 days late, all ₹15,000 to Card A | Correction moves exactly ₹1,500 from A to B |
| Same, moving only ₹1,499 | ₹1 of B's minimum outstanding, ₹1 below reserve |
| Card A only, salary delay | Holds for 5 days late, fails at 6 |
| ₹1 extra expense on 25 Dec | Reserve broken; fix lowers the total to ₹14,999 |
| Late salary and ₹5,000 expense | Total adjusted to ₹10,000 (A ₹8,500, B ₹1,500) |
| Goal 20% by 23 Dec | Short by ₹35,000 |
| Goal 20% by 31 Dec | Feasible; ₹10,000 left after the January EMI |
| Pay ₹25,000 before salary | ₹5,000 deficit on 26 Dec |

## Assumptions and limitations

- No new purchases, unknown transfers, interest or fees; no prior revolving balance.
- A posted payment reduces the open statement first, and the minimum by the same amount.
- Opening cash already reflects everything before `asOf`.
- Calendar days, not business days.
- Reporting and card rules are modelled estimates and were not re-checked against live sources.
- No score model. Nothing here predicts a score or a lender decision.

References for the modelled rules: [TransUnion CIBIL report guide](https://www.cibil.com/content/dam/cibil/consumer/CIBIL-Report-Understanding.pdf), [RBI card directions](https://www.rbi.org.in/scripts/BS_ViewMasDirections.aspx?id=13155), [RBI credit information amendment directions](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13189).
