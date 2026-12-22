"use client";

import { formatDate } from "@/domain/date";
import { formatINR, formatPercent } from "@/domain/money";
import type { WirePath } from "../api";
import { useStore } from "../state";
import { AllocationBar, cardLabel, Details, Flag, rupees, toneFor, usageText } from "../ui";

export function CompareTab() {
  const { profile, result, setProfile } = useStore();
  if (!profile || !result) return null;
  const cards = profile.cards;
  const paths: { id: string; label: string; byCard: Record<string, string>; total: string; path: WirePath }[] = [
    { id: "yours", label: "Your proposal", byCard: profile.draft.byCard, total: profile.draft.total, path: result.candidate },
  ];
  if (result.alternative)
    paths.push({ id: "even", label: result.alternative.label, byCard: result.alternative.draft.byCard, total: result.alternative.draft.total, path: result.alternative.path });
  const scale = profile.draft.total;

  const row = (label: string, cell: (p: (typeof paths)[number]) => React.ReactNode) => (
    <tr>
      <th scope="row">{label}</th>
      {paths.map((p) => <td key={p.id}>{cell(p)}</td>)}
    </tr>
  );

  return (
    <div className="stack">
      <section className="panel">
        <h2>Same amount, different consequences</h2>
        <p className="muted">Both paths spend {rupees(profile.draft.total)} on {formatDate(profile.draft.initiateOn)}, under the scenario above.</p>
        <div className="bars">
          {paths.map((p) => (
            <div key={p.id}>
              <h3>{p.label}</h3>
              <AllocationBar caption={p.label} scale={scale} segments={cards.map((c, i) => ({ id: c.id, label: cardLabel(c), amount: p.byCard[c.id] ?? "0", tone: toneFor(i) }))} />
            </div>
          ))}
        </div>
        <div className="table-wrap">
          <table className="compare-table">
            <caption className="sr-only">Consequences of each split</caption>
            <thead><tr><th scope="col">Consequence</th>{paths.map((p) => <th scope="col" key={p.id}>{p.label}</th>)}</tr></thead>
            <tbody>
              {row("Combined usage when it posts", (p) => <span className="num big">{usageText(p.path.snapshot.usage)}</span>)}
              {cards.map((c, i) => (
                <tr key={c.id}>
                  <th scope="row">{cardLabel(c)} balance, usage</th>
                  {paths.map((p) => (
                    <td key={p.id} className="num">
                      {rupees(p.path.snapshot.cards[i].current)}{c.limit ? ` · ${formatPercent(p.path.snapshot.cards[i].current, c.limit)}` : ""}
                    </td>
                  ))}
                </tr>
              ))}
              {row("Minimums still needed", (p) => {
                const open = p.path.minimums.map((m, i) => ({ m, c: cards[i] })).filter((x) => x.m.outstandingAfterDraft !== "0" && x.m.status !== "none_due");
                if (!open.length) return <Flag tone="good">None</Flag>;
                return open.map(({ m, c }) => (
                  <div key={c.id}>
                    <Flag tone={m.status === "planned" ? "warn" : "bad"}>
                      {cardLabel(c)}: {rupees(m.outstandingAfterDraft)}
                      {m.dueOn ? ` by ${formatDate(m.dueOn)}` : ""}
                      {m.status === "late" ? " — would be late" : m.status === "unfunded" ? " — not enough cash" : ""}
                    </Flag>
                  </div>
                ));
              })}
              {row("First affected date", (p) =>
                p.path.cash.firstBreach ? <span>{formatDate(p.path.cash.firstBreach.date)} · {p.path.cash.firstBreach.label}</span> : "None",
              )}
              {row("Cash after the card due dates", (p) => <span className="num">{rupees(p.path.cash.afterDues)}</span>)}
              {row("Lowest cash in the forecast", (p) => <span className="num">{rupees(p.path.cash.lowest)}</span>)}
              {row("Gap to reserve", (p) => (p.path.cash.reserveGap === "0" ? <Flag tone="good">None</Flag> : <Flag tone="bad">{rupees(p.path.cash.reserveGap)}</Flag>))}
              {row("Bill still unpaid", (p) => <span className="num">{rupees(p.path.final.unpaidBilled)}</span>)}
            </tbody>
          </table>
        </div>
        {result.candidate.conflict && (
          <div className="banner warn">
            <span>
              <strong>A minimum and your reserve collide.</strong> Pay the minimum: cash is {formatINR(result.candidate.conflict.payMinimumReserveGap)} below the reserve.
              Keep the reserve: {formatINR(result.candidate.conflict.keepReserveUnpaidMinimum)} of the minimum stays unpaid. Paying the minimum is normally the safer of the two.
            </span>
          </div>
        )}
        {result.alternative && result.alternative.path.cash.reserveGap === "0" && result.candidate.cash.reserveGap !== "0" && (
          <button type="button" className="btn" onClick={() => setProfile((p) => ({ ...p, draft: { ...p.draft, byCard: result.alternative!.draft.byCard } }))}>
            Use the even split as my proposal
          </button>
        )}
      </section>

      {result.strategies.length > 0 && (
        <Details title={`Three ways to split the ${formatINR(result.capacity.cycle)} the whole cycle can afford`}>
          <div className="table-wrap">
            <table className="compare-table">
              <thead>
                <tr><th scope="col">Method</th>{cards.map((c) => <th scope="col" key={c.id}>{cardLabel(c)} pays</th>)}{cards.map((c) => <th scope="col" key={c.id}>{cardLabel(c)} usage</th>)}<th scope="col">Combined</th><th scope="col">Bills open</th></tr>
              </thead>
              <tbody>
                {result.strategies.map((s) => (
                  <tr key={s.id}>
                    <th scope="row">{s.label}</th>
                    {cards.map((c) => <td key={c.id} className="num">{rupees(s.split[c.id])}</td>)}
                    {cards.map((c, i) => <td key={c.id} className="num">{c.limit ? formatPercent(s.cards[i].current, c.limit) : "—"}</td>)}
                    <td className="num">{usageText(s.usage)}</td>
                    <td className="num">{s.openStatements}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">
            Balance not covered by these is still owed. Without transaction dates and issuer terms there is no sound basis to call any split cheapest
            or better for a score. A cleared statement leaves the card account open.
          </p>
        </Details>
      )}

      <Details title="After every planned payment, not just this one">
        <p>A later top-up changes each balance once it posts, so the figures above are a snapshot, not the final position.</p>
        <div className="table-wrap">
          <table className="compare-table">
            <thead><tr><th scope="col">Card</th><th scope="col">When this payment posts ({formatDate(result.cycle.snapshot.on)})</th><th scope="col">After all planned payments</th></tr></thead>
            <tbody>
              {cards.map((c, i) => (
                <tr key={c.id}><th scope="row">{cardLabel(c)}</th><td className="num">{rupees(result.cycle.snapshot.cards[i].current)}</td><td className="num">{rupees(result.cycle.final.cards[i].current)}</td></tr>
              ))}
              <tr><th scope="row">Combined usage</th><td className="num">{usageText(result.cycle.snapshot.usage)}</td><td className="num">{usageText(result.cycle.final.usage)}</td></tr>
            </tbody>
          </table>
        </div>
      </Details>
      {result.warnings.map((w) => <p key={w} className="note">{w}</p>)}
    </div>
  );
}
