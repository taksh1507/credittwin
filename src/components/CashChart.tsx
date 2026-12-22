"use client";

// Dated step chart of cash. The ledger table beside it is the accessible equivalent.
import { diffDays, formatDate } from "@/domain/date";
import { formatINR } from "@/domain/money";

interface Row { id: string; date: string; label: string; balance: string }

const compact = (paise: number) => {
  const rupees = Math.round(paise / 100);
  return `${rupees < 0 ? "−" : ""}₹${Math.abs(rupees) >= 1000 ? `${Math.round(Math.abs(rupees) / 100) / 10}k` : Math.abs(rupees)}`;
};

export function CashChart({ rows, reserve, highlight, summary }: { rows: Row[]; reserve: string; highlight: string | null; summary: string }) {
  const W = 640, H = 260, L = 52, R = 16, T = 20, B = 34;
  const values = rows.map((r) => Number(r.balance));
  const floor = Number(reserve);
  const top = Math.max(...values, floor, 1);
  const bottom = Math.min(...values, 0);
  const span = top - bottom || 1;
  const start = rows[0].date;
  const days = Math.max(1, diffDays(start, rows[rows.length - 1].date));
  // Several rows can share a date, so spread them slightly to keep each step visible.
  const x = (r: Row, i: number) => L + ((diffDays(start, r.date) + (rows.slice(0, i).filter((p) => p.date === r.date).length * 0.35)) / (days + 1)) * (W - L - R);
  const y = (v: number) => T + ((top - v) / span) * (H - T - B);

  let path = `M ${x(rows[0], 0)} ${y(values[0])}`;
  rows.slice(1).forEach((r, i) => {
    path += ` H ${x(r, i + 1)} V ${y(values[i + 1])}`;
  });
  path += ` H ${W - R}`;
  const ticks = [...new Set([top, floor, 0, bottom])];
  const labelled = rows.filter((r, i) => rows.findIndex((p) => p.date === r.date) === i);
  // Label a date only when it has room to the right of the previous label.
  const axis = labelled.reduce<{ date: string; px: number }[]>((out, r) => {
    const px = x(r, rows.indexOf(r));
    if (!out.length || px - out[out.length - 1].px >= 44) out.push({ date: r.date, px });
    return out;
  }, []);

  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className={t === floor ? "reserve-line" : t === 0 ? "zero-line" : "grid-line"} />
            {(t === floor || Math.abs(y(t) - y(floor)) > 12) && <text x={L - 6} y={y(t) + 4} textAnchor="end">{compact(t)}</text>}
          </g>
        ))}
        <text x={W - R} y={y(floor) - 5} textAnchor="end" className="reserve-text">reserve</text>
        <path d={path} className="cash-line" />
        {rows.map((r, i) => (
          <circle key={`${r.id}-${i}`} cx={x(r, i)} cy={y(values[i])} r={highlight === r.id ? 7 : 3.5} className={values[i] < 0 ? "point bad" : values[i] < floor ? "point warn" : "point"}>
            <title>{`${formatDate(r.date)} ${r.label}: ${formatINR(r.balance)}`}</title>
          </circle>
        ))}
        {axis.map((tick) => (
          <text key={tick.date} x={tick.px} y={H - 10} textAnchor="middle">{formatDate(tick.date)}</text>
        ))}
      </svg>
      <figcaption>{summary}</figcaption>
    </figure>
  );
}
