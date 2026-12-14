"use client";

import { useEffect, useId, useState } from "react";
import { SkeletonLines } from "@/components/data-skeleton";
import { NavIcon } from "@/components/nav-icon";
import { formatChips } from "@/lib/house-chips";
import { loadAdminPlayerStatistics } from "@/lib/house-operations-actions";
import type { PlayerPlayHour } from "@/lib/player-statistics";

const shortDay = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeZone: "UTC" });
const number = new Intl.NumberFormat("es-PY");
const hourLabel = (hour: number) => String(hour).padStart(2, "0");
const hourRange = (hour: number) => `${hourLabel(hour)}:00–${hourLabel((hour + 1) % 24)}:00`;
const dateLabel = (day: string) => shortDay.format(new Date(`${day}T00:00:00Z`));
const daysLabel = (days: number) => `${number.format(days)} ${days === 1 ? "día" : "días"}`;

function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  if (minutes === 0) return seconds > 0 ? "< 1 min" : "0 min";
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours === 0 ? `${minutes} min` : `${number.format(hours)} h${remainder ? ` ${remainder} min` : ""}`;
}

function PlayHours({ hours }: { hours: PlayerPlayHour[] }) {
  const title = useId();
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const peak = hours.reduce<PlayerPlayHour | null>((best, row) => {
    if (row.rounds === 0 && row.seconds === 0) return best;
    if (!best || row.seconds > best.seconds || (row.seconds === best.seconds && row.rounds > best.rounds)) return row;
    return best;
  }, null);
  const selected = hours.find((row) => row.hour === selectedHour) ?? peak;

  return <section aria-labelledby={title} className="space-y-2 border-t border-white/10 pt-3">
    <header className="flex flex-wrap items-baseline justify-between gap-1">
      <h4 id={title} className="text-sm font-semibold">Horas de juego</h4>
      <p className="text-xs text-slate-300">Últimos 30 días · Hora de Paraguay</p>
    </header>
    {peak && selected ? <>
      <p className="text-xs text-slate-300">Hora pico <strong className="text-white">{hourRange(peak.hour)}</strong></p>
      <div role="group" aria-label="Tiempo de juego estimado por hora"
        className="grid h-24 grid-cols-[repeat(24,minmax(0,1fr))] items-stretch gap-0.5 rounded-lg border border-white/10 bg-[#17223a] p-2">
        {hours.map((row) => {
          const active = row.hour === selected.hour;
          const height = row.seconds === 0 ? 0 : Math.max(3, (row.seconds / peak.seconds) * 100);
          const label = `${hourRange(row.hour)} · ${duration(row.seconds)} · ${number.format(row.rounds)} ${row.rounds === 1 ? "partida" : "partidas"}`;
          return <button key={row.hour} type="button" title={label} aria-label={label} aria-pressed={active}
            data-hour={row.hour} tabIndex={active ? 0 : -1}
            onClick={() => setSelectedHour(row.hour)} onFocus={() => setSelectedHour(row.hour)}
            onKeyDown={(event) => {
              const shortcuts: Partial<Record<string, number>> = {
                ArrowLeft: (row.hour + 23) % 24, ArrowRight: (row.hour + 1) % 24, Home: 0, End: 23,
              };
              const next = shortcuts[event.key];
              if (next === undefined) return;
              event.preventDefault();
              event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-hour="${next}"]`)?.focus();
            }}
            className={`relative flex min-w-0 items-end rounded-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-300 ${active ? "bg-indigo-400/20" : "hover:bg-white/10"}`}>
            <span aria-hidden="true" style={{ height: `${height}%` }}
              className={`w-full rounded-t-sm ${active ? "bg-sky-300" : "bg-indigo-400"}`} />
          </button>;
        })}
      </div>
      <div aria-hidden="true" className="flex justify-between px-1 text-[10px] tabular-nums text-slate-400">
        {[0, 4, 8, 12, 16, 20, 23].map((hour) => <span key={hour}>{hourLabel(hour)} h</span>)}
      </div>
      <p className="text-xs tabular-nums text-slate-200" aria-live="polite">
        {hourRange(selected.hour)} · {duration(selected.seconds)} estimados · {number.format(selected.rounds)} {selected.rounds === 1 ? "partida" : "partidas"}
      </p>
      <p className="text-xs text-slate-400">El tiempo se estima agrupando partidas separadas por hasta 5 minutos.</p>
    </> : <p className="text-xs text-slate-300">No hay partidas registradas en los últimos 30 días.</p>}
  </section>;
}

export function PlayerStatisticsCard({ playerId, balanceCents }: { playerId: string; balanceCents: number }) {
  const title = useId();
  const [stats, setStats] = useState<Awaited<ReturnType<typeof loadAdminPlayerStatistics>>>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void loadAdminPlayerStatistics(playerId).then(
      (response) => { if (active) setStats(response); },
      () => { if (active) setStats(null); },
    );
    return () => { active = false; };
  }, [playerId, attempt]);

  const deposited = BigInt(stats?.depositedCents ?? 0);
  const withdrawn = BigInt(stats?.withdrawnCents ?? 0);
  const net = withdrawn - deposited;
  const houseNet = stats?.houseGameNetCents == null ? null : BigInt(stats.houseGameNetCents);
  const amounts = [
    { label: "Saldo total", cents: BigInt(balanceCents) },
    { label: "Cargas acreditadas", cents: deposited },
    { label: "Total retirado", cents: withdrawn },
    { label: "Retirado menos cargado", cents: net, signed: true },
  ];

  return <section aria-labelledby={title} className="space-y-4 rounded-lg border border-white/5 bg-[#202c44] p-4">
    <h3 id={title} className="flex items-center gap-2 text-sm font-semibold"><NavIcon href="/historial" />Estadísticas del jugador</h3>
    {stats === undefined ? <SkeletonLines label="Cargando estadísticas" lines={4} /> : stats === null ? (
      <div className="flex flex-wrap items-center gap-3">
        <p role="status" className="text-xs text-slate-300">No se pudieron cargar las estadísticas.</p>
        <button type="button" className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold hover:bg-white/10"
          onClick={() => { setStats(undefined); setAttempt((value) => value + 1); }}>Volver a intentar</button>
      </div>
    ) : <>
      <dl className="grid grid-cols-2 gap-2">
        {amounts.map(({ label, cents, signed }) => <div key={label} className="min-w-0 rounded-lg border border-white/10 bg-[#17223a] p-2.5">
          <dt className="text-xs text-slate-300">{label}</dt>
          <dd className={`mt-1 text-sm font-semibold wrap-anywhere tabular-nums ${signed && cents !== BigInt(0) ? cents > 0 ? "text-[#22d66a]" : "text-[#ff555f]" : ""}`}>
            {signed && cents > 0 ? "+" : ""}{formatChips(cents)} <span className="text-xs font-normal text-slate-300">fichas</span>
          </dd>
        </div>)}
        <div className="col-span-2 min-w-0 rounded-lg border border-white/10 bg-[#17223a] p-2.5">
          <dt className="text-xs text-slate-300">Resultado de juego para la casa</dt>
          <dd className={`mt-1 text-sm font-semibold wrap-anywhere tabular-nums ${houseNet === null || houseNet === BigInt(0) ? "" : houseNet > 0 ? "text-[#22d66a]" : "text-[#ff555f]"}`}>
            {houseNet === null ? "Sin datos" : <>
              {houseNet > 0 ? "+" : ""}{formatChips(houseNet)} <span className="text-xs font-normal text-slate-300">fichas</span>
            </>}
          </dd>
          <dd className="mt-1 text-xs text-slate-400">Apuestas menos premios de las partidas liquidadas.</dd>
        </div>
      </dl>
      <div className="space-y-2 border-t border-white/10 pt-3">
        <h4 className="text-sm font-semibold">Rachas de actividad</h4>
        <dl className="grid grid-cols-2 gap-2 text-xs text-slate-300">
          <div>
            <dt>Racha actual</dt>
            <dd className="mt-0.5 text-sm font-semibold text-white">{daysLabel(stats.currentStreak)}</dd>
          </div>
          <div>
            <dt>Mejor racha</dt>
            <dd className="mt-0.5 text-sm font-semibold text-white">{daysLabel(stats.bestStreak?.days ?? 0)}</dd>
            {stats.bestStreak && <dd className="mt-0.5 tabular-nums">{dateLabel(stats.bestStreak.start)} – {dateLabel(stats.bestStreak.end)}</dd>}
          </div>
        </dl>
        <p className="text-xs text-slate-400">La racha cuenta días consecutivos con una visita a la casa o una partida registrada.</p>
      </div>
      <PlayHours hours={stats.hours} />
    </>}
  </section>;
}
