// Data charts. Each has a text summary and a table with the same values.
import { formatINR } from "@/domain/money";
import { useUid } from "./art";
import { day } from "./format";

const W = 470;
const H = 190;
const LEFT = 42;
const TOP = 10;
const BOTTOM = 30;

const compact = (rupeeValue: number) => (rupeeValue >= 100000 ? `₹${+(rupeeValue / 100000).toFixed(1)}L` : rupeeValue >= 1000 ? `₹${+(rupeeValue / 1000).toFixed(1)}k` : `₹${rupeeValue}`);

export interface BalancePoint {
  date: string;
  balance: string;
}

/** Bank balance after each dated event, as steps, with the reserve drawn across. */
export function BalanceChart({ points, reserve, caption }: { points: BalancePoint[]; reserve: string; caption: string }) {
  const uid = useUid();
  if (points.length === 0) return <p className="note">No dated events to chart yet.</p>;
  const values = points.map((p) => Number(p.balance) / 100);
  const floor = Number(reserve) / 100;
  const low = Math.min(0, ...values);
  const rawTop = Math.max(floor * 1.2, ...values, 1);
  const unit = 10 ** Math.floor(Math.log10(rawTop));
  const high = Math.ceil(rawTop / unit) * unit;
  const time = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const start = time(points[0].date);
  const end = Math.max(time(points.at(-1)!.date), start + 86_400_000);
  const x = (d: string) => LEFT + ((time(d) - start) / (end - start)) * (W - LEFT - 30);
  const y = (v: number) => TOP + (1 - (v - low) / (high - low)) * (H - TOP - BOTTOM);
  const right = W - 30;
  let path = `M${x(points[0].date)} ${y(values[0])}`;
  points.slice(1).forEach((p, i) => (path += `H${x(p.date)}V${y(values[i + 1])}`));
  path += `H${right}`;
  const lowestAt = values.indexOf(Math.min(...values));
  const breached = values[lowestAt] < floor;
  const ticks = [...new Set([points[0].date, points[lowestAt].date, points.at(-1)!.date])];

  return (
    <figure className="chart">
      <svg className="pathchart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Bank balance from ${day(points[0].date)} to ${day(points.at(-1)!.date)}, lowest ${formatINR(points[lowestAt].balance)} on ${day(points[lowestAt].date)}`}>
        <defs>
          <linearGradient id={uid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#006e53" stopOpacity=".2" />
            <stop offset="1" stopColor="#006e53" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[high, high / 2].map((v) => (
          <g key={v}>
            <path d={`M${LEFT} ${y(v)}H${right}`} stroke="#e4ebe7" strokeDasharray="3 3" />
            <text x="0" y={y(v) + 4} fontSize="12" fill="#5b6c67">{compact(v)}</text>
          </g>
        ))}
        <path d={`${path}V${y(low)}H${LEFT}Z`} fill={`url(#${uid})`} />
        <path d={`M${LEFT} ${y(floor)}H${right}`} stroke="#c4603c" strokeDasharray="2 2" />
        <text x="0" y={y(floor) + 4} fontSize="12" fill="#5b6c67">{compact(floor)}</text>
        <text x={LEFT + 3} y={y(floor) - 6} fontSize="12" fill="#a94324">Reserve</text>
        <path d={path} fill="none" stroke="#007b5c" strokeWidth="2.5" />
        {breached && <circle cx={x(points[lowestAt].date)} cy={y(values[lowestAt])} r="5" fill="#b4532f" stroke="#fff" strokeWidth="1.5" />}
        {ticks.map((d, i) => (
          <text key={d} x={x(d)} y={H - 8} fontSize="12" fill="#5b6c67" textAnchor={i === 0 ? "start" : d === points.at(-1)!.date ? "end" : "middle"}>{day(d)}</text>
        ))}
      </svg>
      <figcaption className="note">{caption}</figcaption>
      <table className="sr-only">
        <caption>Balance after each dated event</caption>
        <thead><tr><th scope="col">Date</th><th scope="col">Balance</th></tr></thead>
        <tbody>
          {points.map((p, i) => <tr key={`${p.date}-${i}`}><td>{day(p.date)}</td><td>{formatINR(p.balance)}</td></tr>)}
        </tbody>
      </table>
    </figure>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Only recorded scores are plotted, positioned by report date so gaps stay visible. */
export function ScoreChart({ entries }: { entries: { reportDate: string; score: number }[] }) {
  if (entries.length === 0) return null;
  const shown = entries.slice(-12);
  const time = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const start = time(shown[0].reportDate);
  const span = time(shown.at(-1)!.reportDate) - start;
  const x = (d: string) => (span === 0 ? 210 : 35 + ((time(d) - start) / span) * 395);
  const low = Math.min(...shown.map((e) => e.score));
  const high = Math.max(...shown.map((e) => e.score));
  const y = (s: number) => (high === low ? 70 : 105 - ((s - low) / (high - low)) * 68);
  const line = shown.map((e) => `${x(e.reportDate)},${y(e.score)}`).join(" ");
  const step = Math.ceil(shown.length / 6);
  return (
    <svg className="deltachart" viewBox="0 0 460 170" role="img" aria-label={`Recorded scores: ${shown.map((e) => `${e.score} on ${day(e.reportDate)}`).join(", ")}`}>
      {[44, 75, 106].map((v) => <path key={v} d={`M30 ${v}H440`} stroke="#ffffff30" strokeDasharray="4 5" />)}
      {shown.length > 1 && <polygon points={`${x(shown[0].reportDate)},128 ${line} ${x(shown.at(-1)!.reportDate)},128`} fill="#c6f88418" />}
      {shown.length > 1 && <polyline points={line} fill="none" stroke="#c6f884" strokeWidth="3" />}
      {shown.map((e, i) => (
        <g key={e.reportDate}>
          <circle cx={x(e.reportDate)} cy={y(e.score)} r="5.5" fill="#0c4a3e" stroke="#dcfcae" strokeWidth="3" />
          {(i % step === 0 || i === shown.length - 1) && (
            <>
              <text x={x(e.reportDate)} y={y(e.score) - 15} textAnchor="middle" fill="#fff" fontSize="16" fontWeight="700">{e.score}</text>
              <text x={x(e.reportDate)} y="155" textAnchor="middle" fill="#cee3db" fontSize="15">{MONTHS[Number(e.reportDate.slice(5, 7)) - 1]}</text>
            </>
          )}
        </g>
      ))}
    </svg>
  );
}
