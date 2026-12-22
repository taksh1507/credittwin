// Property checks over many generated profiles. A fixed seed keeps every run identical.
import { describe, expect, it } from "vitest";
import { equalAmounts, equalUsage, clearSmallestBill, type Slot } from "@/domain/allocation";
import { applyStress } from "@/domain/ledger";
import { sum } from "@/domain/money";
import { requiredPath, type Path } from "@/domain/paths";
import { smallestRepair } from "@/domain/repair";
import { simulate } from "@/domain/simulate";
import type { Profile } from "@/domain/types";
import { profileWith } from "./helpers";

let seed = 20261222;
const rand = (n: number) => {
  seed = (seed * 48271) % 2147483647;
  return seed % n;
};
const big = (n: number) => BigInt(rand(n));

/** A two-card profile measured in single paise, small enough to try every split. */
function tiny(): Profile {
  const base = profileWith();
  const lag = rand(3);
  const cards = base.cards.map((c) => {
    const current = 50n + big(150);
    const minimumDue = big(Number(current / 2n) + 1);
    return { ...c, limit: 400n, current, statementDue: current, minimumDue, dueOn: `2026-12-${24 + rand(8)}` };
  });
  const total = big(Number(cards[0].current) + 1);
  const toB = total === 0n ? 0n : big(Number(total < cards[1].current ? total : cards[1].current) + 1);
  const toA = total - toB > cards[0].current ? cards[0].current : total - toB;
  return {
    ...base,
    cards,
    openingCash: 100n + big(300),
    reserve: big(80),
    postingLagDays: lag,
    events: [
      { id: "cost", kind: "essential", on: "2026-12-23", amount: big(80) },
      { id: "emi", kind: "emi", on: "2026-12-26", amount: big(120) },
      { id: "pay", kind: "salary", on: `2026-12-${25 + rand(6)}`, amount: big(250) },
    ],
    draft: { initiateOn: rand(4) === 0 ? `2026-12-${23 + rand(8)}` : "2026-12-22", total: toA + toB, byCard: { A: toA, B: toB } },
    stress: { salaryEventId: "pay", delayDays: 0, emergency: { on: "2026-12-25", amount: 0n } },
    target: null,
    reviewOn: null,
  };
}

const passes = (p: Path) => p.trimmed === 0n && p.cash.reserveGap === 0n && p.minimums.every((m) => m.status !== "late" && m.status !== "unfunded");
const abs = (v: bigint) => (v < 0n ? -v : v);

describe("smallest correction against exhaustive search", { timeout: 120_000 }, () => {
  it("is feasible, sums exactly and is the fewest paise moved, on 3,000 profiles", () => {
    const seen: Record<string, number> = {};
    for (let i = 0; i < 3000; i++) {
      const p = tiny();
      const events = applyStress(p, p.stress);
      const repair = smallestRepair(p, events);
      seen[repair.status] = (seen[repair.status] ?? 0) + 1;
      const { total, byCard } = p.draft;
      let best: bigint | null = null;
      for (let a = 0n; a <= total && a <= p.cards[0].current; a++) {
        const b = total - a;
        if (b > p.cards[1].current) continue;
        if (!passes(requiredPath(p, events, { ...p.draft, byCard: { A: a, B: b } }))) continue;
        const moved = abs(a - byCard.A);
        if (best === null || moved < best) best = moved;
      }
      const context = `case ${i}: ${JSON.stringify(p, (_k, v) => (typeof v === "bigint" ? Number(v) : v))}`;
      if (best === null) {
        expect(["adjust_total", "impossible"], context).toContain(repair.status);
      } else if (best === 0n) {
        expect(repair.status, context).toBe("not_needed");
      } else {
        expect(repair.status, context).toBe("fix");
        expect(repair.moved, context).toBe(best);
      }
      if (repair.proposed) {
        expect(sum(Object.values(repair.proposed.byCard)), context).toBe(repair.proposed.total);
        for (const c of p.cards) expect(repair.proposed.byCard[c.id] <= c.current, context).toBe(true);
        expect(passes(requiredPath(p, events, repair.proposed)), context).toBe(true);
      }
    }
    // The generator must actually exercise the interesting outcomes.
    expect(seen.fix).toBeGreaterThan(30);
    expect(seen.not_needed).toBeGreaterThan(10);
  });
});

describe("ledger and allocation invariants, on 300 profiles", { timeout: 60_000 }, () => {
  it("each transfer leaves cash once, no card is overpaid and no minimum is paid twice", () => {
    for (let i = 0; i < 300; i++) {
      const p = tiny();
      const r = simulate(p);
      const fixed = sum(p.events.map((e) => (e.kind === "salary" ? e.amount : -e.amount)));
      for (const path of [r.baseline, r.candidate, r.cycle, r.wait]) {
        expect(path.cash.final).toBe(p.openingCash + fixed - path.totalPaid);
        expect(path.rows.filter((x) => x.type === "payment")).toHaveLength(path.payments.filter((x) => x.amount > 0n).length);
        for (const c of p.cards) {
          const mine = path.payments.filter((x) => x.cardId === c.id);
          expect(sum(mine.map((x) => x.amount)) <= c.current, `case ${i} overpays ${c.id}`).toBe(true);
          const forced = sum(mine.filter((x) => x.kind === "minimum").map((x) => x.amount));
          const already = sum(mine.filter((x) => x.kind === "draft" && x.postOn <= c.dueOn!).map((x) => x.amount));
          expect(forced <= (c.minimumDue! > already ? c.minimumDue! - already : 0n), `case ${i} repeats a minimum`).toBe(true);
        }
      }
    }
  });

  it("splits sum to the total (capped at what is owed) without exceeding a balance", () => {
    for (let i = 0; i < 300; i++) {
      const slots: Slot[] = Array.from({ length: 2 + rand(3) }, (_, n) => {
        const balance = big(100000);
        return { cardId: `c${n}`, balance, limit: 1n + big(200000), statement: balance, floor: big(500) };
      });
      const owed = sum(slots.map((s) => s.balance));
      const total = big(400000);
      for (const split of [equalAmounts(slots, total), equalUsage(slots, total), clearSmallestBill(slots, total).split]) {
        expect(sum(Object.values(split))).toBe(total < owed ? total : owed);
        for (const s of slots) expect(split[s.cardId] >= 0n && split[s.cardId] <= s.balance).toBe(true);
      }
    }
  });
});
