"use client";

import { useEffect, useId, useRef, useState } from "react";
import { NavIcon } from "@/components/nav-icon";
import { SkeletonLines } from "@/components/data-skeleton";
import { depositStatusLabels } from "@/lib/deposits";
import { formatChips } from "@/lib/house-chips";
import { loadAdminPlayerRequestHistory } from "@/lib/house-operations-actions";
import type { PlayerRequestFilter, PlayerRequestKind } from "@/lib/house-operations";
import { withdrawalStatusLabels } from "@/lib/withdrawals";

const dates = new Intl.DateTimeFormat("es-PY", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion",
});
const history = {
  deposit: { label: "Historial de cargas", icon: "/cargas", statuses: { ...depositStatusLabels, accepted: "Aceptada" } },
  withdrawal: { label: "Historial de retiros", icon: "/retiros", statuses: withdrawalStatusLabels },
};
const statusColors = {
  pending: "bg-slate-500/20 text-slate-200",
  reviewing: "bg-amber-500/15 text-amber-200",
  accepted: "bg-emerald-500/15 text-emerald-200",
  rejected: "bg-rose-500/15 text-rose-200",
};
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold enabled:hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:opacity-50";
type Query = { status: PlayerRequestFilter; page: number };
type Result = Awaited<ReturnType<typeof loadAdminPlayerRequestHistory>>;

export function PlayerRequestHistory({ playerId, playerName, kind, triggerClassName }: {
  playerId: string;
  playerName: string;
  kind: PlayerRequestKind;
  triggerClassName: string;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState<Query | null>(null);
  const [result, setResult] = useState<Result | undefined>(undefined);
  const { label, icon, statuses } = history[kind];

  useEffect(() => {
    if (!query) return;
    let active = true;
    void loadAdminPlayerRequestHistory(playerId, kind, query.status, query.page).then(
      (data) => { if (active) setResult(data); },
      () => { if (active) setResult(null); },
    );
    return () => { active = false; };
  }, [playerId, kind, query]);

  function load(next: Query) {
    setResult(undefined);
    setQuery(next);
  }

  return <>
    <button type="button" aria-haspopup="dialog" className={triggerClassName} onClick={() => {
      dialog.current?.showModal();
      load({ status: "all", page: 0 });
    }}>
      <NavIcon href={icon} className="size-4" />{label}
    </button>
    <dialog ref={dialog} aria-labelledby={titleId} onClose={() => setQuery(null)}
      className="fixed inset-0 m-auto max-h-[calc(100dvh_-_1.5rem)] w-[calc(100%_-_1.5rem)] max-w-2xl overflow-y-auto rounded-2xl border border-white/15 bg-[#101c35] p-5 text-white backdrop:bg-black/75">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={titleId} className="font-semibold">{label}</h3>
          <p className="mt-1 text-sm wrap-break-word text-slate-300">{playerName}</p>
        </div>
        <button type="button" className={button} onClick={() => dialog.current?.close()}>Cerrar</button>
      </header>
      {query && <div className="space-y-4">
        <label className="flex flex-wrap items-center gap-2 text-sm text-slate-200">
          Estado
          <select value={query.status} className="min-h-11 rounded-lg border border-white/15 bg-[#17223a] px-3 text-white"
            onChange={(event) => {
              const status = event.currentTarget.value as PlayerRequestFilter;
              load({ status, page: 0 });
            }}>
            <option value="all">Todos los estados</option>
            <option value="accepted">{kind === "deposit" ? "Aceptadas" : "Aceptados"}</option>
            <option value="rejected">{kind === "deposit" ? "Rechazadas" : "Rechazados"}</option>
          </select>
        </label>
        {result === undefined ? <SkeletonLines label="Cargando historial" /> : result === null ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="status" className="text-sm text-slate-300">No se pudo cargar el historial.</p>
            <button type="button" className={button} onClick={() => load({ ...query })}>Volver a intentar</button>
          </div>
        ) : result.rows.length === 0 ? (
          <p role="status" className="text-sm text-slate-300">No hay solicitudes para mostrar.</p>
        ) : (
          <ul className="divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.03]">
            {result.rows.map((row) => <li key={row.id} className="space-y-1.5 px-3 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold tabular-nums">{formatChips(row.requested_cents)} fichas</p>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusColors[row.status]}`}>{statuses[row.status]}</span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
                <span>Solicitud <time dateTime={row.created_at}>{dates.format(new Date(row.created_at))}</time></span>
                {row.reviewed_at && <span>Resolución <time dateTime={row.reviewed_at}>{dates.format(new Date(row.reviewed_at))}</time></span>}
              </div>
              {row.status === "rejected" && row.reason && <p className="whitespace-pre-wrap text-xs wrap-anywhere text-slate-200">Motivo del rechazo · {row.reason}</p>}
            </li>)}
          </ul>
        )}
        {(query.page > 0 || result?.hasMore) && <nav aria-label="Páginas del historial" className="flex flex-wrap items-center justify-between gap-2">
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
