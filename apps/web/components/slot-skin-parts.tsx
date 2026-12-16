import { useId } from "react";

export function SkinSpinGlyph() {
  return <svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M26 12a11 11 0 0 0-18-5L4 11m0-7v7h7M6 20a11 11 0 0 0 18 5l4-4m-7 0h7v7" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export function JokersSpinFace({ label, spinning }: { label: string; spinning: boolean }) {
  const arc = useId();

  return <svg viewBox="0 0 128 128" className="jokers-spin-face" aria-hidden="true">
    <defs><path id={arc} d="M 21 78 A 46 46 0 1 1 107 78" /></defs>
    <text className="jokers-spin-caption" textAnchor="middle">
      <textPath href={`#${arc}`} startOffset="50%">{label}</textPath>
    </text>
    <g transform="translate(0 7)">
      <g className={spinning ? "jokers-spin-arrows is-rotating" : "jokers-spin-arrows"}>
        <path d="M43 42 A30 30 0 0 1 94 64 M85 86 A30 30 0 0 1 34 64" fill="none" stroke="currentColor" strokeWidth="10" />
        <path d="M82 61 H106 L94 79 Z M46 67 H22 L34 49 Z" fill="currentColor" />
      </g>
    </g>
  </svg>;
}

export function SkinSoundGlyph({ sound }: { sound: boolean }) {
  return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m11 5-5 4H3v6h3l5 4V5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />{sound ? <path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /> : <path d="m16 9 5 6m0-6-5 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />}</svg>;
}

export function SkinRoundMetrics({ bet, payout, spinning, lines, cluster, format }: { bet: number; payout: number; spinning: boolean; lines: number; cluster?: boolean; format: (amount: number) => string }) {
  return <div className="slot-lumen-metrics" aria-label="Datos del giro">
    <div><span aria-hidden="true" className="slot-lumen-metric-icon">◉</span><span><small>Apuesta total</small><strong>{format(bet)}</strong></span></div>
    <div><span aria-hidden="true" className="slot-lumen-metric-icon">▤</span><span><small>{cluster ? "Grupo mínimo" : "Líneas"}</small><strong>{cluster ? 3 : lines}</strong></span></div>
    <div><span aria-hidden="true" className="slot-lumen-metric-icon">✦</span><span><small>Premio del giro</small><strong>{spinning ? "—" : format(payout)}</strong></span></div>
  </div>;
}
