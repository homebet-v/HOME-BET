"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  cashOutMines, MINES_BOARD_SIZE, MINES_CASHOUT_INTERVAL, MINES_HOUSE_BETS, MINES_OPTIONS, minesRoundView, openMinesRound, revealMinesCell,
  type MineCount, type MinesRound, type MinesRoundView, type MinesSessionView,
} from "@homebet/proveedores/mines-engine";
import { DEMO_CHIP_AMOUNTS, DemoChipPicker } from "./demo-chip-picker";
import { JokersGameHeader } from "./jokers-game-header";
import { collectHouseMines, loadHouseMines, revealHouseMines, startHouseMines, type HouseResult } from "@/lib/house-play-actions";
import styles from "./mines-demo.module.css";

const STARTING_BALANCE = 50_000_000;
const MIN_WAGER_CENTS = DEMO_CHIP_AMOUNTS[0] * 100;
const credits = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2 });
const signed = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2, signDisplay: "exceptZero" });
const multiplier = new Intl.NumberFormat("es-PY", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const percent = new Intl.NumberFormat("es-PY", { style: "percent", maximumFractionDigits: 1 });
const mineLabels = { 3: "Bajo", 5: "Medio", 8: "Alto" };

type Session = MinesSessionView;

function newSession(): Session {
  return { balance: STARTING_BALANCE, round: null, history: [] };
}

function settleRound(session: Session, round: MinesRoundView): Session {
  if (round.phase === "playing") return { ...session, round };
  return {
    round,
    balance: session.balance + round.payoutCents,
    history: [round, ...session.history].slice(0, 8),
  };
}

function cellAppearance(round: MinesRoundView | null, cell: number) {
  if (!round) return "sealed";
  if (round.gems.includes(cell)) return "gem";
  if (round.phase === "playing") return "sealed";
  if (round.hit === cell) return "hit";
  return round.mines?.includes(cell) ? "mine" : "safe";
}

const cellLabels = { sealed: "cerrada", gem: "gema encontrada", hit: "mina activada", mine: "mina", safe: "gema sin recoger" };

function RoundAlert({ round, unit }: { round: MinesRoundView; unit: string }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 2_300);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) return null;
  const won = round.phase === "cashed";
  const completed = round.gems.length + round.mineCount === MINES_BOARD_SIZE;
  return (
    <div className={styles.roundAlert} data-outcome={won ? "win" : "loss"}>
      <i aria-hidden="true" />
      <strong>{won ? (completed ? "¡Bóveda completa!" : "¡Cobro confirmado!") : "Encontraste una mina"}</strong>
      {won ? (
        <><span>Cobraste {credits.format(round.payoutCents / 100)} {unit}</span>
          <b>Neto {signed.format((round.payoutCents - round.wagerCents) / 100)} {unit}</b></>
      ) : <span>Perdiste {credits.format(round.wagerCents / 100)} {unit} en esta ronda.</span>}
    </div>
  );
}

