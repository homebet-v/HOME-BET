"use client";

import { useEffect, useRef, useState } from "react";
import { ROAD_BETS, ROAD_RISKS, ROAD_STEPS, roadMultiplierBps, roadPayoutCents, type RoadRisk, type RoadSession } from "@homebet/proveedores/road-engine";
import { advanceHouseRoad, loadHouseRoad, startHouseRoad, type HouseResult } from "@/lib/house-play-actions";
import { DemoChipPicker } from "./demo-chip-picker";
import { JokersGameHeader } from "./jokers-game-header";
import styles from "./road-player.module.css";

const number = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2 });
const multiplier = new Intl.NumberFormat("es-PY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const riskLabels: Record<RoadRisk, string> = { easy: "Fácil", medium: "Medio", hard: "Difícil" };
const chipAmounts = ROAD_BETS.map(cents => cents / 100);

export function RoadPlayer({ onExit }: { onExit: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const road = useRef<HTMLDivElement>(null);
  const busyLock = useRef(false);
  const [session, setSession] = useState<RoadSession | null>(null);
  const [stake, setStake] = useState(ROAD_BETS[0]);
  const [risk, setRisk] = useState<RoadRisk>("easy");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [disconnected, setDisconnected] = useState(false);
  const [rules, setRules] = useState(false);
  const round = session?.round;
  const playing = round?.phase === "playing";
  const lost = round?.phase === "lost";
  const step = round?.step ?? 0;
  const currentRisk = round?.risk ?? risk;
  const currentStake = round?.wagerCents ?? stake;
  const quote = step > 0 ? roadPayoutCents(currentStake, currentRisk, step) : 0;
  const canCollect = playing && step > 0;
  const displayRisk = playing || round?.phase === "lost" || round?.phase === "cashed" ? currentRisk : risk;

  useEffect(() => {
    let active = true;
    busyLock.current = true;
    void loadHouseRoad().then(result => {
      if (!active) return;
      if (result.ok) {
        setSession(result.state);
        if (result.state.round) {
          setRisk(result.state.round.risk);
          setStake(result.state.round.wagerCents);
        }
      } else {
        setError(result.message);
        setDisconnected(true);
      }
    }).catch(() => {
      if (active) { setError("No se pudo cargar el juego."); setDisconnected(true); }
    }).finally(() => {
      if (active) { setBusy(false); busyLock.current = false; }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const element = road.current;
    const cell = element?.querySelector<HTMLElement>(`[data-lane="${lost ? step + 1 : step}"]`);
    if (element && cell) {
      element.scrollTo({
        left: cell.offsetLeft - (element.clientWidth - cell.offsetWidth) / 2,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
    }
  }, [step, lost, session === null]);

  async function perform(operation: () => Promise<HouseResult<RoadSession>>) {
    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await operation();
      if (!result.ok) throw new Error(result.message);
      setSession(result.state);
      setDisconnected(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo completar la jugada.");
      try {
        const recovered = await loadHouseRoad();
        if (!recovered.ok) throw new Error(recovered.message);
        setSession(recovered.state);
        setDisconnected(false);
      } catch {
        setDisconnected(true);
      }
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  }

  function start() {
    void perform(() => startHouseRoad(crypto.randomUUID(), stake, risk));
  }

  if (!session) return <div className={styles.loading}>
    <img src="/images/games/cruce-dorado.webp?v=2" alt="Chicken Road 1" />
    <p role="status">{busy ? "Cargando juego…" : error}</p>
    {busy ? <progress aria-label="Cargando Chicken Road 1" /> :
      <button type="button" onClick={() => void perform(loadHouseRoad)}>Reintentar</button>}
    <button type="button" onClick={onExit}>Volver</button>
  </div>;

  return <div ref={root} className={styles.game}>
    <JokersGameHeader player={root} balance={number.format(session.balance / 100)} demo={false} onBack={onExit}>
      <button type="button" aria-label="Información del juego" onClick={() => setRules(value => !value)}>i</button>
    </JokersGameHeader>
    <div className={styles.title}>
      <h1>Chicken Road 1</h1>
      <span>{step}/{ROAD_STEPS} cruces</span>
    </div>
    {rules && <section className={styles.rules}>
      <p>Elegí la apuesta y la dificultad. Cada avance puede completar un cruce o perder la apuesta. Después del primer cruce podés cobrar el importe indicado. Al llegar al final se cobra automáticamente.</p>
      <p>Probabilidad de cruzar cada etapa: {ROAD_RISKS[displayRisk]}%. Retorno teórico de referencia: 97% antes del redondeo.</p>
    </section>}
    <div className={styles.landscape}>
      <div ref={road} className={styles.road} aria-label="Camino de 12 carriles">
        <div className={styles.track}>
          {Array.from({ length: ROAD_STEPS + 1 }, (_, lane) => <div key={lane}
            data-lane={lane} data-cleared={lane > 0 && lane <= step} data-current={lane === step}
            className={lane === 0 ? styles.startLane : styles.lane}>
            <span className={styles.laneReward}>{lane === 0 ? "SALIDA" : `×${multiplier.format(roadMultiplierBps(displayRisk, lane) / 10000)}`}</span>
            {lane > 0 && lane <= step && <span className={styles.check} aria-hidden="true">✓</span>}
            {lost && lane === step + 1 && <span className={styles.collision} aria-label="Cruce perdido">🚚</span>}
          </div>)}
          <div className={styles.chick} data-lost={lost} style={{ left: `calc(var(--lane-width) * ${lost ? step + 1 : step} + var(--lane-width) / 2)` }} aria-hidden="true">🐥</div>
        </div>
      </div>
    </div>
    <div className={styles.summary} aria-live="polite">
      {round?.phase === "lost" ? <><span>Fin de la ronda</span><strong className={styles.loss}>Apuesta perdida</strong></>
        : round?.phase === "cashed" ? <><span>Cobrado</span><strong>{number.format(round.payoutCents / 100)} fichas</strong></>
        : <><span>{playing ? "Cobro disponible" : "Próximo cruce"}</span><strong>{playing ? number.format(quote / 100) + " fichas" : `×${multiplier.format(roadMultiplierBps(risk, 1) / 10000)}`}</strong></>}
    </div>
    <div className={styles.controls}>
      <div className={styles.risks} role="group" aria-label="Dificultad">
        {(Object.keys(ROAD_RISKS) as RoadRisk[]).map(value => <button key={value} type="button" disabled={Boolean(playing) || busy || disconnected}
          aria-pressed={(playing ? currentRisk : risk) === value} onClick={() => setRisk(value)}>{riskLabels[value]}</button>)}
      </div>
      <DemoChipPicker options={chipAmounts} value={(playing ? currentStake : stake) / 100} balance={session.balance / 100}
        disabled={Boolean(playing) || busy || disconnected} onChange={value => setStake(value * 100)} unit="fichas" />
      {error && <p className={styles.error} role="status">{error}</p>}
      {disconnected ? <button type="button" className={styles.advance} disabled={busy} onClick={() => void perform(loadHouseRoad)}>Reconectar</button>
        : playing && round ? <div className={styles.buttons}>
          <button type="button" className={styles.collect} disabled={!canCollect || busy} onClick={() => void perform(() => advanceHouseRoad(round.id, step, true))}>Cobrar</button>
          <button type="button" className={styles.advance} disabled={busy} onClick={() => void perform(() => advanceHouseRoad(round.id, step, false))}>{busy ? "Cruzando…" : "Avanzar"}</button>
        </div> : <button type="button" className={styles.advance} disabled={busy || stake > session.balance} onClick={start}>
          {busy ? "Preparando…" : "Iniciar cruce"}
        </button>}
    </div>
  </div>;
}
