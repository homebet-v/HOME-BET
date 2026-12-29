"use client";

import { useEffect, useRef, useState } from "react";
import { ROAD_BETS, ROAD_RISKS, ROAD_RTP_BPS, ROAD_STEPS, roadMultiplierBps, roadPayoutCents, roadRoundSafePercent, roadRtpBps, type RoadRisk, type RoadSession } from "@homebet/proveedores/road-engine";
import { advanceHouseRoad, loadHouseRoad, startHouseRoad, type HouseResult } from "@/lib/house-play-actions";
import { JokersGameHeader } from "./jokers-game-header";
import { SkinSoundGlyph } from "./slot-skin-parts";
import styles from "./road-player.module.css";

const number = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2 });
const multiplier = new Intl.NumberFormat("es-PY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const riskLabels: Record<RoadRisk, string> = { easy: "Fácil", medium: "Medio", hard: "Difícil" };

export function RoadPlayer({ slug, name, onExit }: { slug: string; name: string; onExit: () => void }) {
  const sequel = slug === "chicken-road-2";
  const logo = sequel ? <strong className={styles.neonTitle}>{name}</strong>
    : <img src="/images/games/chicken-road-1-logo.webp" alt={name} />;
  const root = useRef<HTMLDivElement>(null);
  const road = useRef<HTMLDivElement>(null);
  const chicken = useRef<HTMLImageElement>(null);
  const previousLane = useRef<{ roundId: string | undefined; lane: number } | null>(null);
  const busyLock = useRef(false);
  const audio = useRef<AudioContext | null>(null);
  const [session, setSession] = useState<RoadSession | null>(null);
  const [stake, setStake] = useState(ROAD_BETS[0]);
  const [risk, setRisk] = useState<RoadRisk>("easy");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [disconnected, setDisconnected] = useState(false);
  const [rules, setRules] = useState(false);
  const [sound, setSound] = useState(false);
  const [resetting, setResetting] = useState(false);
  const round = session?.round;
  const playing = round?.phase === "playing";
  const lost = round?.phase === "lost";
  const settled = Boolean(round && round.phase !== "playing");
  const step = round?.step ?? 0;
  const chickenLane = lost ? step + 1 : step;
  const currentRisk = round?.risk ?? risk;
  const currentStake = round?.wagerCents ?? stake;
  const roundRtp = round ? round.rtpBps ?? ROAD_RTP_BPS : roadRtpBps(risk);
  const safePercent = round ? roadRoundSafePercent(round) : ROAD_RISKS[risk];
  const quote = step > 0 ? roadPayoutCents(currentStake, currentRisk, step, roundRtp, safePercent) : 0;
  const canCollect = playing && step > 0;
  const stakeIndex = ROAD_BETS.indexOf(stake);
  const stakeDisabled = Boolean(playing) || busy || disconnected || settled || resetting;
  const displayRisk = playing || round?.phase === "lost" || round?.phase === "cashed" ? currentRisk : risk;

  const [roastedRoundId, setRoastedRoundId] = useState<string | null>(null);
  const roasted = lost && roastedRoundId === round?.id;

  useEffect(() => () => { void audio.current?.close().catch(() => undefined); }, []);

  // The flame grows for a beat before it covers the chicken; only swap the sprite once it's hidden.
  useEffect(() => {
    if (!lost || !round) return;
    const roundId = round.id;
    const timer = window.setTimeout(() => setRoastedRoundId(roundId), 380);
    return () => window.clearTimeout(timer);
  }, [lost, round]);

  useEffect(() => {
    if (!settled) return;
    const timer = window.setTimeout(() => setResetting(true), lost ? 2200 : 1500);
    return () => window.clearTimeout(timer);
  }, [settled, lost, round?.id]);

  useEffect(() => {
    if (!resetting) return;
    const reset = window.setTimeout(() => {
      setSession(current => current && current.round?.phase !== "playing" ? { ...current, round: null } : current);
      road.current?.scrollTo({ left: 0, behavior: "instant" });
    }, 200);
    const reveal = window.setTimeout(() => setResetting(false), 900);
    return () => { window.clearTimeout(reset); window.clearTimeout(reveal); };
  }, [resetting]);

  function toggleSound() {
    if (sound) { setSound(false); return; }
    if (typeof AudioContext === "undefined") return;
    audio.current ??= new AudioContext();
    void audio.current.resume().then(() => setSound(true), () => setSound(false));
  }

  function playRoundSound(phase: "playing" | "lost" | "cashed") {
    const context = audio.current;
    if (!sound || context?.state !== "running") return;
    const tone = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;
    tone.frequency.setValueAtTime(phase === "lost" ? 180 : 520, now);
    tone.frequency.exponentialRampToValueAtTime(phase === "lost" ? 75 : phase === "cashed" ? 940 : 740, now + .16);
    gain.gain.setValueAtTime(.045, now);
    gain.gain.exponentialRampToValueAtTime(.001, now + .2);
    tone.connect(gain).connect(context.destination);
    tone.start();
    tone.stop(now + .21);
  }

  useEffect(() => {
    let active = true;
    busyLock.current = true;
    void loadHouseRoad(slug).then(result => {
      if (!active) return;
      if (result.ok) {
        setSession(result.state);
        if (result.state.round) {
          setRisk(result.state.round.risk);
          if (ROAD_BETS.includes(result.state.round.wagerCents)) setStake(result.state.round.wagerCents);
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
  }, [slug]);

  useEffect(() => {
    const element = road.current;
    const cell = element?.querySelector<HTMLElement>(`[data-lane="${chickenLane}"]`);
    const previous = previousLane.current;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    previousLane.current = { roundId: round?.id, lane: chickenLane };
    let jump: Animation | undefined;
    if (previous && (previous.roundId === round?.id || previous.lane === 0) && chickenLane === previous.lane + 1 && !reducedMotion) {
      jump = chicken.current?.animate([
        { transform: "translateX(-50%)" },
        { transform: "translateX(-50%) scale(1.12, .84)", offset: .14, easing: "ease-out" },
        { transform: "translateX(-50%) translateY(-12px) rotate(5deg) scale(.92, 1.11)", offset: .25, easing: "ease-out" },
        { transform: "translateX(-50%) translateY(-33px) rotate(3deg)", offset: .49, easing: "ease-in" },
        { transform: "translateX(-50%) translateY(-11px) rotate(-3deg) scale(.95, 1.06)", offset: .72, easing: "ease-in" },
        { transform: "translateX(-50%) scale(1.16, .79)", offset: .83, easing: "ease-out" },
        { transform: "translateX(-50%) scale(.98, 1.03)", offset: .94 },
        { transform: "translateX(-50%)" },
      ], { duration: 470, easing: "linear" });
    }
    if (element && cell) {
      element.scrollTo({
        left: cell.offsetLeft - (element.clientWidth - cell.offsetWidth) / 2,
        behavior: reducedMotion || chickenLane === 0 ? "instant" : "smooth",
      });
    }
    return () => jump?.cancel();
  }, [chickenLane, round?.id, session === null]);

  async function perform(operation: () => Promise<HouseResult<RoadSession>>) {
    if (busyLock.current || resetting || settled) return;
    busyLock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await operation();
      if (!result.ok) throw new Error(result.message);
      const nextRound = result.state.round;
      if (nextRound && (round?.id !== nextRound.id || round.step !== nextRound.step || round.phase !== nextRound.phase)) {
        playRoundSound(nextRound.phase);
      }
      setSession(result.state);
      setDisconnected(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo completar la jugada.");
      try {
        const recovered = await loadHouseRoad(slug);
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
    void perform(() => startHouseRoad(crypto.randomUUID(), stake, risk, slug));
  }

  if (!session) return <div className={styles.loading}>
    {logo}
    <p role="status">{busy ? "Cargando juego…" : error}</p>
    {busy ? <progress aria-label={`Cargando ${name}`} /> :
      <button type="button" onClick={() => void perform(() => loadHouseRoad(slug))}>Reintentar</button>}
    <button type="button" onClick={onExit}>Volver</button>
  </div>;

  return <div ref={root} className={styles.game} data-sequel={sequel} data-resetting={resetting}>
    {resetting && <div className={styles.returnScreen} role="status">
      {logo}
      <strong>Volviendo a la salida…</strong>
      <div className={styles.returnProgress} aria-hidden="true"><span /></div>
    </div>}
    <JokersGameHeader player={root} balance={number.format(session.balance / 100)} demo={false} onBack={onExit}>
      <button type="button" aria-label={sound ? "Silenciar sonido" : "Activar sonido"} aria-pressed={sound} onClick={toggleSound}><SkinSoundGlyph sound={sound} /></button>
      <button type="button" aria-label="Información del juego" aria-expanded={rules} onClick={() => setRules(value => !value)}>i</button>
    </JokersGameHeader>
    {rules && <section className={styles.rules}>
      <p>Elegí la apuesta y la dificultad. Cada avance puede completar un cruce o perder la apuesta. Después del primer cruce podés cobrar el importe indicado. Al llegar al final se cobra automáticamente.</p>
      <p>Probabilidad de cruzar cada etapa: {safePercent}%. Retorno teórico de referencia: {roundRtp / 100}% antes del redondeo.</p>
    </section>}
    <div className={styles.landscape}>
      <div className={styles.title}>
        {logo}
        <span>{step}/{ROAD_STEPS} cruces</span>
      </div>
      <div ref={road} className={styles.road} aria-label="Camino de 12 carriles"
        onScroll={event => event.currentTarget.parentElement?.style.setProperty("--road-scroll-offset", `${-event.currentTarget.scrollLeft}px`)}>
        <div className={styles.track}>
          {Array.from({ length: ROAD_STEPS + 1 }, (_, lane) => <div key={lane}
            data-lane={lane} data-cleared={lane > 0 && lane <= step} data-current={lane === step}
            data-burned={lost && lane === step + 1}
            className={lane === 0 ? styles.startLane : styles.lane}>
            <span className={styles.laneReward}><span className={styles.rewardLabel}>{lane === 0 ? "SALIDA" : `×${multiplier.format(roadMultiplierBps(displayRisk, lane, roundRtp, safePercent) / 10000)}`}</span></span>
            {lane > 0 && <span className={styles.grate} aria-hidden="true" />}
            {lost && lane === step + 1 && <span className={styles.flame} aria-hidden="true" />}
          </div>)}
          <img ref={chicken} src={roasted ? "/images/games/chicken-road-1-roasted.webp" : "/images/games/chicken-road-1-chicken.webp"} alt="" draggable={false} className={styles.chick}
            data-lost={lost} data-roasted={roasted} style={{ left: `calc(var(--lane-width) * ${chickenLane} + var(--lane-width) / 2)` }} />
        </div>
      </div>
    </div>
    <div className={styles.controls}>
      <div className={styles.risks} role="group" aria-label="Dificultad">
        {(Object.keys(ROAD_RISKS) as RoadRisk[]).map(value => <button key={value} type="button" disabled={stakeDisabled}
          aria-pressed={(playing ? currentRisk : risk) === value} onClick={() => setRisk(value)}>{riskLabels[value]}</button>)}
      </div>
      <div className={styles.stakeControl}>
        <button type="button" aria-label="Reducir apuesta" disabled={stakeDisabled || stakeIndex <= 0}
          onClick={() => setStake(ROAD_BETS[stakeIndex - 1])}>−</button>
        <label className={styles.stakeValue}>
          <span>Apuesta</span>
          <select aria-label="Apuesta en fichas" value={playing ? currentStake : stake} disabled={stakeDisabled}
            onChange={event => setStake(Number(event.target.value))}>
            {playing && !ROAD_BETS.includes(currentStake) && <option value={currentStake}>{number.format(currentStake / 100)}</option>}
            {ROAD_BETS.map(amount => <option key={amount} value={amount} disabled={amount > session.balance && amount !== (playing ? currentStake : stake)}>{number.format(amount / 100)}</option>)}
          </select>
        </label>
        <button type="button" aria-label="Aumentar apuesta" disabled={stakeDisabled || stakeIndex >= ROAD_BETS.length - 1 || ROAD_BETS[stakeIndex + 1] > session.balance}
          onClick={() => setStake(ROAD_BETS[stakeIndex + 1])}>+</button>
      </div>
      <div className={styles.summary} aria-live="polite">
        {round?.phase === "lost" ? <><span>Fin de la ronda</span><strong className={styles.loss}>Apuesta perdida</strong></>
          : round?.phase === "cashed" ? <><span>Cobrado</span><strong>{number.format(round.payoutCents / 100)} fichas</strong></>
          : <><span>Ganancia disponible</span><strong>{number.format(playing ? quote / 100 : 0)} fichas</strong></>}
      </div>
      {error && <p className={styles.error} role="status">{error}</p>}
      {disconnected ? <button type="button" className={styles.advance} disabled={busy || settled || resetting} onClick={() => void perform(() => loadHouseRoad(slug))}>Reconectar</button>
        : <div className={styles.buttons}>
          <button type="button" className={styles.collect} disabled={!canCollect || busy} onClick={() => { if (round) void perform(() => advanceHouseRoad(round.id, step, true, slug)); }}>
            Cobrar <small>{number.format(playing ? quote / 100 : 0)}</small>
          </button>
          <button type="button" className={styles.advance} aria-busy={busy} disabled={busy || settled || resetting || (!playing && stake > session.balance)}
            onClick={() => { if (playing && round) void perform(() => advanceHouseRoad(round.id, step, false, slug)); else start(); }}>
            {busy ? "Cruzando…" : "Avanzar"} <span aria-hidden="true">➜</span>
          </button>
        </div>}
    </div>
  </div>;
}