export function MinesDemo({ onExit, house = false, initialSession }: { onExit?: () => void; house?: boolean; initialSession?: MinesSessionView } = {}) {
  const router = useRouter();
  const player = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<Session>(() => initialSession ?? (house ? { balance: 0, round: null, history: [] } : newSession()));
  const demoRound = useRef<MinesRound | null>(null);
  const [ready, setReady] = useState(!house || !!initialSession);
  const [busy, setBusy] = useState(house && !initialSession);
  const [error, setError] = useState("");
  const requestLock = useRef(house && !initialSession);
  const [stake, setStake] = useState(MIN_WAGER_CENTS);
  const [mineCount, setMineCount] = useState<MineCount>(MINES_OPTIONS[0]);
  const [sound, setSound] = useState(false);
  const [panel, setPanel] = useState<"rules" | "history" | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const { balance, round, history } = session;
  const playing = round?.phase === "playing";
  const quote = round?.quote ?? null;
  const found = round?.gems.length ?? 0;
  const affordable = ready && stake <= balance;
  const activeMineCount = round?.mineCount ?? mineCount;
  const canCollect = round?.canCollect ?? false;
  const unit = house ? "fichas" : "cr.";
  const untilCollect = Math.min(MINES_CASHOUT_INTERVAL - found % MINES_CASHOUT_INTERVAL, MINES_BOARD_SIZE - activeMineCount - found);

  useEffect(() => () => { void audio.current?.close().catch(() => undefined); }, []);
  useEffect(() => {
    if (!house || initialSession) return;
    let alive = true;
    void loadHouseMines().then(result => {
      if (!alive) return;
      if (result.ok) { setSession(result.state); setReady(true); }
      else setError(result.message);
    }).catch(() => { if (alive) setError("No se pudo consultar el saldo."); }).finally(() => {
      if (alive) { requestLock.current = false; setBusy(false); }
    });
    return () => { alive = false; };
  }, [house, initialSession]);
  useEffect(() => {
    const focused = document.activeElement;
    if (playing && focused === action.current) {
      grid.current?.querySelector("button")?.focus({ preventScroll: true });
    } else if (!playing && grid.current?.contains(focused)) {
      action.current?.focus({ preventScroll: true });
    }
  }, [playing]);

  function toggleSound() {
    if (sound) { setSound(false); return; }
    if (typeof AudioContext === "undefined") return;
    audio.current ??= new AudioContext();
    void audio.current.resume().then(() => setSound(true), () => setSound(false));
  }

  function playSound(outcome: "gem" | "cashed" | "lost") {
    const context = audio.current;
    if (!sound || context?.state !== "running") return;
    const tone = context.createOscillator();
    const envelope = context.createGain();
    const now = context.currentTime;
    const start = outcome === "lost" ? 142 : outcome === "cashed" ? 525 : 640;
    const end = outcome === "lost" ? 65 : outcome === "cashed" ? 880 : 925;
    const duration = outcome === "gem" ? 0.14 : 0.28;
    tone.frequency.setValueAtTime(start, now);
    tone.frequency.exponentialRampToValueAtTime(end, now + duration * 0.8);
    envelope.gain.setValueAtTime(0.06, now);
    envelope.gain.exponentialRampToValueAtTime(0.001, now + duration);
    tone.connect(envelope).connect(context.destination);
    tone.start();
    tone.stop(now + duration + 0.01);
  }

  async function requestHouse(operation: () => Promise<HouseResult<MinesSessionView>>, withSound = false) {
    if (requestLock.current) return;
    requestLock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await operation();
      if (!result.ok) throw new Error(result.message);
      setSession(result.state);
      setReady(true);
      if (withSound && result.state.round) playSound(result.state.round.phase === "playing" ? "gem" : result.state.round.phase);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo cerrar la jugada.");
      try {
        const confirmed = await loadHouseMines();
        if (!confirmed.ok) throw new Error(confirmed.message);
        setSession(confirmed.state);
        setReady(true);
      } catch { setReady(false); }
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  }

  function begin() {
    if (playing || !affordable || busy) return;
    const id = crypto.randomUUID();
    if (house) { void requestHouse(() => startHouseMines(id, stake, mineCount)); return; }
    if (demoRound.current?.phase === "playing") return;
    const next = openMinesRound(stake, mineCount);
    demoRound.current = next;
    setSession((current) => current.round?.phase === "playing" || stake > current.balance
      ? current
      : { ...current, balance: current.balance - stake, round: minesRoundView(id, next) });
  }

  function reveal(cell: number) {
    if (!round || !playing || round.gems.includes(cell) || busy || !ready) return;
    if (house) { void requestHouse(() => revealHouseMines(round.id, cell), true); return; }
    if (!demoRound.current) return;
    const next = revealMinesCell(demoRound.current, cell);
    demoRound.current = next;
    playSound(next.phase === "playing" ? "gem" : next.phase);
    setSession((current) => current.round?.id === round.id && current.round.phase === "playing" ? settleRound(current, minesRoundView(round.id, next)) : current);
  }

  function collect() {
    if (!round || !canCollect || busy || !ready) return;
    if (house) { void requestHouse(() => collectHouseMines(round.id), true); return; }
    if (!demoRound.current) return;
    const next = cashOutMines(demoRound.current);
    demoRound.current = next;
    playSound("cashed");
    setSession((current) => current.round?.id === round.id && current.round.phase === "playing" ? settleRound(current, minesRoundView(round.id, next)) : current);
  }

  function chooseMines(count: MineCount) {
    setMineCount(count);
    setSession((current) => current.round?.phase === "playing" ? current : { ...current, round: null });
  }

  function reset() {
    if (playing || house) return;
    demoRound.current = null;
    setSession(newSession());
    setStake(MIN_WAGER_CENTS);
    setMineCount(MINES_OPTIONS[0]);
    setPanel(null);
  }

  return (
    <div ref={player} className={styles.game} data-mobile-demo data-house-window={onExit ? true : undefined}>
      <JokersGameHeader player={player} balance={ready ? credits.format(balance / 100) : "—"} demo={!house} onBack={onExit ?? (() => router.push("/juegos"))}>
        <button type="button" aria-expanded={panel === "rules"} aria-controls="mines-rules" aria-label="Cómo se juega"
          onClick={() => setPanel(panel === "rules" ? null : "rules")}><span className={styles.infoIcon} aria-hidden="true">i</span></button>
        <button type="button" aria-pressed={sound} aria-label="Sonido" onClick={toggleSound}>
          <span className={styles.soundIcon} data-enabled={sound} aria-hidden="true"><i /></span>
        </button>
        <button type="button" aria-expanded={panel === "history"} aria-controls="mines-history" aria-label="Historial de rondas"
          onClick={() => setPanel(panel === "history" ? null : "history")}><span className={styles.historyIcon} aria-hidden="true" /></button>
      </JokersGameHeader>

      <section id="mines-rules" className={styles.popover} hidden={panel !== "rules"}>
        <h2>Cómo se juega</h2>
        <ol>
          <li>Elegí cuántas minas esconder y cuántas {house ? "fichas" : "fichas de práctica"} apostar.</li>
          <li>Abrí casillas. Cada gema aumenta el cobro. Una mina termina la ronda y perdés la apuesta.</li>
          <li>Podés cobrar al encontrar 5, 10, 15 o 20 gemas. Si encontrás todas las gemas del tablero, la bóveda paga automáticamente.</li>
        </ol>
        <p>Cada tablero se mezcla al iniciar la ronda. El cobro incluye la apuesta y aplica un factor del 97 % sobre el pago justo, con redondeo hacia abajo.</p>
      </section>
      <section id="mines-history" className={styles.popover} hidden={panel !== "history"}>
        <h2>Últimas rondas</h2>
        {history.length ? (
          <table aria-label="Resultados de las últimas rondas">
            <thead><tr><th>Minas</th><th>Gemas</th><th>Apuesta</th><th>Neto</th></tr></thead>
            <tbody>{history.map((entry, index) => {
              const net = entry.payoutCents - entry.wagerCents;
              return <tr key={index}>
                <td>{entry.mineCount}</td><td>{entry.gems.length}</td>
                <td>{credits.format(entry.wagerCents / 100)} {unit}</td>
                <td data-net={Math.sign(net)}>{signed.format(net / 100)} {unit}</td>
              </tr>;
            })}</tbody>
          </table>
        ) : <p>Todavía no hay rondas terminadas.</p>}
      </section>

      <div className={styles.title}>
        <span className={styles.divider} aria-hidden="true"><i /></span>
      </div>
      <div className={styles.alertLayer} role="status" aria-atomic="true">
        {round && !playing && <RoundAlert key={round.id} round={round} unit={unit} />}
      </div>

      <div className={styles.layout}>
        <section className={styles.board} aria-label="Bóveda de 25 casillas">
          <div className={styles.boardHud}>
            <span><i className={styles.miniGem} aria-hidden="true" /> Gemas <b>{found}/{MINES_BOARD_SIZE - activeMineCount}</b></span>
            <span><i className={styles.miniMine} aria-hidden="true" /> Minas <b>{activeMineCount}</b></span>
          </div>
          <div ref={grid} className={styles.grid} role="group" aria-label="Casillas de la bóveda">
            {Array.from({ length: MINES_BOARD_SIZE }, (_, cell) => {
              const appearance = cellAppearance(round, cell);
              const open = ready && !busy && playing && appearance === "sealed";
              return (
                <button key={cell} type="button" className={styles.cell} data-cell={appearance}
                  aria-label={`Casilla ${cell + 1}, ${cellLabels[appearance]}`}
                  aria-disabled={!open} tabIndex={playing ? 0 : -1} onClick={() => reveal(cell)}>
                  <span aria-hidden="true" />
                </button>
              );
            })}
          </div>
          {(!round || playing) && <div className={styles.status} role="status" aria-atomic="true">
            {playing ? (
              <><strong>{found === 0 ? "Elegí la primera casilla" : `${found} ${found === 1 ? "gema encontrada" : "gemas encontradas"}`}</strong>
                <span>{canCollect ? "Cobrá o seguí hasta el siguiente punto de cobro."
                  : untilCollect === 1 ? "Falta 1 gema para cobrar." : `Faltan ${untilCollect} gemas para cobrar.`}</span></>
            ) : <strong>Iniciá una ronda para abrir la bóveda</strong>}
          </div>}
        </section>

        <section className={styles.console} aria-label="Controles de Minas">
          <div className={styles.settings} hidden={playing}>
            <fieldset disabled={playing || busy || !ready}>
              <legend>Minas ocultas</legend>
              <div className={styles.mineChoices}>
                {MINES_OPTIONS.map((count) => (
                  <button type="button" key={count} aria-pressed={mineCount === count} onClick={() => chooseMines(count)}>
                    <strong><i className={styles.miniMine} aria-hidden="true" /> {count}</strong><span>{mineLabels[count]}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            <DemoChipPicker options={house ? MINES_HOUSE_BETS.map(amount => amount / 100) : DEMO_CHIP_AMOUNTS} value={stake / 100} balance={balance / 100} disabled={!!playing || busy || !ready} unit={house ? "fichas" : "créditos"}
              onChange={(amount) => setStake(amount * 100)} />
          </div>
          {playing && quote && (
            <div className={styles.payout} data-ready={canCollect}>
              <div><span>Cobro disponible</span><strong>{canCollect ? credits.format(quote.payoutCents / 100) : "—"} <small>{unit}</small></strong></div>
              <div className={styles.rate}><strong>{canCollect ? `${multiplier.format(quote.multiplier)}×` : "—"}</strong>
                <span>{percent.format(quote.nextSafeProbability)} de hallar gema</span></div>
            </div>
          )}
          {playing ? (
            <button ref={action} type="button" className={styles.primary} aria-disabled={!ready || busy || !canCollect} onClick={collect}>
              {busy ? "Minando…" : canCollect && quote ? `Cobrar ${credits.format(quote.payoutCents / 100)} ${unit}` : "Cobrar"}
            </button>
          ) : (
            <button ref={action} type="button" className={styles.primary} aria-disabled={!affordable || busy} onClick={begin}>
              {busy ? (ready ? "Minando…" : "Consultando saldo…") : round ? "Abrir otra mina" : "Abrir mina"}
            </button>
          )}
          <div className={styles.footer}>
            {error && <p role="alert">{error}</p>}
            {!playing && ready && !affordable && <p role="status">{balance < MIN_WAGER_CENTS ? (house ? "No tenés fichas suficientes. Cargá saldo para seguir." : "Reiniciá la demo para recuperar el saldo.") : "Elegí una apuesta más baja para seguir."}</p>}
            {house && !ready && !busy && <button type="button" onClick={() => void requestHouse(loadHouseMines)}>Volver a consultar saldo</button>}
            {!house && <button type="button" disabled={playing} onClick={reset}>↻ Reiniciar demo</button>}
          </div>
        </section>
      </div>
    </div>
  );
}
