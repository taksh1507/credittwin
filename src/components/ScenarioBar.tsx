"use client";

// Shocks apply to every tab. The proposal itself is never changed by them.
import { addDays, formatDate } from "@/domain/date";
import { useStore } from "./state";
import { MoneyField, TextField } from "./ui";

export function ScenarioBar() {
  const { profile, setProfile } = useStore();
  if (!profile) return null;
  const { stress } = profile;
  const salary = profile.events.find((e) => e.id === stress.salaryEventId);
  const setStress = (change: Partial<typeof stress>) => setProfile((p) => ({ ...p, stress: { ...p.stress, ...change } }));
  const incomes = profile.events.filter((e) => e.kind === "salary" || e.kind === "other_income");
  const emergencyOn = stress.emergency.amount !== "0";
  const active = stress.delayDays > 0 || emergencyOn;

  return (
    <section className={`scenario ${active ? "active" : ""}`} aria-label="Scenario">
      <div className="scenario-quick">
        <strong>Stress this plan</strong>
        <button type="button" className="chip" aria-pressed={stress.delayDays === 7} disabled={!salary} onClick={() => setStress({ delayDays: stress.delayDays === 7 ? 0 : 7 })}>
          Delay salary 7 days
        </button>
        <button type="button" className="chip" aria-pressed={stress.emergency.amount === "500000"} onClick={() => setStress({ emergency: { ...stress.emergency, amount: stress.emergency.amount === "500000" ? "0" : "500000" } })}>
          Add ₹5,000 emergency
        </button>
        <button type="button" className="btn ghost small" disabled={!active} onClick={() => setStress({ delayDays: 0, emergency: { ...stress.emergency, amount: "0" } })}>
          Reset scenario
        </button>
      </div>
      <details className="scenario-more">
        <summary>
          {salary
            ? `${salary.kind === "salary" ? "Salary" : "Income"} ${formatDate(addDays(salary.on, stress.delayDays))}${stress.delayDays ? ` (${stress.delayDays} days late)` : ""}`
            : "No income selected"}
          {emergencyOn ? ` · emergency on ${formatDate(stress.emergency.on)}` : ""} · change dates and amounts
        </summary>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="delayed-income">Which income is delayed</label>
            <select id="delayed-income" value={stress.salaryEventId ?? ""} onChange={(e) => setStress({ salaryEventId: e.target.value || null, delayDays: 0 })}>
              <option value="">None</option>
              {incomes.map((e) => <option key={e.id} value={e.id}>{e.kind === "salary" ? "Salary" : "Income"} on {formatDate(e.on, true)}</option>)}
            </select>
          </div>
          <TextField label="Days late" type="number" min={0} max={60} value={String(stress.delayDays)} onChange={(v) => setStress({ delayDays: Math.max(0, Math.min(60, Math.round(Number(v) || 0))) })} />
          <TextField label="Emergency date" type="date" min={undefined} value={stress.emergency.on} onChange={(v) => v && setStress({ emergency: { ...stress.emergency, on: v } })} />
          <MoneyField label="Emergency amount" value={stress.emergency.amount} onChange={(v) => v && setStress({ emergency: { ...stress.emergency, amount: v } })} />
          <TextField label="Posting lag (days)" type="number" min={0} max={14} value={String(profile.postingLagDays)} onChange={(v) => setProfile((p) => ({ ...p, postingLagDays: Math.max(0, Math.min(14, Math.round(Number(v) || 0))) }))} />
        </div>
      </details>
    </section>
  );
}
