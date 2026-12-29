"use client";

import { useActiveCover } from "@/lib/active-cover";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { GameEntry } from "@/components/game-entry";
import type { CatalogGame } from "@/lib/game-library";
import type { SoonPoster } from "@/lib/game-showcase";
import styles from "./house-showcase.module.css";

const INTERVAL = 10_000;
const LEAN_MS = 380;
const SLIDE_MS = 850;
type Phase = "rest" | "lean" | "slide" | "snap";
type Belt = { pos: number; phase: Phase; cycle: number };

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribeMotion(callback: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
const reducedMotion = () => window.matchMedia(motionQuery).matches;

const pairs = <T,>(list: readonly T[]) => list.reduce<T[][]>((out, item, index) => {
  if (index % 2 === 0) out.push([item]); else out[out.length - 1].push(item);
  return out;
}, []);

/**
 * A belt of pairs. Every interval it leans back (the run-up), then slides one pair along
 * and lands with a little weight. Copies of the first pairs sit at the end, so it always
 * moves forward and jumps back to the start unseen.
 */
function useBelt(count: number, paused: boolean, reverse: boolean) {
  const reduce = useSyncExternalStore(subscribeMotion, reducedMotion, () => false);
  const [belt, setBeltState] = useState<Belt>({ pos: 0, phase: "rest", cycle: 0 });
  const current = useRef(belt);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const setBelt = useCallback((next: Belt | ((value: Belt) => Belt)) => {
    current.current = typeof next === "function" ? next(current.current) : next;
    setBeltState(current.current);
  }, []);

  const advance = useCallback((target?: number) => {
    const now = current.current;
    if (count < 2 || now.phase === "lean") return;
    const next = target ?? now.pos + 1;
    if (reduce) return setBelt({ pos: next % count, phase: "snap", cycle: now.cycle + 1 });
    timers.current.forEach(clearTimeout);
    setBelt({ ...now, phase: "lean" });
    timers.current = [setTimeout(() => {
      setBelt({ pos: next, phase: "slide", cycle: now.cycle + 1 });
      if (next >= count) timers.current.push(setTimeout(() => setBelt(value => ({ ...value, pos: value.pos - count, phase: "snap" })), SLIDE_MS + 50));
    }, LEAN_MS)];
  }, [count, reduce, setBelt]);

  useEffect(() => {
    if (paused || reduce || count < 2) return;
    const id = setInterval(() => advance(), INTERVAL);
    return () => clearInterval(id);
  }, [advance, paused, reduce, count, belt.cycle]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // Forward belts run left (new cards come in from the right); reversed belts run right.
  const sign = reverse ? 1 : -1;
  const shift = belt.phase === "lean" ? `translate3d(calc(${sign * belt.pos * 100}% + ${-sign * 16}px),0,0)` : `translate3d(${sign * belt.pos * 100}%,0,0)`;
  const transition = belt.phase === "lean" ? `transform ${LEAN_MS}ms cubic-bezier(.42,0,.58,1)`
    : belt.phase === "slide" ? `transform ${SLIDE_MS}ms cubic-bezier(.3,1.12,.42,1)` : "none";
  return { belt, advance, shift, transition, active: count ? belt.pos % count : 0, reduce };
}

function BeltRow<T>({ items, render, title, badge, label, dots = false, timer = false, reverse = false, accent }: {
  items: readonly T[];
  render: (item: T, visible: boolean) => ReactNode;
  title: string;
  badge: ReactNode;
  label: string;
  dots?: boolean;
  timer?: boolean;
  reverse?: boolean;
  accent: string;
}) {
  const [hover, setHover] = useState(false);
  const groups = pairs(items);
  const { belt, advance, shift, transition, active } = useBelt(groups.length, hover, reverse);
  const pages = groups.length > 1 ? [...groups, groups[0], groups[1] ?? groups[0]] : groups;
  const moving = groups.length > 1;

  return <section aria-labelledby={`${label}-title`} aria-roledescription="carrusel" className="flex flex-col gap-2.5"
    onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}
    onFocus={() => setHover(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setHover(false); }}>
    <div className="flex items-center justify-between gap-3">
      <h3 id={`${label}-title`} className="flex items-center gap-2 text-sm font-semibold">{badge}{title}</h3>
    </div>
    <div className="overflow-hidden">
      <div className={`${styles.track} -mr-3 flex ${reverse ? "flex-row-reverse" : ""}`} style={{ transform: shift, transition, willChange: "transform" }}>
        {pages.map((group, index) => {
          const visible = index === belt.pos;
          return <div key={index} aria-hidden={!visible} className="grid shrink-0 basis-full grid-cols-2 gap-3 pr-3">
            {group.map(item => render(item, visible))}
          </div>;
        })}
      </div>
    </div>
    {dots && moving && <>
      {timer && <span aria-hidden="true" className="block h-[3px] overflow-hidden rounded-full bg-white/10">
        <span key={belt.cycle} className={`block h-full ${belt.phase === "lean" ? styles.full : styles.bar} ${hover ? styles.paused : ""}`}
          style={{ background: accent, ["--belt-interval" as string]: `${INTERVAL}ms` }} />
      </span>}
      <div className="flex justify-center gap-1">
        {groups.map((_, index) => <button key={index} type="button" aria-label={`Ver juegos ${index * 2 + 1} y ${index * 2 + 2}`} aria-current={index === active}
          onClick={() => { if (index !== active) advance(index); }} className="grid size-7 place-items-center">
          <span className="h-1.5 rounded-full transition-[width] duration-300" style={{ width: index === active ? 20 : 6, background: index === active ? accent : "#ffffff4d" }} />
        </button>)}
      </div>
    </>}
  </section>;
}

const tint = (color: string, percent: number) => `color-mix(in srgb, ${color} ${percent}%, transparent)`;

/** `highlight` colors the new-game row (Khairo's violet in that house), `ink` is the text on it. */
export function HouseShowcase({ fresh, soon, showTimer, accent, highlight, ink, rounded }: { fresh: readonly CatalogGame[]; soon: readonly SoonPoster[]; showTimer: boolean; accent: string; highlight: string; ink: string; rounded: boolean }) {
  const corner = rounded ? "rounded-xl" : "";
  const [activeCover, toggleCover] = useActiveCover();
  if (!fresh.length && !soon.length) return null;
  return <div className="flex flex-col gap-6">
    {fresh.length > 0 && <BeltRow label="nuevos" title="Juegos nuevos" items={fresh} dots timer={showTimer} accent={highlight}
      badge={<span aria-hidden="true" className="rounded px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider" style={{ background: highlight, color: ink }}>NUEVO</span>}
      render={(game, visible) => {
        const coverId = `nuevo:${game.slug}`;
        return <article key={game.slug} className={`min-w-0 sm:flex sm:items-center sm:gap-4 sm:border sm:p-2 sm:[background:var(--new-card-bg)] ${corner}`}
          style={{ borderColor: tint(highlight, 55), ["--new-card-bg" as string]: `linear-gradient(135deg, ${tint(highlight, 16)}, transparent)` }}>
          {/* On phones the card is a cover tile, like "Destacados de la casa": tap it to show the play button. */}
          <span className={`house-game-tile relative block overflow-hidden border sm:w-1/2 sm:shrink-0 sm:border-0 ${rounded ? "rounded-xl sm:rounded-lg" : ""}`} style={{ borderColor: tint(highlight, 55) }}>
            {game.coverImage && <img src={game.coverImage} alt={game.name} className="aspect-[3/2] w-full object-cover" style={{ imageRendering: game.artStyle === "pixel" ? "pixelated" : "auto" }} loading="lazy" />}
            <span className="pointer-events-none absolute top-1.5 left-1.5 z-10 rounded px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider" style={{ background: highlight, color: ink }}>NUEVO</span>
            <span className="sm:hidden" inert={!visible}>
              <GameEntry name={game.name} slug={game.slug} runtime={game.runtime}
                cover={{ revealed: activeCover === coverId, onToggle: () => toggleCover(coverId) }} />
            </span>
          </span>
          <span className="hidden min-w-0 flex-1 flex-col gap-1.5 sm:flex" inert={!visible}>
            <strong className="truncate text-sm">{game.name}</strong>
            <GameEntry name={game.name} slug={game.slug} runtime={game.runtime} />
          </span>
        </article>;
      }} />}
    {soon.length > 0 && <BeltRow label="proximos" title="Próximamente" items={soon} reverse accent={accent}
      badge={<span aria-hidden="true" className="size-2 rounded-full" style={{ background: accent, boxShadow: `0 0 10px ${accent}` }} />}
      render={poster => <span key={poster.key} className={`house-game-tile relative block aspect-[3/2] overflow-hidden border ${corner}`} style={{ borderColor: tint(accent, 28) }}>
        <img src={poster.cover} alt="" className="absolute inset-0 size-full scale-125 object-cover blur-[12px] saturate-125" style={{ imageRendering: poster.pixel ? "pixelated" : "auto" }} loading="lazy" />
        <span className="absolute inset-0 bg-gradient-to-b from-black/15 to-black/70" />
        <span className="absolute inset-0 grid place-items-center">
          <span className="rounded-md border bg-black/85 px-2.5 py-1 text-[11px] font-extrabold tracking-[.14em]" style={{ color: accent, borderColor: tint(accent, 50) }}>PRÓXIMAMENTE</span>
        </span>
      </span>} />}
    {soon.length > 0 && <p className="sr-only">{soon.length === 1 ? "Un juego nuevo llega pronto." : `${soon.length} juegos nuevos llegan pronto.`}</p>}
  </div>;
}
