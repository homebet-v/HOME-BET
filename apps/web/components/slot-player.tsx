"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { FORGE_AXES, ICE_COLUMNS, FREE_SPINS_AWARD, MULTIPLIERS, effectiveRtp, newSession, settleBonus, type SlotSession, type SlotCascade, type SlotRound } from "@homebet/proveedores/engine";
import { OLYMPUS_WHEEL_MULTIPLIERS } from "@homebet/proveedores/engine-5x3";
import { secureRandomInt as wideRandomInt } from "@homebet/proveedores/engine-five-reels";
import { createCashJackpotDemoBoard, isCashJackpotTrigger, type CashJackpotTier } from "@homebet/proveedores/jokers-cash-jackpot";
import { HOUSE_BETS } from "@homebet/proveedores/house-bets";
import { HOUSE_RTP_BPS, viewToSession, type HouseCashJackpotView, type HouseSlotView } from "@/lib/house-play";
import { jokersCashJackpotSlugs, jokersDiceSlugs, slotThemes, defaultSlotTheme, slotProviderName, type SlotGame } from "@homebet/proveedores/catalog";
import { chilliOpeningGrid, reelCells, slotEngineProfile } from "@/lib/slot-engine-profile";
import { SlotEditionRules } from "./slot-edition-rules";
import { preloadGameImage } from "@/lib/preload-game-image";
import { slotStartupImages, slotSymbolStyle, slotVisualProfile } from "@/lib/slot-visual-profile";
import { JokersSpinFace, SkinRoundMetrics, SkinSoundGlyph, SkinSpinGlyph } from "./slot-skin-parts";
import { ChilliHeatTitle } from "./chilli-heat-title";
import { SlotGameTitle } from "./slot-game-title";
import { useSlotViewport } from "@/lib/use-slot-viewport";
import { emptyGameSounds, type GameSoundSet } from "@/lib/game-sound-files";
import { useSlotAudio } from "@/lib/use-slot-audio";
import { AnimatedPrizeAmount, SlotBonus, SlotPrizeCard, WinningLines, lineNames, type BonusReveal } from "@/components/slot-feedback";
import { useGameSlotLayout } from "@/lib/slot-layout-settings";
import { JokersReelFrame } from "@/components/jokers-reel-frame";
import { JokersGameHeader } from "@/components/jokers-game-header";
import { CashJackpotBoard, CashJackpotMeter } from "@/components/jokers-cash-jackpot";
import { blockDropDelayMs, blockDropLastRow, blockDropRevealMs, chilliReelLanding, chilliStepMs, downwardReelStrip, fastReelStepMs, mobileCruiseStepMs, mobileLiveLanding, reelLandingMs, reelOffsetPercent, reelTravel, staggeredReelStopMs, usesFastReelSpin } from "@/lib/slot-reel-motion";
import { useSlotSettings } from "@/lib/slot-settings-demo";
import { SlotChipPicker } from "./slot-chip-picker";
import { slotChipLabel } from "@/lib/slot-chip-label";
import "./slot-control-dock.css";
import "./slot-control-layouts.css";
import "./slot-lumen-skin.css";
import "./slot-rules-panel.css";
import "./slot-speed-cycle.css";
import "./slot-edition-ii.css";
import "./slot-edition-iii.css";
import "./slot-pixel-skin.css";
import "./slot-pop-skin.css";

const chipFormatter = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2 });
const chips = (cents: number) => chipFormatter.format(cents / 100);
const autoSpinCounts = [10, 20, 50, 100] as const;
const jokersAutoSpinCounts = [...autoSpinCounts, 250] as const;
type AutoLimits = { start: number; loss: number; profit: number };
const jokersFeatureSymbols: Partial<Record<SlotRound["kind"], number>> = { bonus: 6, "free-spins": 7 };
type SymbolStrip = { className: string; src: string };
const chilliSymbolStrips: Partial<Record<number, SymbolStrip>> = {
  4: { className: "chilli-chihuahua", src: "/images/slots/chilli-heat/chihuahua.webp" },
  5: { className: "chilli-mariachi", src: "/images/slots/chilli-heat/mariachi.webp" },
};

function ChilliSymbol({ strip, fallback }: { strip: SymbolStrip; fallback: CSSProperties }) {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    // La grilla sigue disponible con el símbolo original si falla la animación.
    void preloadGameImage(strip.src).then(
      () => { if (active) setLoaded(true); },
      () => { if (active) setLoaded(false); },
    );
    return () => { active = false; };
  }, [strip.src]);

  if (!loaded) return <span className="block h-full w-full" style={fallback} />;
  return <span className={strip.className} style={{ backgroundImage: `url("${strip.src}")` }} />;
}

function SymbolTile({ game, symbol, className = "" }: { game: SlotGame; symbol: number; className?: string }) {
  const strip = game.slug === "chilli-heat" ? chilliSymbolStrips[symbol] : undefined;
  return <span role="img" aria-label={game.symbols[symbol]} className={`slot-symbol ${className}`}
    style={strip ? undefined : slotSymbolStyle(game, symbol)}>
    {strip && <ChilliSymbol key={symbol} strip={strip} fallback={slotSymbolStyle(game, symbol)} />}
  </span>;
}

const forgeGuideAxes = ["Horizontal", "Vertical", "Diagonal ↘", "Diagonal ↗"] as const;

