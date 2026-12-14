"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SkeletonLines } from "@/components/data-skeleton";
import { NavIcon } from "@/components/nav-icon";
import { formatCashbackLocalDate, type PlayerCashbackPeriod, type PlayerCashbackStatus } from "@/lib/cashback";
import { loadAdminPlayerCashback } from "@/lib/cashback-actions";
import { formatChips } from "@/lib/house-chips";

const statuses: Record<PlayerCashbackStatus, { label: string; color: string }> = {
  active: { label: "En curso", color: "bg-sky-700 text-white" },
  disabled: { label: "Cashback desactivado", color: "bg-slate-600 text-white" },
  no_play: { label: "Sin apuestas", color: "bg-slate-600 text-white" },
  below_minimum: { label: "Mínimo no alcanzado", color: "bg-amber-400 text-slate-950" },
  no_loss: { label: "Sin pérdida neta", color: "bg-slate-600 text-white" },
  below_unit: { label: "Importe menor a 0,01 ficha", color: "bg-slate-600 text-white" },
  scheduled: { label: "Pendiente de habilitar", color: "bg-sky-700 text-white" },
  unverified: { label: "Cuenta sin verificar", color: "bg-amber-400 text-slate-950" },
  house_suspended: { label: "Casa suspendida", color: "bg-amber-400 text-slate-950" },
  available: { label: "Elegible · Sin reclamar", color: "bg-emerald-700 text-white" },
  claimed: { label: "Reclamado y acreditado", color: "bg-indigo-700 text-white" },
};
const dateTime = new Intl.DateTimeFormat("es-PY", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion",
});
const percentage = new Intl.NumberFormat("es-PY", { style: "percent", maximumFractionDigits: 2 });
const button = "min-h-11 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold enabled:hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:opacity-50";
type Query = { date: string; page: number };
type Result = Awaited<ReturnType<typeof loadAdminPlayerCashback>>;

function CashbackCycle({ period }: { period: PlayerCashbackPeriod }) {
  const active = period.status === "active";
  const disabled = period.status === "disabled";
  const status = statuses[period.status];
  const minimum = period.minimum_stake_cents === null ? BigInt(0) : BigInt(period.minimum_stake_cents);
  const remaining = minimum - BigInt(period.stakes_cents);
  const amounts = [
    ["Apostado", period.stakes_cents],
    ["Premios", period.prizes_cents],
    ["Pérdida neta", period.loss_cents],
    [active ? "Cashback estimado" : "Cashback del ciclo", period.amount_cents],
  ];

  return <article className="space-y-3 rounded-xl border border-white/10 bg-[#18263e] p-3">
    <header className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h4 className="text-sm font-semibold">Ciclo {period.cadence === "weekly" ? "semanal" : "mensual"}</h4>
        <p className="mt-1 text-xs text-slate-300">
          {formatCashbackLocalDate(period.period_start)} – {formatCashbackLocalDate(period.period_end)}
        </p>
      </div>
      <span className={`rounded-[5px] px-2 py-1 text-xs font-semibold ${status.color}`}>{status.label}</span>
    </header>
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {amounts.map(([label, cents]) => <div key={label} className="min-w-0 rounded-lg bg-[#101c35] p-2">
        <dt className="text-xs text-slate-300">{label}</dt>
        <dd className="mt-1 text-sm font-semibold wrap-anywhere tabular-nums">{formatChips(BigInt(cents))} fichas</dd>
      </div>)}
    </dl>
    {!disabled && <div className="space-y-1 text-xs text-slate-300">
      <p>{percentage.format(period.rate_bps / 10000)} sobre la pérdida neta · {minimum > 0 ? `Mínimo apostado de ${formatChips(minimum)} fichas` : "Sin mínimo apostado"}</p>
      {active && minimum > 0 && <p>{remaining > 0 ? `Faltan ${formatChips(remaining)} fichas apostadas para alcanzar el mínimo.` : "Mínimo apostado alcanzado."}</p>}
      {period.claimed_at ? <p>Acreditado el <time dateTime={period.claimed_at}>{dateTime.format(new Date(period.claimed_at))}</time></p>
        : (active || period.status === "scheduled" || period.status === "available") &&
          <p>{period.status === "available" ? "Disponible desde" : "Hora prevista de reclamo"} {formatCashbackLocalDate(period.release_at)}</p>}
    </div>}
  </article>;
}

