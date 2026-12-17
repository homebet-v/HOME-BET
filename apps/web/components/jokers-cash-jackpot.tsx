"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cashJackpotTiers, firstCashJackpotMatch, type CashJackpotTier } from "@homebet/proveedores/jokers-cash-jackpot";
import type { HouseCashJackpotView } from "@/lib/house-play";
import "./jokers-cash-jackpot.css";

type Format = (cents: number) => string;
const coinRimAngles = Array.from({ length: 24 }, (_, index) => `${index * 15}deg`);

export function CashJackpotMeter({ betCents, format }: { betCents: number; format: Format }) {
  return <section className="cash-jackpot-meter" aria-label="Jackpot">
    <ul className="cash-jackpot-tiers">
      {cashJackpotTiers.map(({ name, multiplier }) => {
        const amount = format(betCents * multiplier);
        return <li key={name}>
          <img src={`/images/slots/jokers-swells-cash/jackpot-${name.toLowerCase()}.webp`} alt={name} width={240} height={112} />
          <small data-long-amount={amount.length > 9 || undefined}>{amount} <span className="sr-only">fichas</span></small>
        </li>;
      })}
    </ul>
  </section>;
}

type CashJackpotBoardProps = {
  betCents: number;
  format: Format;
  onContinue: (prizeCents: number) => void;
} & (
  { tiles: readonly CashJackpotTier[]; state?: never; onReveal?: never }
  | { tiles?: never; state: HouseCashJackpotView; onReveal: (index: number) => Promise<string | null> }
);

export function CashJackpotBoard({ tiles, state, onReveal, betCents, format, onContinue }: CashJackpotBoardProps) {
  const [demoRevealed, setDemoRevealed] = useState<number[]>([]);
  const [selection, setSelection] = useState<{ cell: number; finishing: boolean; reducedMotion: boolean } | null>(null);
  const [error, setError] = useState("");
  const revealed = new Map<number, CashJackpotTier>();
  if (tiles) {
    for (const cell of demoRevealed) revealed.set(cell, tiles[cell]);
  } else {
    for (const { cell, multiplier } of state.revealed) {
      const tier = cashJackpotTiers.find(item => item.multiplier === multiplier);
      if (tier) revealed.set(cell, tier);
    }
  }
  const winner = tiles ? firstCashJackpotMatch([...revealed.values()])
    : cashJackpotTiers.find(tier => tier.multiplier === state.winnerMultiplier);
  const visibleWinner = selection === null ? winner : undefined;
  const heading = useRef<HTMLHeadingElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest(".slot-board-stage")?.scrollIntoView({ block: "center" });
  }, []);
  useEffect(() => { if (visibleWinner) continueButton.current?.focus({ preventScroll: true }); }, [visibleWinner]);

  async function reveal(index: number) {
    if (selection || winner || revealed.has(index)) return;
    setSelection({ cell: index, finishing: false, reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches });
    if (onReveal) {
      setError("");
      try {
        const message = await onReveal(index);
        if (message) {
          setError(message);
          setSelection(null);
        }
      } catch {
        setError("No se pudo revelar la casilla. Volvé a intentar.");
        setSelection(null);
      }
    } else {
      setDemoRevealed(current => current.includes(index) || firstCashJackpotMatch(current.map(cell => tiles[cell]))
        ? current : [...current, index]);
    }
  }

  return <section className="slot-bonus cash-jackpot-board" aria-labelledby="cash-jackpot-board-title">
    <h2 id="cash-jackpot-board-title" ref={heading} tabIndex={-1}>{tiles ? "Jackpot demo" : "Jackpot"}</h2>
    <p>Elegí una casilla por vez. El primer nivel que revele tres iguales gana.</p>
    <div className="cash-jackpot-cells" role="group" aria-label="Tablero de 5 columnas y 3 filas">
      {Array.from({ length: 15 }, (_, index) => {
        const tier = revealed.get(index);
        const flipping = selection?.cell === index;
        const showingResult = flipping && !!tier && (selection.finishing || selection.reducedMotion);
        const spinning = flipping && !showingResult && !selection.reducedMotion;
        return <button key={index} type="button" data-tier={tier?.name}
          data-winning={tier && visibleWinner === tier || undefined}
          aria-label={tier && !flipping ? `Casilla ${index + 1}: ${tier.name}` : `Elegir casilla ${index + 1}`}
          aria-busy={flipping && !tier || undefined} aria-disabled={!!tier || !!selection || undefined}
          disabled={!!visibleWinner} onClick={() => void reveal(index)}>
          <span className="cash-jackpot-coin" data-flipping={showingResult ? "revealing" : spinning ? "spinning" : undefined} aria-hidden="true"
            onAnimationIteration={(event) => {
              if (spinning && tier && event.target === event.currentTarget) setSelection({ ...selection, finishing: true });
            }}
            onAnimationEnd={(event) => {
              if (showingResult && event.target === event.currentTarget) setSelection(null);
            }}>
            {spinning && coinRimAngles.map((angle) => <span key={angle} className="cash-jackpot-rim-segment" style={{ "--jackpot-rim-angle": angle } as CSSProperties} />)}
            {(spinning || !tier) && <span className="cash-jackpot-face cash-jackpot-face-hidden">?</span>}
            {spinning && <span className="cash-jackpot-face cash-jackpot-face-hidden cash-jackpot-face-reverse">?</span>}
            {tier && !spinning && <span className="cash-jackpot-face cash-jackpot-face-result">{tier.name}</span>}
          </span>
        </button>;
      })}
    </div>
    <div className="cash-jackpot-result" role="status">
      {visibleWinner && <strong>{visibleWinner.name} ×{visibleWinner.multiplier} · {format(betCents * visibleWinner.multiplier)} {tiles ? "fichas demo" : "fichas"}</strong>}
    </div>
    {error && <p role="alert">{error}</p>}
    {visibleWinner && <button className="cash-jackpot-continue" ref={continueButton} type="button"
      onClick={() => onContinue(betCents * visibleWinner.multiplier)}>Continuar jugando</button>}
  </section>;
}