function ForgeGuide({ game, disabled }: { game: SlotGame; disabled: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [example, setExample] = useState(0);
  const cells: readonly number[] = FORGE_AXES[example];
  const symbol = [5, 1, 3, 4][example];
  const grid = [0, 1, 2, 3, 6, 4, 0, 2, 1];
  grid[cells[0]] = grid[cells[2]] = symbol;

  return <>
    <button type="button" className="forge-preview-action" aria-haspopup="dialog" disabled={disabled}
      onClick={() => { setExample(0); dialog.current?.showModal(); }}>Cómo funciona</button>
    <dialog ref={dialog} aria-label="Guía del núcleo de fusión" className="forge-preview-dialog">
      <h2>Núcleo de fusión</h2>
      <p className="forge-guide-intro">Cuando dos símbolos iguales quedan en extremos opuestos, la estrella del centro los une y paga su multiplicador.</p>
      <div className="forge-guide-axes" role="group" aria-label="Elegí un eje para ver el ejemplo">
        {forgeGuideAxes.map((label, index) => <button type="button" key={label}
          aria-pressed={example === index} aria-label={["Horizontal", "Vertical", "Diagonal descendente", "Diagonal ascendente"][index]}
          onClick={() => setExample(index)}>{label}</button>)}
      </div>
      <div key={example} className="forge-preview-grid" data-axis={example} aria-hidden="true">
        {grid.map((value, cell) => <div key={cell} className={cells.includes(cell) ? "forge-lit" : ""}>
          <SymbolTile game={game} symbol={value} />
        </div>)}
      </div>
      <p aria-live="polite"><strong>{game.symbols[symbol]} · {MULTIPLIERS[symbol]}× la apuesta</strong><br />
        Con 10 fichas, esta fusión pagaría {10 * MULTIPLIERS[symbol]} fichas.</p>
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <button type="button" className="forge-preview-action" onClick={() => dialog.current?.close()}>Volver al juego</button>
      </div>
    </dialog>
  </>;
}

type SlotSpeed = 1 | 2 | 3;

function wheelDuration(speed: SlotSpeed) {
  return speed === 3 ? 420 : speed === 2 ? 680 : 960;
}

function OlympusWheel({ multiplier, speed }: { multiplier: number; speed: SlotSpeed }) {
  const segment = OLYMPUS_WHEEL_MULTIPLIERS.findIndex(value => value === multiplier);
  return <div className="olympus-wheel" style={{
    "--wheel-angle": `${720 - segment * 90}deg`,
    "--wheel-duration": `${wheelDuration(speed)}ms`,
  } as CSSProperties}>
    <strong>Rueda del Olimpo</strong>
    <div className="olympus-wheel-face" aria-hidden="true">
      {OLYMPUS_WHEEL_MULTIPLIERS.map(value => <span key={value}>×{value}</span>)}
    </div>
    <output className="olympus-wheel-result" aria-label="Multiplicador de la rueda">×{multiplier}</output>
  </div>;
}

type ReelMotion = { startedAt: number; id: number; from: readonly number[]; to: readonly number[] | null; live?: boolean; speed: SlotSpeed; reduced: boolean; compact?: boolean };

function reelDuration(motion: ReelMotion, column: number, columns: number) {
  return reelLandingMs(motion.speed, performance.now() - motion.startedAt, column, columns, Boolean(motion.compact));
}

function SlotReel({ game, column, columns, rows, cells, grid, motion, winningCells, onStop, cascadeFall }: {
  cascadeFall?: readonly number[]; cells?: readonly number[]; game: SlotGame; column: number; columns: number; rows: number; grid: readonly number[]; motion: ReelMotion | null; winningCells: Set<number>; onStop: (cue: "stop", column: number, roundId: number) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const phase = useRef({ id: 0, rows: 0 });
  const fastSpin = usesFastReelSpin(game.slug, game.themeSlug);
  const chilli = game.slug === "chilli-heat";
  // The 3-4-3 engine's reels roll downwards, like Chilli Heat's.
  const spinDown = fastSpin || chilli || game.engine === "3-4-3";
  // Cell of each row in this reel: row by row on most boards, listed per reel on 3-4-3.
  const at = (row: number) => cells?.[row] ?? row * columns + column;
  const from = Array.from({ length: rows }, (_, row) => (motion?.from ?? grid)[at(row)]);
  const filler = (index: number) => (index + column * 3 + (motion?.id ?? 0)) % game.symbols.length;
  const cycleRows = game.symbols.length;
  const cycle = [...from, ...Array.from({ length: cycleRows - rows }, (_, index) => filler(index))];
  const targetGrid = motion?.to;
  const travel = chilli && motion ? chilliReelLanding(motion.speed, column).travel
    : reelTravel({ live: Boolean(motion?.live), compact: Boolean(motion?.compact), rows, column, cycleRows });
  const symbols = motion && !motion.reduced
    ? spinDown
      ? downwardReelStrip(rows, targetGrid ? Array.from({ length: rows }, (_, row) => targetGrid[at(row)]) : null,
        cycle, travel)
      : motion.live
      ? [...Array.from({ length: travel }, (_, index) => cycle[index % cycleRows]),
        ...Array.from({ length: rows }, (_, row) => motion.to?.[at(row)] ?? cycle[(travel + row) % cycleRows])]
      : [...from, ...Array.from({ length: travel - rows }, (_, index) => filler(index)),
        ...Array.from({ length: rows }, (_, row) => motion.to?.[at(row)] ?? from[row])]
    : Array.from({ length: rows }, (_, row) => grid[at(row)]);
  const offset = motion && !motion.reduced
    ? reelOffsetPercent(!spinDown && motion.to && !motion.compact ? travel : 0, travel, symbols.length, spinDown)
    : 0;

  useLayoutEffect(() => {
    const element = track.current;
    if (!motion || motion.reduced || !element) {
      if (element) element.style.transform = "";
      return;
    }
    // Each step is the same height. The strip also keeps its length when the result arrives.
    const translate = (steps: number) => `translate3d(0, ${reelOffsetPercent(steps, travel, symbols.length, spinDown)}%, 0)`;
    if (fastSpin) {
      element.dataset.fastSpin = "cruise";
      const animation = element.animate(
        [{ transform: translate(0) }, { transform: translate(cycleRows) }],
        { duration: cycleRows * fastReelStepMs[motion.speed], easing: "linear", iterations: Infinity },
      );
      animation.currentTime = performance.now() - motion.startedAt;

      const stop = motion.to ? window.setTimeout(() => {
        element.style.transform = translate(travel);
        animation.cancel();
        delete element.dataset.fastSpin;
        onStop("stop", column, motion.id);
      }, staggeredReelStopMs(motion.speed, column, game.slug)) : undefined;
      return () => {
        delete element.dataset.fastSpin;
        window.clearTimeout(stop);
        animation.cancel();
        element.style.transform = "";
      };
    }
    if (!motion.to) {
      const cycleMs = chilli ? cycleRows * chilliStepMs[motion.speed]
        : motion.compact ? cycleRows * mobileCruiseStepMs[motion.speed] : 480;
      const animation = element.animate(
        [{ transform: translate(0) }, { transform: translate(cycleRows) }],
        { duration: cycleMs, iterations: Infinity },
      );
      if (chilli || motion.compact) animation.currentTime = performance.now() - motion.startedAt;
      return () => {
        const elapsed = Number(animation.currentTime) || 0;
        phase.current = { id: motion.id, rows: (elapsed % cycleMs) / cycleMs * cycleRows };
        animation.cancel();
        if (chilli || motion.compact) element.style.transform = translate(phase.current.rows);
      };
    }

    const start = motion.live && phase.current.id === motion.id ? phase.current.rows : 0;
    if (chilli) {
      const { duration, cruiseMs, reboundMs } = chilliReelLanding(motion.speed, column);
      const landing = element.animate([
        { transform: translate(start), offset: 0 },
        { transform: translate(travel - 3), offset: cruiseMs / duration, easing: "cubic-bezier(.3,.5,.6,1)" },
        { transform: translate(travel + 0.08), offset: 1 - reboundMs / duration, easing: "ease-out" },
        { transform: translate(travel), offset: 1 },
      ], { duration, fill: "forwards" });
      landing.onfinish = () => onStop("stop", column, motion.id);
      return () => {
        landing.onfinish = null;
        landing.cancel();
        element.style.transform = "";
      };
    }
    const target = reelDuration(motion, column, columns);
    const mobile = motion.compact && motion.live ? mobileLiveLanding(motion.speed, target, start, travel) : null;
    const keyframes = motion.compact || motion.live
      ? [{ transform: translate(start) }, { transform: translate(travel) }]
      : [
          { transform: translate(0), offset: 0 },
          { transform: translate(travel + 0.06), offset: 0.92 },
          { transform: translate(travel), offset: 1 },
        ];
    const animation = element.animate(keyframes, {
      duration: mobile?.duration ?? target,
      easing: mobile?.easing ?? (motion.compact || motion.live ? "cubic-bezier(0.22, 0.42, 0.44, 1)" : "cubic-bezier(0.16, 0.65, 0.28, 1)"),
      fill: "forwards",
    });
    animation.onfinish = () => onStop("stop", column, motion.id);
    return () => {
      animation.onfinish = null;
      animation.cancel();
      if (chilli || motion.compact) element.style.transform = "";
    };
  }, [motion, column, columns, rows, cycleRows, travel, onStop, symbols.length, fastSpin, spinDown, chilli, game.slug]);

  return <div className="slot-reel" aria-label={`Rodillo ${column + 1}`}>
    <div ref={track} className={`slot-reel-track ${motion && !motion.reduced ? "slot-reel-moving" : ""}`} style={offset ? { transform: `translateY(${offset}%)` } : undefined} aria-hidden={!!motion}>
      {symbols.map((symbol, index) => {
        const cell = at(index);
        const winning = !motion && winningCells.has(cell);
        const fall = !motion && cascadeFall ? cascadeFall[cell] : 0;
        return <div key={index} className="slot-reel-step" data-offering-fall={fall || undefined}
          data-chilli-jump={(chilli && winning && symbol < 4) || undefined}
          style={fall ? { "--offering-fall": fall } as CSSProperties : undefined}>
          <div className={`slot-cell ${winning ? "slot-winning" : ""}`}>
            {chilli && !motion && symbol === 6 && (
              <span className="chilli-wild-fire" aria-hidden="true"><i /><i /><i /></span>
            )}
            <SymbolTile game={game} symbol={symbol} />
            {(!motion || motion.reduced) && symbol >= 6 && <span className="slot-reel-label">{symbol === 6 ? "WILD" : (game.themeSlug ?? game.slug) === "bufon-de-onix" ? "BONUS" : "GIROS"}</span>}
          </div>
        </div>;
      })}
    </div>
  </div>;
}

/** No rodillo: la celda anterior queda quieta mientras se espera el resultado. Al llegar el nuevo,
 * columna por columna el bloque de abajo cae primero y los de arriba se apilan encima de él. */
function BlockDropReel({ game, column, columns, rows, grid, motion, winningCells, onStop }: {
  game: SlotGame; column: number; columns: number; rows: number; grid: readonly number[]; motion: ReelMotion | null; winningCells: Set<number>; onStop: (cue: "stop", column: number, roundId: number) => void;
}) {
  const waiting = Boolean(motion && !motion.reduced && !motion.to);
  const dropping = Boolean(motion && !motion.reduced && motion.to);
  const speed = motion?.speed;
  const id = motion?.id;
  useEffect(() => {
    if (!dropping || !speed || id === undefined) return;
    const stopAt = blockDropDelayMs(speed, blockDropLastRow, column, rows) + blockDropRevealMs;
    const timer = window.setTimeout(() => onStop("stop", column, id), stopAt);
    return () => window.clearTimeout(timer);
  }, [dropping, speed, id, rows, column, onStop]);
  const shown = dropping && motion?.to
    ? Array.from({ length: rows }, (_, row) => motion.to![row * columns + column])
    : Array.from({ length: rows }, (_, row) => grid[row * columns + column]);
  return <div className="slot-reel" aria-label={`Rodillo ${column + 1}`}>
    <div className="slot-reel-track" aria-hidden={!!motion}>
      {shown.map((symbol, row) => {
        const index = row * columns + column;
        return <div key={row} className="slot-reel-step" data-block-wait={waiting || undefined} data-block-drop={dropping || undefined}
          style={dropping && speed ? { animationDelay: `${blockDropDelayMs(speed, row, column, rows)}ms`, "--block-fall": row + 1 } as CSSProperties : undefined}>
          <div className={`slot-cell ${!motion && winningCells.has(index) ? "slot-winning" : ""}`}>
            <SymbolTile game={game} symbol={symbol} />
            {(!motion || motion.reduced) && symbol >= 6 && <span className="slot-reel-label">{symbol === 6 ? "WILD" : "GIROS"}</span>}
          </div>
        </div>;
      })}
    </div>
  </div>;
}

type HouseSlotApi = {
  load: () => Promise<{ ok: true; state: HouseSlotView } | { ok: false; message: string }>;
  spin: (roundId: string, betCents: number, iceChoice?: number) => Promise<{ ok: true; state: HouseSlotView } | { ok: false; message: string }>;
  bonus: (roundId: string) => Promise<{ ok: true; state: HouseSlotView } | { ok: false; message: string }>;
  pickJackpot: (roundId: string, cell: number) => Promise<{ ok: true; state: { jackpot: HouseCashJackpotView; balanceCents: number } } | { ok: false; message: string }>;
};

export default function SlotPlayer({ game, onExit, house, initialHouseBalance = null, sounds = emptyGameSounds }: { game: SlotGame; onExit?: () => void; house?: HouseSlotApi; initialHouseBalance?: number | null; sounds?: GameSoundSet }) {
  const cash = house != null;
  const themeSlug = game.themeSlug ?? game.slug;
  const theme = slotThemes[themeSlug] ?? defaultSlotTheme;
  const [icePickerOpen, setIcePickerOpen] = useState(true);
  const olympusPreview = !cash && game.slug === "olympus-gold-ii";
  const [wheelRound, setWheelRound] = useState<SlotRound | null>(null);
  const [offering, setOffering] = useState<SlotCascade | null>(null);
  const [iceChoice, setIceChoice] = useState(0);
  const engine = useMemo(() => slotEngineProfile(game, iceChoice, olympusPreview), [game, iceChoice, olympusPreview]);
  const jokers = themeSlug === "bufon-de-onix";
  const cloverFest = game.slug === "clover-fest";
  const buffalo = game.slug === "buffalo-thunder-ii";
  const fastSpin = usesFastReelSpin(game.slug, game.themeSlug);
  const jokersControls = jokers || cloverFest;
  const chilliHeat = game.slug === "chilli-heat";
  const jokersSpin = jokersControls || chilliHeat;
  const islandHeader = jokersSpin || buffalo;
  const dice = game.slug === "jokers-2";
  const cashJackpot = jokersCashJackpotSlugs.has(game.slug);
  const jokersDice = jokersDiceSlugs.has(game.slug);
  const jackpotDemo = cashJackpot && !cash;
  const reelStepHeight = jokers ? 0.666 : 1;
  const centerOnly = game.slug === "golden-sevens";
  const clusters = game.slug === "bosque-micelio";
  const ice = game.slug === "aurora-glacial";
  const forge = game.slug === "taller-de-cometas";
  const pilot = forge || centerOnly || clusters || ice || game.slug === "jardin-relojes";
  const columnCount = game.engine === "5x3" || game.engine === "5x5" ? 5 : 3;
  const PAYLINES = engine.paylines;
  const [openingGrid, setOpeningGrid] = useState<number[] | null>(null);
  const initialGrid = chilliHeat && openingGrid ? openingGrid : engine.initialGrid;
  // A round saved before the game changed board shape cannot be drawn on this one.
  const fitsBoard = (grid: readonly number[] | undefined) => grid?.length === engine.initialGrid.length ? grid : undefined;
  const player = useRef<HTMLDivElement>(null);
  const visual = useMemo(() => slotVisualProfile(game, theme), [game, theme]);
  const titleArt = visual.title, buttonArt = visual.button, spinArt = visual.spin, chipArt = visual.chip;
  const sceneArt = visual.scene;
  const dockSymbol = slotSymbolStyle(game, theme.bonus.symbol);
  const isPolished = visual.premium;
  const prizeBadges = visual.prizeBadges;
  const preloadSources = useMemo(() => slotStartupImages(game, visual), [game, visual]);
  const controlLayout = useGameSlotLayout(game.slug);
  const settings = useSlotSettings();
  const rtp = effectiveRtp(settings, game.slug);
  const [session, setSession] = useState<SlotSession>(() => newSession(cash ? 0 : undefined));
  const [houseReady, setHouseReady] = useState(!cash);
  const [houseError, setHouseError] = useState("");
  const [houseRtp, setHouseRtp] = useState(HOUSE_RTP_BPS);
  const [balanceRetry, setBalanceRetry] = useState(0);
  const [dismissedPrizeRound, setDismissedPrizeRound] = useState<number | null>(null);
  const [prizeReadyRound, setPrizeReadyRound] = useState<number | null>(null);
  const sessionRef = useRef(session);
  const visualRound = useRef(0);
  const [bet, setBet] = useState<number>(engine.bets[visual.integratedTitle || engine.bets === HOUSE_BETS ? 0 : 2]);
  const [betOpen, setBetOpen] = useState(false);
  const availableBets: readonly number[] = engine.bets;
  const [speed, setSpeed] = useState<1 | 2 | 3>(1);
  const [stoppedReelColumns, setStoppedReelColumns] = useState<readonly number[]>([]);
  const [spinning, setSpinning] = useState(false);
  const [reelMotion, setReelMotion] = useState<ReelMotion | null>(null);
  const spinLock = useRef(false);
  const [loaded, setLoaded] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const assetsLoaded = loaded === preloadSources.length;
  const ready = !loadError && assetsLoaded && houseReady && !houseError;
  const loadPercent = Math.round(loaded * 100 / preloadSources.length);
  const headerBalance = houseReady ? session.balanceCents : initialHouseBalance;
  const [message, setMessage] = useState("");
  const [rulesOpen, setRulesOpen] = useState(false);
  const [autoOpen, setAutoOpen] = useState(false);
  const [autoCount, setAutoCount] = useState(20);
  const [lossLimit, setLossLimit] = useState("2000");
  const [profitLimit, setProfitLimit] = useState("3000");
  const [autoRemaining, setAutoRemaining] = useState(0);
  const auto = useRef<{ remaining: number; limits: AutoLimits | null }>({ remaining: 0, limits: null });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishSpin = useRef<(() => void) | null>(null);
  const stoppedReels = useRef(new Set<number>());
  const board = useRef<HTMLDivElement>(null);
  const spinButton = useRef<HTMLButtonElement>(null);
  const betTrigger = useRef<HTMLButtonElement>(null);
  const autoForm = useRef<HTMLFormElement>(null);
  const rulesSection = useRef<HTMLElement>(null);
  const bonusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [bonusReveal, setBonusReveal] = useState<BonusReveal | null>(null);
  const [jackpot, setJackpot] = useState<{ betCents: number; tiles: CashJackpotTier[] } | HouseCashJackpotView | null>(null);
  const [sound, setSound] = useState(false);
  const { play: playCue, arm: armSound, stopWin } = useSlotAudio(theme, sound, undefined, sounds);

  useSlotViewport(player, ready, controlLayout, autoOpen, rulesOpen, engine.columns / (engine.rows * reelStepHeight));

  useLayoutEffect(() => {
    if (!reelMotion?.to || !finishSpin.current) return;
    // Start the fallback once the reels are mounted so rendering time cannot cut the spin short.
    const lastColumn = columnCount - 1;
    const target = game.slug === "chilli-heat" ? chilliReelLanding(reelMotion.speed, lastColumn).duration
      : buffalo ? blockDropDelayMs(reelMotion.speed, blockDropLastRow, lastColumn, engine.rows) + blockDropRevealMs
      : fastSpin ? staggeredReelStopMs(reelMotion.speed, lastColumn, game.slug) : reelDuration(reelMotion, lastColumn, columnCount);
    const travel = reelTravel({ live: true, compact: true, rows: engine.rows, column: lastColumn, cycleRows: game.symbols.length });
    const duration = game.slug !== "chilli-heat" && !fastSpin && !buffalo && reelMotion.compact && reelMotion.live
      ? mobileLiveLanding(reelMotion.speed, target, 0, travel).duration : target;
    const delay = reelMotion.reduced ? 100 : duration + 50;
    const fallback = setTimeout(finishSpin.current, delay);
    timer.current = fallback;
    return () => clearTimeout(fallback);
  }, [columnCount, engine.rows, game.symbols.length, fastSpin, buffalo, game.slug, reelMotion]);

  useEffect(() => {
    let alive = true;
    let count = 0;
    for (const src of preloadSources) {
      void preloadGameImage(src).then(
        () => {
          if (!alive) return;
          count++;
          if (chilliHeat && count === preloadSources.length) setOpeningGrid(chilliOpeningGrid());
          setLoaded(count);
        },
        () => { if (alive) setLoadError(true); },
      );
    }
    return () => { alive = false; };
  }, [preloadSources, retry, chilliHeat]);
  useEffect(() => {
    if (!house) return;
    let alive = true;
    void house.load().then((result) => {
      if (!alive) return;
      if (!result.ok) {
        setHouseError(result.message);
        return;
      }
      const next = viewToSession(result.state);
      sessionRef.current = next;
      visualRound.current = next.rounds;
      setSession(next);
      setJackpot(result.state.jackpot ?? null);
      setHouseRtp(result.state.rtpBps ?? HOUSE_RTP_BPS);
      setHouseReady(true);
    }).catch((error: unknown) => {
      if (alive) setHouseError(error instanceof Error ? error.message : "No se pudo leer el saldo.");
    });
    return () => { alive = false; };
  }, [house, balanceRetry]);
  const quickAuto = autoRemaining > 0 && speed === 3;
  const linePreviewRound = !quickAuto && !spinning && session.lastRound?.wins.length ? session.lastRound.id : null;
  useEffect(() => {
    if (linePreviewRound === null) return;
    // Let the line animation finish and leave the combinations visible first.
    const task = setTimeout(() => {
      if (!spinLock.current && sessionRef.current.lastRound?.id === linePreviewRound) setPrizeReadyRound(linePreviewRound);
    }, Math.max(1200, 2000 / speed));
    return () => clearTimeout(task);
  }, [linePreviewRound, speed]);
  useEffect(() => {
    const round = session.lastRound;
    if (prizeReadyRound === null || round?.id !== prizeReadyRound) return;
    if (jackpot || round.kind === "bonus" || round.kind === "free-spins" || round.payoutCents <= 0 || round.wins.length === 0) return;
    // Play the win cue exactly when the prize counter starts, and cut it when the counter stops.
    playCue("win");
    const task = setTimeout(stopWin, (autoRemaining ? 350 : 1400) / speed);
    return () => clearTimeout(task);
  }, [prizeReadyRound, session.lastRound, jackpot, autoRemaining, speed, playCue, stopWin]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); if (bonusTimer.current) clearTimeout(bonusTimer.current); auto.current.remaining = 0; finishSpin.current = null; }, []);
  const stopAuto = useCallback((reason?: string) => {
    auto.current.remaining = 0;
    setAutoRemaining(0);
    if (reason) setMessage(reason);
  }, []);
  useEffect(() => {
    const stop = () => { if (document.hidden) stopAuto("Autojuego detenido al salir de la pestaña."); };
    document.addEventListener("visibilitychange", stop);
    return () => document.removeEventListener("visibilitychange", stop);
  }, [stopAuto]);
  useEffect(() => {
    if (autoOpen && isPolished) autoForm.current?.querySelector<HTMLElement>(".jokers-auto-counts input:checked, select")?.focus({ preventScroll: true });
    if (autoOpen && !isPolished) autoForm.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [autoOpen, isPolished]);
  useEffect(() => {
    if (rulesOpen && isPolished) rulesSection.current?.focus({ preventScroll: true });
    if (rulesOpen && !isPolished) rulesSection.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [rulesOpen, isPolished]);
  const onReelStop = useCallback((_cue: "stop", column: number, roundId: number) => {
    if (!spinLock.current || sessionRef.current.lastRound?.id !== roundId || !finishSpin.current) return;
    if (stoppedReels.current.has(column)) return;
    stoppedReels.current.add(column);
    if (fastSpin) setStoppedReelColumns([...stoppedReels.current]);
    playCue(game.slug === "chilli-heat" ? "impact" : "stop", column);
    if (stoppedReels.current.size === columnCount) finishSpin.current();
  }, [playCue, columnCount, fastSpin, game.slug]);
  const performSpin = useCallback(() => {
    if (spinLock.current || !ready || document.hidden || sessionRef.current.pendingBonus || bonusReveal || jackpot || betOpen) return;
    if (fastSpin) setStoppedReelColumns([]);
    const startedAt = performance.now();
    if (house) {
      const before = sessionRef.current;
      const stake = before.freeSpins > 0 ? 0 : bet;
      if (before.balanceCents < stake) return;
      const roundId = crypto.randomUUID();
      spinLock.current = true;
      setSession({ ...before, balanceCents: before.balanceCents - stake });
      setSpinning(true);
      setDismissedPrizeRound(null);
      setPrizeReadyRound(null);
      setMessage("");
      const previousGrid = fitsBoard(sessionRef.current.lastRound?.grid) ?? initialGrid;
      const localId = ++visualRound.current;
      const motion = {
        startedAt, id: localId, from: previousGrid, live: true, speed,
        reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        compact: window.matchMedia("(pointer: coarse)").matches,
      };
      playCue("spin", -1);
      setReelMotion({ ...motion, to: null });
      void house.spin(roundId, bet, iceChoice).then((result) => {
        if (!result.ok) throw new Error(result.message);
        if (result.state.rtpBps) setHouseRtp(result.state.rtpBps);
        const next = viewToSession(result.state, localId);
        const round = next.lastRound;
        if (!round) throw new Error("No se pudo leer la jugada.");
        sessionRef.current = next;
        setSession((current) => ({ ...current, balanceCents: next.balanceCents - round.payoutCents }));
        setReelMotion({ ...motion, to: round.gearStart ?? round.grid });
        stoppedReels.current.clear();
        const complete = () => {
          if (finishSpin.current !== complete) return;
          finishSpin.current = null;
          if (timer.current) clearTimeout(timer.current);
          timer.current = null;
          spinLock.current = false;
          setSpinning(false);
          setReelMotion(null);
          setSession(next);
          playCue("stop", -1);
          if (result.state.jackpot) {
            setJackpot(result.state.jackpot);
            playCue("bonus");
            stopAuto();
          } else if (round.kind === "bonus" || round.kind === "free-spins") playCue("bonus");
          // Lines in play get the prize card; sync the win cue to when its counter starts/stops instead.
          else if (round.payoutCents > 0 && round.wins.length === 0) playCue("win");
          setMessage(round.kind === "free-spins" ? "¡Cinco giros gratis! Conservan la apuesta que los activó." : round.kind === "bonus" ? `¡${theme.bonus.title}! Elegí una opción para descubrir tu premio.` : round.payoutCents ? `¡Ganaste ${chips(round.payoutCents)} fichas!` : round.isFree ? `Giro gratis terminado. Quedan ${next.freeSpins}.` : "");
          if (auto.current.remaining > 0) {
            auto.current.remaining--;
            const { limits } = auto.current;
            const delta = limits ? next.balanceCents - limits.start : 0;
            if (round.kind === "bonus" || round.kind === "free-spins") stopAuto();
            else if (limits && delta <= -limits.loss) stopAuto("Autojuego detenido: alcanzaste el límite de pérdida.");
            else if (limits && delta >= limits.profit) stopAuto("Autojuego detenido: alcanzaste la meta de ganancia.");
            else if (next.balanceCents < bet && !next.freeSpins) stopAuto("Autojuego detenido: fichas insuficientes.");
            else setAutoRemaining(auto.current.remaining);
          }
        };
        finishSpin.current = complete;
        if (speed === 3 && ((!fastSpin && game.slug !== "chilli-heat" && !motion.compact) || motion.reduced)) complete();
      }).catch(async (error: unknown) => {
        finishSpin.current = null;
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        playCue("stop", -1);
        stopAuto();
        setReelMotion(null);
        const reason = error instanceof Error ? error.message : "No se pudo confirmar la jugada.";
        setMessage("Actualizando saldo…");
        try {
          const result = await house.load();
          if (!result.ok) throw new Error(result.message);
          const confirmed = viewToSession(result.state, localId);
          sessionRef.current = confirmed;
          setSession(confirmed);
          setJackpot(result.state.jackpot ?? null);
          setMessage(reason);
        } catch {
          setHouseReady(false);
          setHouseError("No se pudo confirmar el saldo. Volvé a consultarlo para seguir jugando.");
        } finally {
          spinLock.current = false;
          setSpinning(false);
        }
      });
      return;
    }
    spinLock.current = true;
    setSpinning(true);
    setDismissedPrizeRound(null);
    setPrizeReadyRound(null);
    setMessage("");
    try {
      const previousGrid = fitsBoard(sessionRef.current.lastRound?.grid) ?? initialGrid;
      const next = engine.spin(sessionRef.current, bet, rtp);
      sessionRef.current = next;
      // Show the debit immediately; reveal the new result only when the reels stop.
      setSession((current) => ({ ...current, balanceCents: current.balanceCents - (next.lastRound!.isFree ? 0 : next.lastRound!.betCents) }));
      playCue("spin", -1);
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const compact = window.matchMedia("(pointer: coarse)").matches;
      setReelMotion({ startedAt, id: next.lastRound!.id, from: previousGrid, to: next.lastRound!.cascade?.initialGrid ?? next.lastRound!.gearStart ?? next.lastRound!.grid, speed, reduced, compact });
      stoppedReels.current.clear();
      const settle = () => {
        setOffering(null);
        setWheelRound(null);
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        spinLock.current = false;
        setSpinning(false);
        setReelMotion(null);
        setSession(next);
        const round = next.lastRound!;
        if (jackpotDemo && isCashJackpotTrigger(round)) {
          setJackpot({ betCents: round.betCents, tiles: createCashJackpotDemoBoard(wideRandomInt) });
          playCue("bonus");
          stopAuto();
        } else if (round.kind === "bonus" || round.kind === "free-spins") playCue("bonus");
        // Lines in play get the prize card; sync the win cue to when its counter starts/stops instead.
        else if (round.payoutCents > 0 && round.wins.length === 0) playCue("win");
        if (round.wheel) setMessage(`Rueda del Olimpo · ×${round.wheel.multiplier} en la línea ${round.wheel.line + 1} · ${chips(round.payoutCents)} fichas en total.`);
        else if (round.cascade) setMessage(`Ofrenda del Olimpo · ${chips(round.payoutCents)} fichas en total${round.cascade.payoutCents ? ` · +${chips(round.cascade.payoutCents)} por la caída` : ""}.`);
        else setMessage(round.kind === "free-spins" ? "¡Cinco giros gratis! Conservan la apuesta que los activó." : round.kind === "bonus" ? `¡${theme.bonus.title}! Elegí una opción para descubrir tu premio.` : round.payoutCents ? `¡Ganaste ${chips(round.payoutCents)} fichas!` : round.isFree ? `Giro gratis terminado. Quedan ${next.freeSpins}.` : "");
        if (auto.current.remaining > 0) {
          auto.current.remaining--;
          const { limits } = auto.current;
          const delta = limits ? next.balanceCents - limits.start : 0;
          if (round.kind === "bonus" || round.kind === "free-spins") stopAuto();
          else if (limits && delta <= -limits.loss) stopAuto("Autojuego detenido: alcanzaste el límite de pérdida.");
          else if (limits && delta >= limits.profit) stopAuto("Autojuego detenido: alcanzaste la meta de ganancia.");
          else if (next.balanceCents < bet && !next.freeSpins) stopAuto("Autojuego detenido: fichas insuficientes.");
          else setAutoRemaining(auto.current.remaining);
        }
      };
      const complete = () => {
        if (finishSpin.current !== complete) return;
        finishSpin.current = null;
        if (timer.current) clearTimeout(timer.current);
        playCue("stop", -1);
        const round = next.lastRound!;
        if (round.wheel) {
          setReelMotion(null);
          setWheelRound(round);
          timer.current = setTimeout(settle, reduced ? 420 : wheelDuration(speed) + 420);
          return;
        }
        const cascade = round.cascade;
        if (!cascade || reduced) { settle(); return; }
        setReelMotion(null);
        setOffering(cascade);
        timer.current = setTimeout(settle, speed === 3 ? 140 : 360 / speed);
      };
      finishSpin.current = complete;
      if (speed === 3 && ((!fastSpin && game.slug !== "chilli-heat" && !compact) || reduced)) complete();
    } catch (error) { finishSpin.current = null; if (timer.current) clearTimeout(timer.current); timer.current = null; playCue("stop", -1); spinLock.current = false; setSpinning(false); setReelMotion(null); setMessage((error as Error).message); stopAuto(); }
  }, [ready, bet, rtp, speed, stopAuto, playCue, bonusReveal, jackpot, jackpotDemo, betOpen, theme.bonus.title, engine, initialGrid, game.slug, house, iceChoice, jokers, cashJackpot, fastSpin]);
  useEffect(() => {
    if (!autoRemaining || spinning || !ready || session.pendingBonus) return;
    const winningRound = session.lastRound?.wins.length ? session.lastRound.id : null;
    if (!quickAuto && winningRound !== null && prizeReadyRound !== winningRound) return;
    const winPause = quickAuto ? 250 : 1000 / speed;
    const delay = winningRound === null ? 450 / speed : winPause;
    const task = setTimeout(() => { if (auto.current.remaining > 0) performSpin(); }, delay);
    return () => clearTimeout(task);
  }, [autoRemaining, spinning, ready, session.pendingBonus, session.lastRound, prizeReadyRound, performSpin, speed, quickAuto]);
  function startAuto() {
    let limits: AutoLimits | null = null;
    if (!jokers) {
      const loss = Number(lossLimit) * 100, profit = Number(profitLimit) * 100;
      if (!Number.isSafeInteger(loss) || !Number.isSafeInteger(profit) || loss <= 0 || profit <= 0) { setMessage("Definí límites positivos de pérdida y ganancia."); return; }
      limits = { start: sessionRef.current.balanceCents, loss, profit };
    }
    if (spinLock.current || spinning || sessionRef.current.pendingBonus || bonusReveal || jackpot || betOpen || sessionRef.current.freeSpins) return;
    auto.current = { remaining: autoCount, limits };
    setAutoRemaining(autoCount); setAutoOpen(false); setMessage(`Autojuego: ${autoCount} giros como máximo.`);
  }
  function pickBonus(choice: number) {
    if (spinLock.current || bonusReveal || !sessionRef.current.pendingBonus) return;
    spinLock.current = true;
    const payoutCents = sessionRef.current.pendingBonus.rewardCents;
    setBonusReveal({ choice, phase: "opening", payoutCents: 0 });
    setMessage("Descubriendo tu premio…");
    playCue("spin");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const delay = reduced ? 100 : 700;
    if (!house) {
      bonusTimer.current = setTimeout(() => {
        bonusTimer.current = null;
        try {
          const before = sessionRef.current;
          const settled = settleBonus(before);
          const next = jokers ? { ...settled, lastRound: before.lastRound } : settled;
          sessionRef.current = next;
          setSession(next);
          setBonusReveal({ choice, phase: "revealed", payoutCents });
          setMessage(`¡Premio descubierto! ${chips(payoutCents)} fichas acreditadas.`);
          playCue("bonus");
        } catch (error) {
          setBonusReveal(null);
          setMessage((error as Error).message);
        } finally { spinLock.current = false; }
      }, delay);
      return;
    }
    const started = Date.now();
    void house.bonus(crypto.randomUUID()).then((result) => {
      bonusTimer.current = setTimeout(() => {
        bonusTimer.current = null;
        if (!result.ok) {
          setBonusReveal(null);
          setMessage(result.message);
          spinLock.current = false;
          return;
        }
        const localId = ++visualRound.current;
        const next = viewToSession(result.state, localId);
        const previousRound = sessionRef.current.lastRound;
        if (!next.lastRound && previousRound) next.lastRound = jokers ? previousRound : { ...previousRound, id: localId, payoutCents };
        sessionRef.current = next;
        setSession(next);
        setBonusReveal({ choice, phase: "revealed", payoutCents });
        setMessage(`¡Premio descubierto! ${chips(payoutCents)} fichas acreditadas.`);
        playCue("bonus");
        spinLock.current = false;
      }, Math.max(0, delay - (Date.now() - started)));
    }).catch((error: unknown) => {
      setBonusReveal(null);
      setMessage(error instanceof Error ? error.message : "No se pudo acreditar el premio.");
      spinLock.current = false;
    });
  }
  function finishJackpot(prizeCents: number) {
    if (!jackpot || spinLock.current) return;
    if ("id" in jackpot) {
      if (jackpot.winnerMultiplier === null) return;
    } else if (jackpotDemo) {
      const before = sessionRef.current;
      const next = {
        ...before,
        balanceCents: before.balanceCents + prizeCents,
        totalPaidCents: before.totalPaidCents + prizeCents,
      };
      sessionRef.current = next;
      setSession(next);
    } else return;
    spinLock.current = true;
    setJackpot(null);
    requestAnimationFrame(() => {
      spinLock.current = false;
      spinButton.current?.focus({ preventScroll: true });
    });
  }
  async function revealHouseJackpot(cell: number) {
    if (!house || !jackpot || !("id" in jackpot)) return "No hay un Jackpot para revelar.";
    const result = await house.pickJackpot(jackpot.id, cell);
    if (!result.ok) return result.message;
    setJackpot(result.state.jackpot);
    const next = { ...sessionRef.current, balanceCents: result.state.balanceCents };
    sessionRef.current = next;
    setSession(next);
    return null;
  }
  function resetDemo() {
    if (spinLock.current || auto.current.remaining || sessionRef.current.pendingBonus || sessionRef.current.freeSpins || bonusReveal || jackpot || betOpen) return;
    const fresh = newSession();
    if (chilliHeat) setOpeningGrid(chilliOpeningGrid());
    sessionRef.current = fresh;
    setSession(fresh);
    setDismissedPrizeRound(null);
    setPrizeReadyRound(null);
    setMessage("Nueva sesión con 10.000 fichas demo.");
  }
  const lastFits = Boolean(fitsBoard(session.lastRound?.grid));
  const grid = wheelRound?.grid ?? offering?.initialGrid ?? fitsBoard(session.lastRound?.grid) ?? initialGrid;
  const frozen = ice && session.freeSpins > 0 && spinning ? iceChoice : undefined;
  const shownGrid = frozen === undefined ? grid : grid.map((value, cell) => cell % 3 === frozen ? ICE_COLUMNS[frozen === 0 ? 0 : 1][Math.floor(cell / 3)] : value);
  const wheelWin = wheelRound?.wins.find(win => win.line === wheelRound.wheel?.line);
  const winningCells = new Set<number>(wheelWin?.cells ?? offering?.removedCells ?? (!spinning && lastFits ? session.lastRound?.wins.flatMap((win) => [...(win.cells ?? PAYLINES[win.line])]) : []));
  const wins = !spinning && lastFits ? session.lastRound?.wins ?? [] : [];
  const cashJackpotTriggered = cashJackpot && !spinning && session.lastRound !== null && isCashJackpotTrigger(session.lastRound);
  if (cashJackpotTriggered) grid.forEach((symbol, cell) => { if (symbol === 7) winningCells.add(cell); });
  const jokersWin = jokers ? wins.reduce<(typeof wins)[number] | undefined>((best, win) =>
    !best || win.multiplier > best.multiplier ? win : best, undefined) : undefined;
  const jokersWinCells = jokersWin ? jokersWin.cells ?? PAYLINES[jokersWin.line].slice(0, jokersWin.count) : [];
  const jokersFeatureSymbol = cashJackpotTriggered ? 7
    : jokersControls && !spinning && session.lastRound ? jokersFeatureSymbols[session.lastRound.kind] : undefined;
  const locked = spinning || !!autoRemaining || !!session.pendingBonus || !!bonusReveal || !!jackpot || betOpen;
  const spinLabel = spinning ? "GIRANDO" : session.freeSpins ? "GIRO GRATIS" : "GIRAR";
  const activeBet = session.freeSpins ? session.featureBetCents : bet;
  const showJokersWinInTable = session.lastRound?.betCents === activeBet;
  const waitingForLinePrize = linePreviewRound !== null && dismissedPrizeRound !== linePreviewRound &&
    (prizeReadyRound !== linePreviewRound || betOpen);
  const waitingForBonusPrize = jokersFeatureSymbol === 6 && !!session.pendingBonus && prizeReadyRound !== session.lastRound?.id;
  const holdPaytableGlow = showJokersWinInTable && (waitingForLinePrize || waitingForBonusPrize || (quickAuto && wins.length > 0));
  const buttonClass = "rounded-xl border border-white/15 bg-black/35 px-3 py-2 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-35";
  const betIndex = Math.max(0, availableBets.indexOf(activeBet));
  const quickLeft = availableBets[betIndex > 0 ? betIndex - 1 : 1];
  const quickRight = availableBets[betIndex < availableBets.length - 1 ? (betIndex === 0 ? 2 : betIndex + 1) : betIndex - 2];
  const showPrize = !jackpot && wins.length > 0 && prizeReadyRound === session.lastRound?.id && dismissedPrizeRound !== session.lastRound?.id && !betOpen;
  const prizeDuration = (autoRemaining ? 350 : 1400) / speed;
  const gameTitle = chilliHeat ? <ChilliHeatTitle art={titleArt} name={game.name} />
    : islandHeader ? <h1 className="sr-only">{game.name}</h1>
    : <SlotGameTitle game={game} theme={theme} art={titleArt} />;
  const noticeClass = jokers ? "jokers-game-status" : chilliHeat ? "chilli-notice" : "slot-grid-notice";
  const roundNotices = <>
    {!ice && !offering && !wheelRound && session.freeSpins > 0 && <p className={`slot-free-spins ${noticeClass}`} role="status"><span>{theme.emblem}</span> {session.freeSpins} giros gratis restantes · apuesta {chips(session.featureBetCents)}</p>}
    {offering && <p className={noticeClass} role="status">Ofrenda del Olimpo</p>}
    {!spinning && (wins.length === 0 || session.lastRound?.cascade || session.lastRound?.wheel) && message && !session.pendingBonus && !bonusReveal && !session.freeSpins && <p role="status" aria-live="polite" className={noticeClass}>{message}</p>}
  </>;
  const balanceStrip = <div className="slot-balance-strip slot-stats-panel">
    <div className="slot-saldo-stat"><span>{cash ? "Saldo" : isPolished ? "Saldo demo" : "Fichas demo"}</span><strong>{chips(session.balanceCents)}</strong></div>
    <div className="slot-bet-stat"><span>Apuesta total</span><strong>{chips(activeBet)}</strong></div>
    {!cloverFest && <div className="slot-prize-stat"><span>Último premio</span><strong className="slot-prize-value">{spinning ? "—" : chips(session.lastRound?.payoutCents ?? 0)}</strong></div>}
  </div>;

  function leaveGame() {
    stopAuto();
    onExit?.();
  }

  const headerControls = <>
    {isPolished && <><button type="button" className="slot-lumen-header-button" aria-label={sound ? "Silenciar sonido" : "Activar sonido"} aria-pressed={sound} onClick={() => { const next = !sound; armSound(next); setSound(next); }}><SkinSoundGlyph sound={sound} /></button>
      <button type="button" className="slot-lumen-header-button" aria-label="Abrir reglas y premios" aria-expanded={rulesOpen} onClick={() => setRulesOpen(!rulesOpen)}>i</button></>}
    {!islandHeader && onExit && <button type="button" aria-label="Salir del juego" onClick={leaveGame} className={buttonClass}>×</button>}
  </>;

  return <div ref={player} className={`slot-player relative isolate flex min-h-full flex-col overflow-x-clip bg-[#070a13] text-white ${isPolished ? "slot-lumen-skin" : ""}`} data-game={game.slug} data-game-theme={themeSlug} data-art-style={game.artStyle ?? "jewel"} data-engine={engine.id} data-motif={theme.motif} data-control-layout={controlLayout} data-cash-jackpot={cashJackpot || undefined} data-jokers-dice={jokersDice || undefined} style={{ "--slot-accent": visual.accent, "--slot-secondary": visual.secondary, "--slot-surface": visual.surface, "--slot-reel-step-height": reelStepHeight } as CSSProperties}>
    <img src={sceneArt} alt="" className="slot-scene-image pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover opacity-25" />
    <div className="slot-scene-shade pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-[#070a13]/10 via-[#070a13]/65 to-[#070a13]" />
    {islandHeader ? <JokersGameHeader player={player} balance={headerBalance === null ? "—" : chips(headerBalance)} demo={!cash} onBack={onExit ? leaveGame : undefined}>
      {headerControls}
    </JokersGameHeader> : (!visual.integratedTitle || !ready) && <header className="slot-theme-header flex items-center justify-between gap-3 border-b border-white/10 bg-black/25 px-4 py-3">
      <div className="min-w-0"><p className="text-[9px] font-semibold uppercase tracking-[0.25em] text-amber-200">{isPolished ? `${slotProviderName}${engine.columns === 5 ? ` · ${engine.edition} · ${engine.columns}×${engine.rows}` : ""}` : `${slotProviderName} · ${"reels" in engine ? "3-4-3" : "3 × 3"}`}</p></div>
      <div className="flex shrink-0 items-center gap-2">{!cash && <span className="slot-demo-badge rounded-full border border-amber-300/20 bg-amber-300/10 px-2 py-1 text-[9px] font-bold text-amber-200">DEMO</span>}{headerControls}</div>
    </header>}
    {!ready ? (
      <div className={chilliHeat
        ? "chilli-loading flex min-h-72 flex-1 flex-col justify-center gap-4 px-4 py-6"
        : "flex min-h-72 flex-1 items-center justify-center bg-gradient-to-b from-black/25 via-black/70 to-black/45 px-6 py-8"}>
        {chilliHeat && <div className="chilli-banner" aria-hidden="true">
          <img src={sceneArt} alt="" className="chilli-banner-scene" />
          <img src={titleArt} alt="" className="chilli-banner-logo" />
        </div>}
        <div className={chilliHeat ? "chilli-loading-copy mx-auto w-full max-w-md text-center" : "w-full max-w-64 text-center"}>
          <h2 className={chilliHeat ? "sr-only" : "mb-5 text-xl font-bold text-white drop-shadow-md"}>{game.name}</h2>
          <div className={`mb-2 flex items-center gap-2 text-xs font-medium text-white ${assetsLoaded ? "justify-center" : "justify-between"}`}>
            <span role="status">{loadError || houseError ? "Carga interrumpida" : assetsLoaded ? "Consultando saldo…" : "Cargando juego"}</span>
            {!assetsLoaded && <span aria-hidden="true" className="tabular-nums">{loadPercent}%</span>}
          </div>
          {!assetsLoaded && <div
            className={chilliHeat
              ? "chilli-loading-track relative"
              : "relative h-2.5 overflow-hidden rounded-full border border-white/30 bg-black/65"}
            role="progressbar"
            aria-label="Carga del juego"
            aria-valuenow={loadPercent}
          >
            <div
              className={`h-full rounded-full transition-[width] duration-200 ease-out motion-reduce:transition-none ${chilliHeat ? "chilli-loading-fill" : ""}`}
              style={{
                width: `${loadPercent}%`,
                background: chilliHeat ? undefined : `linear-gradient(90deg, ${visual.accent}, ${visual.secondary})`,
              }}
            />
            {buffalo && <img src={game.icon} alt="" aria-hidden="true"
              className="buffalo-loading-icon absolute top-1/2 size-5 -translate-y-1/2 rounded-full border border-white/40 bg-black/70 object-contain p-0.5 transition-[left] duration-200 ease-out motion-reduce:transition-none"
              style={{ left: `calc(${loadPercent}% - 10px)` }} />}
          </div>}
          {buffalo && assetsLoaded && !loadError && !houseError && <div
            className="relative h-2.5 overflow-hidden rounded-full border border-white/30 bg-black/65"
            role="status"
            aria-label="Consultando saldo"
          >
            <div aria-hidden="true" className="buffalo-loading-sweep absolute inset-y-0 w-1/3 rounded-full"
              style={{ background: `linear-gradient(90deg, transparent, ${visual.accent}aa, transparent)` }} />
            <img src={game.icon} alt="" aria-hidden="true" className="buffalo-loading-icon buffalo-loading-icon-roam absolute top-1/2 size-5 -translate-y-1/2 rounded-full border border-white/40 bg-black/70 object-contain p-0.5" />
          </div>}
          {(loadError || houseError) && (
            <div className="mt-4 space-y-3">
              <p role="alert" className="text-xs text-red-200">{houseError || "No se pudieron cargar los gráficos."}</p>
              {houseError && <button className={buttonClass} onClick={() => { setHouseError(""); setHouseReady(false); setBalanceRetry(value => value + 1); }}>Volver a consultar saldo</button>}
              {loadError && <button className={buttonClass} onClick={() => { setLoaded(0); setLoadError(false); setRetry((value) => value + 1); }}>Reintentar carga</button>}
            </div>
          )}
        </div>
      </div>
    ) : <>
      <div className="game-entry slot-play-area mx-auto w-full max-w-xl flex-1 space-y-3 px-3 py-4 sm:px-6">
        {visual.integratedTitle ? <div className="slot-cover-header" style={{ backgroundImage: `url("${titleArt}")` }}>
          <header className="slot-cover-controls">{headerControls}</header>
          <h1 className="sr-only">{game.name}</h1>
          {balanceStrip}
          <table className="slot-cabinet-paytable">
            <caption className="sr-only">Pagos por línea con una apuesta de {chips(activeBet)} fichas</caption>
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Cantidad de símbolos iguales</span></th>
                {engine.paytable.map((_, symbol) => <th scope="col" key={symbol} title={game.symbols[symbol]}>
                  <span className="slot-cabinet-pay-symbol"><SymbolTile game={game} symbol={symbol} /></span>
                </th>)}
              </tr>
            </thead>
            <tbody>
              {engine.counts.map((count, index) => <tr key={count}>
                <th scope="row">{count}×<span className="sr-only"> símbolos iguales</span></th>
                {engine.paytable.map((pays, symbol) => {
                  const payout = activeBet * pays[index];
                  const exact = chips(payout);
                  return <td key={symbol}>{payout >= 100_000_000
                    ? <><abbr title={`${exact} fichas`} aria-hidden="true">{slotChipLabel(payout)}</abbr><span className="sr-only">{exact} fichas</span></>
                    : exact}</td>;
                })}
              </tr>)}
            </tbody>
          </table>
        </div> : <>
          {!islandHeader && balanceStrip}
          {gameTitle}
        </>}
        {pilot && <div>
        {forge && <div className="mx-auto flex w-fit items-center gap-2 rounded-md border border-amber-500/40 bg-stone-950/90 px-3 py-1 text-xs text-amber-100">
          <span aria-hidden="true" className="text-amber-400">✴</span>
          <strong>Núcleo de fusión</strong>
          <ForgeGuide game={game} disabled={locked || autoOpen || rulesOpen} />
        </div>}
        {!forge && !(ice && session.freeSpins > 0) && <p className="text-center text-xs text-slate-100">{engine.rules}</p>}
        {ice && session.freeSpins > 0 && <section className="aurora-free-panel" aria-label="Giros de hielo">
          <div className="aurora-free-summary">
            <strong role="status"><span aria-hidden="true">❄</span> {session.freeSpins} {session.freeSpins === 1 ? "giro gratis" : "giros gratis"}</strong>
            {icePickerOpen && !spinning ? <span>Elegí qué rodillo congelar</span> :
              <button type="button" disabled={spinning} onClick={() => setIcePickerOpen(true)}>
                {iceChoice === 0 ? "Izquierdo" : "Derecho"} ❄{!spinning && " · Cambiar"}
              </button>}
          </div>
          {icePickerOpen && !spinning && <div className="aurora-free-options">
            {ICE_COLUMNS.map((symbols, index) => {
              const column = index * 2;
              const side = index === 0 ? "Izquierdo" : "Derecho";
              return <button type="button" key={side} aria-pressed={iceChoice === column}
                aria-label={`Congelar rodillo ${side.toLowerCase()}: ${symbols.map(symbol => game.symbols[symbol]).join(", ")}`}
                onClick={() => { setIceChoice(column); setIcePickerOpen(false); spinButton.current?.focus({ preventScroll: true }); }}>
                {side}<span aria-hidden="true">{symbols.map(symbol => <i key={symbol}><SymbolTile game={game} symbol={symbol} /></i>)}</span>
              </button>;
            })}
          </div>}
        </section>}
        </div>}
        {jokersControls && <section className="jokers-paytable" aria-label="Tabla de premios" data-prize-preview={holdPaytableGlow || undefined} data-spinning={spinning || undefined}>
          <div className="jokers-paytable-grid">
            <div className="jokers-paytable-logo">
              <img src={visual.paytableLogo} width={640} height={445} alt={game.name} />
              {game.variantLabel && <span aria-hidden="true" className="jokers-paytable-variant">{game.variantLabel}</span>}
            </div>
            {[6, 7, 5, 4, 3, 2, 1, 0].map(symbol => {
              const payouts = (engine.paytable[symbol] ?? []).flatMap((multiplier, index) => multiplier > 0
                ? [{ count: engine.counts[index], amount: cashJackpot && symbol === 7 ? "Jackpot" : chips(activeBet * multiplier) }] : []).reverse();
              const widestAmount = Math.max(1, ...payouts.map(({ amount }) => amount.length));
              return <div key={symbol} className="jokers-paytable-card" role="group" aria-label={game.symbols[symbol]}
                data-winning={showJokersWinInTable && (symbol === jokersFeatureSymbol || wins.some(win => win.symbol === symbol)) ? "true" : undefined}>
                <span className="jokers-paytable-symbol" data-compact={symbol === 0 || symbol === 1 || undefined} aria-hidden="true">
                  <SymbolTile game={game} symbol={symbol} />
                </span>
                {cloverFest && symbol >= 6 ? <div className="clover-paytable-feature">
                  <strong>{symbol === 6 ? "WILD" : "BONUS"}</strong>
                  <span>{symbol === 6 ? "3× Bono" : `${FREE_SPINS_AWARD} giros gratis`}</span>
                </div> : <dl style={{ "--jokers-payout-characters": widestAmount } as CSSProperties}>
                  {payouts.map(({ count, amount }) => <div key={count}
                    data-paid={showJokersWinInTable && wins.some(win => win.symbol === symbol && (win.count ?? engine.counts[0]) === count) ? "true" : undefined}>
                    <dt>{count}×<span className="sr-only"> símbolos iguales</span></dt>
                    <dd>{amount}</dd>
                  </div>)}
                </dl>}
              </div>;
            })}
          </div>
          {jokers && <p>Premios por línea en fichas · {PAYLINES.length} líneas de izquierda a derecha</p>}
        </section>}
        {cashJackpot && <CashJackpotMeter betCents={activeBet} format={chips} />}
        <div className={visual.integratedTitle ? "slot-board slot-board-stage slot-board-lowered" : "slot-board slot-board-stage"} style={{ position: "relative", isolation: "isolate" }}>
        {buffalo && <img src="/images/slots/buffalo-thunder/logo-transparent.webp" alt="" aria-hidden="true"
          className="pointer-events-none absolute bottom-full left-1/2 w-[78%] max-w-[300px] max-h-[18dvh] -translate-x-1/2 pb-2 object-contain" />}
        {jokers ? <JokersReelFrame /> : null}
        <div data-reel-glow={fastSpin && spinning && !reelMotion?.reduced || undefined} style={fastSpin && spinning ? {
          "--jokers-spin-mask": `linear-gradient(to right, ${Array.from({ length: columnCount + 1 }, (_, edge) => {
            const spinningLeft = edge > 0 && !stoppedReelColumns.includes(edge - 1);
            const spinningRight = edge < columnCount && !stoppedReelColumns.includes(edge);
            const start = Math.max(0, (edge - 0.5) * 100 / columnCount);
            const end = Math.min(100, (edge + 0.5) * 100 / columnCount);
            return `${spinningLeft || spinningRight ? "black" : "transparent"} ${start}% ${end}%`;
          }).join(", ")})`,
        } as CSSProperties : undefined} className={`slot-themed-frame ${!spinning && (session.lastRound?.payoutCents ?? 0) > 0 ? "has-prize" : ""}`}>
          <div className="slot-frame-corners" aria-hidden="true">{[0, 1, 2, 3].map((corner) => <span key={corner}>{theme.emblem}</span>)}</div>
          <div className={`slot-reels rounded-[20px] border bg-[#070a13]/85 p-2.5 sm:p-4 ${spinning ? "is-spinning" : ""}`} aria-label={"reels" in engine ? "Rodillos de 3, 4 y 3 casillas" : `Rodillos: ${engine.rows} filas y ${engine.columns} columnas`} aria-busy={spinning}>
            <div ref={board} data-quick-auto={quickAuto || undefined} className="slot-reel-window grid gap-2 sm:gap-3" style={{ gridTemplateColumns: `repeat(${engine.columns}, minmax(0, 1fr))` }}>
            {Array.from({ length: engine.columns }, (_, column) => buffalo
              ? <BlockDropReel key={column} game={game} column={column} columns={engine.columns} rows={engine.rows} grid={shownGrid} motion={column === frozen ? null : reelMotion} winningCells={winningCells} onStop={onReelStop} />
              : <SlotReel key={!spinning && session.lastRound?.cascade ? `${session.lastRound.id}:${column}` : column} cascadeFall={!spinning ? session.lastRound?.cascade?.fallRows : undefined} game={game} column={column} columns={engine.columns} rows={reelCells(engine, column).length} cells={reelCells(engine, column)} grid={shownGrid} motion={column === frozen ? null : reelMotion} winningCells={winningCells} onStop={onReelStop} />)}
            {!spinning && session.lastRound?.gearStart && <div key={session.lastRound.id} className="clockwork-turn" aria-hidden="true">
              {[0,1,3,4].map(cell => <div key={cell}><SymbolTile game={game} symbol={session.lastRound!.gearStart![cell]} /></div>)}
            </div>}
            {!clusters && wins.length > 0 && <WinningLines key={session.lastRound!.id} board={board} wins={wins} columns={engine.columns} paylines={PAYLINES} reels={"reels" in engine ? engine.reels : undefined} />}
            </div>
          </div>
          <div key={session.lastRound?.id ?? 0} className="slot-atmosphere" aria-hidden="true">
            {Array.from({ length: 12 }, (_, index) => <i key={index} style={{ "--particle-x": `${5 + (index * 37) % 90}%`, "--particle-y": `${8 + (index * 23) % 80}%`, "--particle-delay": `${-index * 0.67}s`, "--particle-size": `${3 + index % 4}px` } as CSSProperties} />)}
          </div>
        </div>
          {!jokers && !chilliHeat && roundNotices}
          {wheelRound?.wheel && <OlympusWheel multiplier={wheelRound.wheel.multiplier} speed={speed} />}
          {!chilliHeat && showPrize && <div className={visual.prizeCard ? "slot-prize-overlay has-illustrated-card" : "slot-prize-overlay"}><SlotPrizeCard onDismiss={() => { setDismissedPrizeRound(session.lastRound!.id); stopWin(); spinButton.current?.focus({ preventScroll: true }); }} art={visual.prizeCard} badge={prizeBadges[session.lastRound!.payoutCents >= session.lastRound!.betCents * 20 ? 2 : session.lastRound!.payoutCents >= session.lastRound!.betCents * 5 ? 1 : 0]} key={session.lastRound!.id} game={game} theme={theme} amount={session.lastRound!.payoutCents} format={chips} duration={prizeDuration} unit={cash ? "fichas" : "fichas demo"}>
          {jokers ? wins.map(win => <p key={win.line}>
            <strong>Línea {win.line + 1} · {win.count} × {game.symbols[win.symbol]}</strong>
            <small>{chips(session.lastRound!.betCents)} × {win.multiplier} = {chips(session.lastRound!.betCents * win.multiplier)} fichas
              {win.symbol < 6 && win.cells?.some(cell => session.lastRound!.grid[cell] === 6) ? " · con Joker" : ""}</small>
          </p>) : wins.length > 1 ? <p><strong>{wins.length} líneas ganadoras</strong><small>Líneas {wins.map(win => win.line + 1).join(", ")} · premios sumados</small></p> : wins.map((win) => <p key={win.line}><strong>{clusters ? `Grupo de ${win.count} símbolos` : forge ? `Fusión · ${["Horizontal", "Vertical", "Diagonal descendente", "Diagonal ascendente"][win.line]}` : centerOnly ? "Fila central" : "reels" in engine ? `Línea ${win.line + 1} de 10` : `Línea ${win.line + 1} · ${engine.columns === 3 ? lineNames[win.line] : `${win.count} consecutivos`}`}</strong><small>{game.symbols[win.symbol]} · {win.multiplier}× la apuesta{session.lastRound!.grid.some((symbol, index) => symbol === 6 && (win.cells ?? PAYLINES[win.line]).some((cell) => cell === index)) ? " · con WILD" : ""}</small></p>)}
        </SlotPrizeCard></div>}
        {jackpot && <div className="slot-bonus-layer cash-jackpot-layer">{"id" in jackpot
          ? <CashJackpotBoard key={jackpot.id} state={jackpot} betCents={jackpot.betCents} format={chips} onReveal={revealHouseJackpot} onContinue={finishJackpot} />
          : <CashJackpotBoard tiles={jackpot.tiles} betCents={jackpot.betCents} format={chips} onContinue={finishJackpot} />}
        </div>}
        {(session.pendingBonus || bonusReveal) && <div className="slot-bonus-layer"><SlotBonus game={game} theme={theme} reveal={bonusReveal} onPick={pickBonus} cash={cash} onContinue={() => { setBonusReveal(null); requestAnimationFrame(() => { spinButton.current?.focus({ preventScroll: true }); board.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }); }); }} format={chips} /></div>}
          {betOpen && <SlotChipPicker options={availableBets} value={bet} theme={theme} chipArt={chipArt} buttonArt={buttonArt} trigger={betTrigger} format={chips} onClose={() => setBetOpen(false)} onConfirm={(amount) => {
            if (spinLock.current || auto.current.remaining || sessionRef.current.pendingBonus || sessionRef.current.freeSpins || !availableBets.includes(amount)) return;
            setBet(amount);
            setBetOpen(false);
          }} />}
        </div>


        {chilliHeat && <div className="chilli-win-amount" role={showPrize ? "status" : undefined} aria-atomic="true">
          {showPrize && session.lastRound ? <>
            <span className="chilli-win-label" aria-hidden="true">GANADO</span>
            <span className="sr-only">Premio ganado en fichas: </span>
            <AnimatedPrizeAmount key={session.lastRound.id} amount={session.lastRound.payoutCents} format={chips} duration={prizeDuration} />
          </> : roundNotices}
        </div>}
        {isPolished && !visual.integratedTitle && !islandHeader && <SkinRoundMetrics bet={activeBet} payout={session.lastRound?.payoutCents ?? 0} spinning={spinning} lines={centerOnly ? 1 : PAYLINES.length} cluster={clusters} format={chips} />}
        {autoOpen && !autoRemaining && <form ref={autoForm} className="slot-settings-panel slot-auto-panel grid grid-cols-2 gap-3 rounded-2xl border border-white/15 bg-[#101522] p-4 text-xs" onSubmit={(event) => { event.preventDefault(); startAuto(); }}>
          {isPolished && <>
            <button type="button" className="slot-settings-close" aria-label="Cerrar configuración de autojuego" onClick={() => setAutoOpen(false)}>×</button>
            <h2 className="col-span-2 font-bold">Autojuego</h2>
          </>}
          {jokersControls ? <fieldset className="jokers-auto-counts col-span-2 min-w-0 text-slate-300">
            <legend>Máximo de giros</legend>
            <div>
              {(jokers ? jokersAutoSpinCounts : autoSpinCounts).map((count) => <label key={count}>
                <input className="sr-only" type="radio" name="auto-spin-count" value={count} checked={autoCount === count} onChange={() => setAutoCount(count)} />
                <span>{count}</span>
              </label>)}
            </div>
          </fieldset> : <label className="col-span-2 grid gap-1 text-slate-300">Máximo de giros
            <select value={autoCount} onChange={(event) => setAutoCount(Number(event.target.value))} className={buttonClass}>
              {autoSpinCounts.map((count) => <option key={count} value={count}>{count} giros</option>)}
            </select>
          </label>}
          {jokers ? <p className="col-span-2 text-center text-slate-300">Apuesta por giro <strong>{chips(activeBet)} fichas</strong></p> : <>
            <label className="grid gap-1 text-slate-300">Parar al perder<input required type="number" min="1" step="1" value={lossLimit} onChange={(event) => setLossLimit(event.target.value)} className="min-w-0 rounded-lg border border-white/15 bg-black/30 p-2" /></label>
            <label className="grid gap-1 text-slate-300">Parar al ganar<input required type="number" min="1" step="1" value={profitLimit} onChange={(event) => setProfitLimit(event.target.value)} className="min-w-0 rounded-lg border border-white/15 bg-black/30 p-2" /></label>
            <p className="col-span-2 text-[10px] leading-5 text-slate-400">Los límites se miden desde el saldo al iniciar. Se detiene en bonos, giros gratis, saldo insuficiente o al ocultar esta pestaña. Nunca hay autojuego infinito.</p>
          </>}
          <button type="submit" className="slot-auto-start col-span-2 rounded-xl py-2 font-bold text-black" style={jokersControls ? undefined : { background: game.accent }}>Iniciar autojuego</button>
        </form>}
        {rulesOpen && <section ref={rulesSection} tabIndex={-1} className="slot-settings-panel slot-rules-panel space-y-4 rounded-2xl border border-white/15 bg-[#101522] p-4 text-xs">
          {isPolished && <button type="button" className="slot-settings-close" aria-label="Cerrar tabla de pagos" onClick={() => setRulesOpen(false)}>×</button>}
          {olympusPreview && <p className="slot-edition-bet-note"><strong>Rueda del Olimpo.</strong> Cuatro o cinco liras activan la rueda. Aplica ×1, ×2, ×3 o ×5 al premio de la mejor línea de liras y reemplaza la caída.</p>}
          {olympusPreview && <p className="slot-edition-bet-note"><strong>Ofrenda del Olimpo.</strong> Las líneas ganadoras de laurel, lira o ánfora provocan una caída. Las nuevas líneas suman su premio al del giro.</p>}
          {engine.columns === 5 ? <SlotEditionRules game={game} theme={theme} bet={activeBet} format={chips} cashJackpot={cashJackpot} /> : <>
          <h2 className="font-bold">Reglas y pagos</h2>
          <p className="slot-rules-intro">{engine.rules}</p>
          <div className="slot-pay-table">
            {MULTIPLIERS.map((multiplier, symbol) => <div key={symbol} className="slot-pay-card">
              <SymbolTile game={game} symbol={symbol} className="slot-pay-symbol" />
              <p className="slot-pay-name">{game.symbols[symbol]}</p>
              <strong className="slot-pay-multiplier">{multiplier}×</strong>
              <p className="slot-pay-amount">{chips(activeBet * multiplier)} fichas</p>
            </div>)}
          </div>
          <p className="slot-pay-caption">{forge ? "Premios por dos extremos iguales" : "Premios por 3 iguales"} · apuesta actual: {chips(activeBet)} fichas.</p>
          {!centerOnly && <div className="slot-special-rules">
            <div className="slot-special-rule"><SymbolTile game={game} symbol={6} className="slot-special-symbol" /><div><h3>WILD y bono</h3><p>{forge ? "La estrella central conecta los extremos. Dos estrellas adicionales activan el bono." : clusters ? "" : "Reemplaza símbolos normales."} Tres símbolos WILD especiales activan «{theme.bonus.title}»: de 1× a 5×, sin costo extra. Premio fijado antes de elegir; las tres opciones tienen la misma probabilidad.</p></div></div>
            <div className="slot-special-rule"><SymbolTile game={game} symbol={7} className="slot-special-symbol" /><div><h3>Giros gratis</h3><p>Tres símbolos de giros gratis dan {FREE_SPINS_AWARD} giros con la apuesta que los activó. No descuentan fichas ni se reactivan.</p></div></div>
          </div>}
          </>}
        </section>}
        {!spinning && !session.balanceCents && !session.freeSpins && !session.pendingBonus && !bonusReveal && !jackpot && (cash
          ? <Link href="/cargar" className="block w-full rounded-xl border border-amber-300/30 p-3 text-center text-sm font-bold text-amber-200">No tenés fichas. Cargar</Link>
          : <button type="button" className="w-full rounded-xl border border-amber-300/30 p-3 text-sm font-bold text-amber-200" onClick={resetDemo}>Recibir 10.000 fichas demo</button>)}
        <div className="slot-control-dock slot-control-dock-theme" inert={betOpen} style={{ "--slot-dock-background": `url("${game.banner}")`, "--slot-button-art": `url("${buttonArt}")`, "--slot-spin-art": `url("${spinArt}")`, "--slot-chip-art": `url("${chipArt}")`, "--slot-dock-art": dockSymbol.backgroundImage, "--slot-dock-symbol": dockSymbol.backgroundPosition, "--slot-dock-symbol-size": dockSymbol.backgroundSize } as CSSProperties}>
          {jokers && <div className="jokers-dock-feedback">
            {roundNotices}
            {jokersWin && <ol className="jokers-winning-combination" role="list" aria-label={`Combinación ganadora de la línea ${jokersWin.line + 1}`}>
              {jokersWinCells.map(cell => <li key={cell}><SymbolTile game={game} symbol={grid[cell]} /></li>)}
            </ol>}
          </div>}
          <div className="slot-dock-brand" aria-hidden="true"><span>{theme.emblem}</span><span>{game.name}</span><span className="slot-dock-brand-line" /></div>
          <div className="slot-primary-controls slot-layout-grid">
            <div className="slot-bet-control"><span>APUESTA</span><div className="slot-selected-chip-wrap">{isPolished && <button type="button" className="slot-lumen-quick-chip" aria-label={`Apostar ${chips(quickLeft)} fichas`} disabled={locked || session.freeSpins > 0} onClick={() => setBet(quickLeft)}><span>{slotChipLabel(quickLeft)}</span></button>}<button ref={betTrigger} type="button" className="slot-bet-trigger" style={{ "--selected-chip-characters": Math.max(3, slotChipLabel(activeBet).length), "--selected-chip-hue": `${Math.max(0, availableBets.indexOf(activeBet)) % 3 * 9 - 9}deg` } as CSSProperties} aria-label={`Elegir apuesta: ${chips(activeBet)} fichas`} aria-haspopup="dialog" aria-expanded={betOpen} disabled={locked || session.freeSpins > 0} onClick={() => { setAutoOpen(false); setRulesOpen(false); setBetOpen(true); }}><span className="slot-selected-chip-value" aria-hidden="true">{slotChipLabel(activeBet)}</span></button>{isPolished && <button type="button" className="slot-lumen-quick-chip" aria-label={`Apostar ${chips(quickRight)} fichas`} disabled={locked || session.freeSpins > 0} onClick={() => setBet(quickRight)}><span>{slotChipLabel(quickRight)}</span></button>}</div>{isPolished && <small className="slot-lumen-active-bet">Activa: {chips(activeBet)}</small>}</div>
            <fieldset className="slot-speed-control slot-speed-cycle">
              <legend>VELOCIDAD</legend>
              <div><button type="button" disabled={spinning || !!session.pendingBonus || !!bonusReveal || !!jackpot || betOpen}
                className={visual.speedButton ? "jokers-speed-button" : undefined} data-speed={speed}
                aria-label={`Velocidad ×${speed}. Cambiar a ×${speed === 3 ? 1 : speed + 1}`}
                onClick={() => { if (spinLock.current || sessionRef.current.pendingBonus) return; setSpeed((current) => current === 3 ? 1 : current === 1 ? 2 : 3); }}>
                {visual.speedButton && <>
                  <span className="jokers-control-art" style={{ "--jokers-control-mask": `url("${visual.speedButton}")` } as CSSProperties} aria-hidden="true" />
                  <span className="jokers-speed-arrows" aria-hidden="true">
                    {[1, 2, 3].map(level => <span key={level} data-lit={level <= speed || undefined} />)}
                  </span>
                </>}
                <span className={visual.speedButton ? "sr-only" : undefined} aria-live="polite" aria-atomic="true">×{speed}</span>
              </button></div>
            </fieldset>
            <button ref={spinButton} type="button" onClick={performSpin} disabled={locked || (!session.freeSpins && session.balanceCents < bet)}
              className={`slot-spin-button${jokersSpin ? " jokers-spin-button" : ""}`}>
              {jokersSpin ? <>
                <JokersSpinFace label={spinLabel === "GIRAR" ? "TOCÁ PARA GIRAR" : spinLabel} spinning={spinning} />
                <span className="sr-only">{spinLabel}</span>
              </> : <>
                <span aria-hidden="true" className={`slot-spin-icon ${spinning ? "is-rotating" : ""}`}>{isPolished ? <SkinSpinGlyph /> : "↻"}</span>
                <span className="slot-spin-label">{spinLabel}</span>
              </>}
            </button>
          <div className="slot-secondary-controls">
            <button type="button" disabled={!autoRemaining && (spinning || !!session.pendingBonus || !!bonusReveal || !!jackpot || session.freeSpins > 0)} aria-expanded={autoRemaining ? undefined : autoOpen} data-running={jokersControls && autoRemaining > 0 || undefined} onClick={() => autoRemaining ? stopAuto("Autojuego detenido. El giro en curso se completa.") : setAutoOpen(!autoOpen)} className={`${buttonClass} slot-auto-action`}>
              {autoRemaining ? `Detener · ${autoRemaining}` : isPolished ? "Auto" : "Autojuego"}
            </button>
            <button type="button" aria-pressed={sound} onClick={() => { const next = !sound; armSound(next); setSound(next); }} className={`${buttonClass} slot-sound-action`}>Sonido {sound ? "sí" : "no"}</button>
            {!isPolished && <button type="button" aria-expanded={rulesOpen} onClick={() => setRulesOpen(!rulesOpen)} className={`${buttonClass} slot-rules-action`} aria-label="Reglas y premios">Reglas</button>}
          </div>
          </div>
        </div>
      </div>
      {!jokersControls && <footer className="border-t border-white/10 px-4 py-3 text-center text-[9px] text-slate-500">{cash ? `Fichas de tu saldo · RTP ${(houseRtp / 100).toFixed(2)}%` : olympusPreview ? "Solo demostración · Ofrenda y Rueda del Olimpo en prueba" : `Solo demostración · Sin apuestas reales · RTP ${(rtp / 100).toFixed(2)}%`} · Motor {"reels" in engine ? "3-4-3" : `${engine.edition} · ${engine.columns}×${engine.rows}`}</footer>}
    </>}
  </div>;
}