export function PlayerCashbackHistory({ playerId, playerName, triggerClassName }: {
  playerId: string;
  playerName: string;
  triggerClassName: string;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState<Query | null>(null);
  const [result, setResult] = useState<Result | undefined>();

  useEffect(() => {
    if (!query) return;
    let active = true;
    void loadAdminPlayerCashback(playerId, query.date, query.page).then(
      (data) => { if (active) setResult(data); },
      () => { if (active) setResult(null); },
    );
    return () => { active = false; };
  }, [playerId, query]);

  function load(next: Query) {
    setResult(undefined);
    setQuery(next);
  }

  const activePeriod = result?.rows.find((row) => row.is_current);
  const showActive = query?.page === 0 && !query.date;
  const history = showActive ? result?.rows.filter((row) => !row.is_current) : result?.rows;

  return <>
    <button type="button" aria-haspopup="dialog" className={triggerClassName} onClick={() => {
      dialog.current?.showModal();
      load({ date: "", page: 0 });
    }}>
      <NavIcon href="/cashback" className="size-4" />Historial de cashback
    </button>
    <dialog ref={dialog} aria-labelledby={title} onClose={() => setQuery(null)}
      className="fixed inset-0 m-auto max-h-[calc(100dvh_-_1.5rem)] w-[calc(100%_-_1.5rem)] max-w-3xl overflow-y-auto rounded-2xl border border-white/15 bg-[#101c35] p-5 text-white backdrop:bg-black/75">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={title} className="font-semibold">Historial de cashback</h3>
          <p className="mt-1 text-sm wrap-break-word text-slate-300">{playerName}</p>
        </div>
        <button type="button" className={button} onClick={() => dialog.current?.close()}>Cerrar</button>
      </header>
      {query && <div className="space-y-4">
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm text-slate-200">Buscar ciclo por fecha
            <input type="date" value={query.date} onChange={(event) => load({ date: event.currentTarget.value, page: 0 })}
              className="min-h-11 rounded-lg border border-white/15 bg-[#17223a] px-3 text-white [color-scheme:dark]" />
          </label>
          {query.date && <button type="button" className={button} onClick={() => load({ date: "", page: 0 })}>Ver todos</button>}
        </div>
        {result === undefined ? <SkeletonLines label="Cargando historial de cashback" /> : result === null ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="status" className="text-sm text-slate-300">No se pudo cargar el historial de cashback.</p>
            <button type="button" className={button} onClick={() => load({ ...query })}>Volver a intentar</button>
          </div>
        ) : <>
          {showActive && <section className="space-y-2" aria-label="Seguimiento del ciclo actual">
            <h3 className="text-sm font-semibold">Ciclo actual</h3>
            {activePeriod ? <CashbackCycle period={activePeriod} />
              : <p className="text-sm text-slate-300">No hay un ciclo de cashback activo.</p>}
          </section>}
          <section className="space-y-2" aria-label={query.date ? "Resultados por fecha" : "Ciclos anteriores"}>
            <h3 className="text-sm font-semibold">{query.date ? "Ciclos de la fecha" : "Historial de ciclos"}</h3>
            {history?.length ? history.map((period) => <CashbackCycle key={`${period.rule_id}/${period.period_start}`} period={period} />)
              : <p role="status" className="text-sm text-slate-300">{query.date ? "No hay un ciclo registrado para esta fecha." : "Todavía no hay ciclos anteriores registrados."}</p>}
          </section>
        </>}
        {(query.page > 0 || result?.hasMore) && <nav aria-label="Páginas del historial de cashback" className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className={button} disabled={query.page === 0 || result === undefined}
            onClick={() => load({ ...query, page: query.page - 1 })}>Anterior</button>
          <span className="text-xs text-slate-300">Página {query.page + 1}</span>
          <button type="button" className={button} disabled={!result?.hasMore}
            onClick={() => load({ ...query, page: query.page + 1 })}>Siguiente</button>
        </nav>}
      </div>}
    </dialog>
  </>;
}
