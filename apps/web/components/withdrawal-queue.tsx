"use client";

import { useEffect, useState } from "react";
import { SkeletonLines } from "@/components/data-skeleton";
import { WithdrawalReviewDetail } from "@/components/withdrawal-review-detail";
import { formatChips } from "@/lib/house-chips";
import { loadHouseWithdrawalQueue } from "@/lib/house-operations-actions";
import { withdrawalReviewStatusLabels, type WithdrawalQueueFilter, type WithdrawalStatus } from "@/lib/withdrawals";

const date = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion" });
const unpaid = "bg-[#facc15] text-slate-950";
const statusColors: Record<WithdrawalStatus, string> = {
  pending: unpaid, reviewing: unpaid, accepted: "bg-[#008a43] text-white", rejected: "bg-[#dc2626] text-white",
};
const control = "min-h-9 rounded-md border border-white/10 bg-[#293654] px-2 text-xs text-white focus-visible:outline-2 focus-visible:outline-sky-300";
const button = "min-h-9 rounded-md border border-white/15 px-3 py-1.5 text-xs font-semibold enabled:hover:bg-white/5 disabled:opacity-40";
type Query = { filter: WithdrawalQueueFilter; search: string; page: number };
type Page = Awaited<ReturnType<typeof loadHouseWithdrawalQueue>>;

const initialQuery: Query = { filter: "all", search: "", page: 0 };

export function WithdrawalQueue({ initial }: { initial: Page }) {
  const [query, setQuery] = useState<Query>(initialQuery);
  const [search, setSearch] = useState("");
  const [loadedResult, setResult] = useState<Page | undefined>();
  const result = query === initialQuery ? initial : loadedResult;
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (query === initialQuery) return;
    let active = true;
    void loadHouseWithdrawalQueue(query.filter, query.search, query.page).then(
      (data) => { if (active) setResult(data); },
      () => { if (active) setResult(null); },
    );
    return () => { active = false; };
  }, [query]);

  function load(next: Query) {
    setResult(undefined);
    setQuery(next);
  }

  return <section className="space-y-4" data-screen="admin-retiros">
    <h1 className="text-xl font-semibold">Retiros</h1>
    {notice && <p role="status" className="rounded-lg border border-emerald-700 bg-[#103224] p-3 text-sm text-emerald-100">{notice}</p>}
    <div className="house-admin-card overflow-hidden rounded-xl border border-white/10 bg-[#171f31] p-2">
      <div className="mb-2 flex flex-wrap items-center gap-2 rounded-md bg-[#202c44] p-2">
        <label>
          <span className="sr-only">Estado del retiro</span>
          <select className={control} value={query.filter}
            onChange={(event) => load({ ...query, filter: event.currentTarget.value as WithdrawalQueueFilter, page: 0 })}>
            <option value="unpaid">No pagados</option>
            <option value="accepted">Pagados</option>
            <option value="rejected">Rechazados</option>
            <option value="all">Todos</option>
          </select>
        </label>
        <form role="search" className="flex min-w-0 flex-1 basis-full gap-2 sm:max-w-sm sm:basis-auto" onSubmit={(event) => {
          event.preventDefault();
          load({ ...query, search: search.trim(), page: 0 });
        }}>
          <input type="search" value={search} onChange={(event) => {
            const value = event.currentTarget.value;
            setSearch(value);
            if (!value && query.search) load({ ...query, search: "", page: 0 });
          }} aria-label="Buscar retiro por CI, nombre o número de pedido" placeholder="CI, nombre o n.º de pedido" maxLength={100}
            className={`${control} min-w-0 flex-1`} />
          <button type="submit" className={button}>Buscar</button>
        </form>
      </div>
      {result === undefined ? <div className="p-3"><SkeletonLines label="Cargando retiros" lines={4} /></div>
        : result === null ? <div className="flex flex-wrap items-center gap-2 p-3">
          <p role="status" className="text-sm text-slate-300">No se pudieron cargar los retiros.</p>
          <button type="button" className={button} onClick={() => load({ ...query })}>Volver a intentar</button>
        </div>
        : result.rows.length === 0 ? <p role="status" className="py-8 text-center text-sm text-slate-300">No hay retiros con esos filtros.</p>
        : <ul aria-label="Solicitudes de retiro" className="overflow-hidden rounded-lg border border-white/5 divide-y divide-white/[0.06]">
          {result.rows.map((row) => {
            const name = row.player_name?.trim() || "Jugador";
            const amount = formatChips(row.requested_cents);
            return <li key={row.id} className="odd:bg-[#26324b] even:bg-[#1d273b]">
              <button type="button" aria-haspopup="dialog" onClick={() => { setNotice(""); setSelected(row.id); }}
                aria-label={`Abrir retiro de ${name}, ${amount} fichas, ${withdrawalReviewStatusLabels[row.status]}`}
                className="group grid w-full grid-cols-[32px_minmax(0,1fr)_auto_12px] items-center gap-x-2.5 px-3 py-2.5 text-left hover:bg-sky-400/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-300">
                <span aria-hidden="true" className="grid size-8 place-items-center rounded-full border border-sky-300/20 bg-sky-400/10 text-xs font-semibold text-sky-200">{name.charAt(0).toUpperCase()}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-slate-100">{name}</span>
                  <span className="block truncate text-[11px] text-slate-300">
                    {row.request_number && `#${row.request_number} · `}{date.format(new Date(row.created_at))}{row.player_ci && ` · CI ${row.player_ci}`}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-sm font-bold tabular-nums">{amount} <span className="hidden text-[10px] font-normal text-slate-300 sm:inline">fichas</span></span>
                  <span className={`mt-0.5 inline-block rounded px-2 py-1 text-[10px] font-semibold ${statusColors[row.status]}`}>{withdrawalReviewStatusLabels[row.status]}</span>
                </span>
                <span aria-hidden="true" className="text-lg text-slate-400 group-hover:text-sky-300">›</span>
              </button>
            </li>;
          })}
        </ul>}
      {(query.page > 0 || result?.hasMore) && <nav aria-label="Páginas de retiros"
        className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
        <button type="button" className={button} disabled={!query.page || result === undefined}
          onClick={() => load({ ...query, page: query.page - 1 })}>Anterior</button>
        <span className="text-xs text-slate-300">Página {query.page + 1}</span>
        <button type="button" className={button} disabled={!result?.hasMore}
          onClick={() => load({ ...query, page: query.page + 1 })}>Siguiente</button>
      </nav>}
    </div>
    {selected && <WithdrawalReviewDetail key={selected} id={selected} onBack={() => setSelected(null)}
      onResolved={(message) => {
        setSelected(null);
        setNotice(message);
        load({ ...query, page: result?.rows.length === 1 && query.page > 0 ? query.page - 1 : query.page });
      }} />}
  </section>;
}
