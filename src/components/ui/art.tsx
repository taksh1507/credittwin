// Decorative shapes from the design: wave lines, orbit rings and tick gauges. No figure is invented here.
import { SCORE_MAX, SCORE_MIN } from "@/domain/scores";
import { useId } from "react";

export function Waves() {
  return (
    <svg className="waves" viewBox="0 0 420 270" preserveAspectRatio="none" fill="none" stroke="#b2fac1" strokeWidth=".88" opacity="0.61" aria-hidden="true">
      {Array.from({ length: 46 }, (_, k) => (
        <path key={k} d={`M-40 ${208 + 3.4 * k} C 151 ${371 - 1.5 * k} ${304 - 1.6 * k} ${245 - 6.3 * k} 500 ${-80 + 6.6 * k}`} />
      ))}
    </svg>
  );
}

export function Orbits() {
  return (
    <svg className="orbits" viewBox="0 0 600 600" stroke="#84c499" fill="none" aria-hidden="true">
      {[150, 180, 210, 240, 270, 300, 330].map((r, i) => (
        <circle key={r} cx="300" cy="301" r={r} opacity={0.6 - i * 0.058} />
      ))}
      <circle cx="284" cy="62" r="6" fill="#79bd58" />
      <circle cx="115" cy="507" r="5" fill="#087056" />
    </svg>
  );
}

const TICKS = 51;
function Ticks({ colour }: { colour: (share: number) => string }) {
  return (
    <svg viewBox="0 0 260 136" aria-hidden="true">
      {Array.from({ length: TICKS }, (_, i) => (
        <path key={i} d="M11 129H29" stroke={colour((i / (TICKS - 1)) * 100)} strokeWidth="4.3" strokeLinecap="round" transform={`rotate(${i * 3.6} 130 129)`} />
      ))}
    </svg>
  );
}

/** A score the user entered, on the 300–900 scale. With no score the arc stays empty. */
export function ScoreGauge({ score, caption }: { score: number | null; caption: string }) {
  const share = score === null ? -1 : ((score - SCORE_MIN) / (SCORE_MAX - SCORE_MIN)) * 100;
  return (
    <>
      <div className="gauge" role="img" aria-label={score === null ? "No score entered" : `Score ${score} on a scale of ${SCORE_MIN} to ${SCORE_MAX}, ${caption}`}>
        <Ticks colour={(at) => (at <= share ? "#c5f78a" : "#ffffff3d")} />
        <div className="center">
          <div className="big">{score ?? "—"}</div>
          <span className="mut">{caption}</span>
        </div>
      </div>
      <div className="range" aria-hidden="true"><span>{SCORE_MIN}</span><span>{SCORE_MAX}</span></div>
    </>
  );
}

/** Utilisation now, after the first payment and after the full plan, on one arc. */
export function UsageGauge({ now, first, final, label }: { now: number; first: number; final: number; label: string }) {
  return (
    <div className="gauge" role="img" aria-label={`Projected utilisation ${label}`}>
      <Ticks colour={(at) => (at <= final ? "#056b4e" : at <= first ? "#8fd27a" : at <= now ? "#bfd6c9" : "#e8eeea")} />
      <div className="center">
        <div className="big">{label}</div>
        <small>Projected</small>
      </div>
    </div>
  );
}

export function CardChip({ id, index }: { id: string; index: number }) {
  const light = index % 2 === 1;
  return (
    <span className={light ? "micro b" : "micro"} aria-hidden="true">
      <svg className="chipwave" viewBox="0 0 49 32" preserveAspectRatio="none"><path d="M18 34C30 24 38 14 52 8V34Z" /></svg>
      <span>{id.slice(0, 1).toUpperCase()}</span>
    </span>
  );
}

/** A twenty-step usage bar. The exact figure is always written beside it. */
export function Scale({ share, label }: { share: number; label: string }) {
  const on = Math.round(share / 5);
  return (
    <div className="scale" role="img" aria-label={label}>
      {Array.from({ length: 20 }, (_, i) => <span key={i} className={i < on ? "on" : ""} />)}
    </div>
  );
}

export function Track({ share, label, tone }: { share: number; label: string; tone?: "lime" | "pale" }) {
  return (
    <div className={`track ${tone ?? ""}`} role="img" aria-label={label}>
      <i style={{ width: `${Math.max(0, Math.min(100, share))}%` }} />
    </div>
  );
}

export function useUid() {
  return useId().replace(/:/g, "");
}
