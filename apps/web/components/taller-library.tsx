"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { familyLabels, tallerRows, type TallerFamily, type TallerRow } from "@/lib/taller-library";
import type { CatalogState, TallerGameState } from "@/lib/taller-data";

type Tab = "slots" | "ruletas" | "otros";
type Status = "all" | "published" | "draft" | "retired";
const PAGE = 20;
const statusText: Record<Exclude<Status, "all">, string> = { published: "En catálogo", draft: "En taller", retired: "Retirado" };
const statusDot: Record<Exclude<Status, "all">, string> = { published: "bg-emerald-300", draft: "bg-amber-300", retired: "bg-zinc-400" };
const statusColor: Record<Exclude<Status, "all">, string> = { published: "text-emerald-200", draft: "text-amber-200", retired: "text-zinc-300" };
const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const chip = (on: boolean) => `min-h-9 rounded-full border px-3 text-xs ${on ? "border-violet-400 bg-violet-500/20 text-white" : "border-white/15 text-[#e4dcf5] hover:bg-white/5"}`;
const percent = (bps: number) => `${(bps / 100).toFixed(2).replace(".", ",")}%`;

function stateOf(states: Record<string, TallerGameState>, slug: string): Exclude<Status, "all"> {
  const status: CatalogState = states[slug]?.status ?? null;
  return status === "published" ? "published" : status === "retired" ? "retired" : "draft";
}

export function TallerLibrary({ states, roulette, others, initialTab = "slots" }: {
  states: Record<string, TallerGameState>; roulette: ReactNode; others: ReactNode; initialTab?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [family, setFamily] = useState<TallerFamily | "all">("all");
  const [edition, setEdition] = useState<"all" | "I" | "II" | "III" | "3-4-3">("all");
  const [status, setStatus] = useState<Status>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const editions = tallerRows.reduce((sum, row) => sum + row.editions.length, 0);
  const search = normalize(query);
  const rows = tallerRows.filter(row => (family === "all" || row.family === family)
    && (edition === "all" || row.editions.some(item => item.label.startsWith(`${edition} ·`)))
    && (status === "all" || row.editions.some(item => stateOf(states, item.slug) === status))
    && (!search || normalize(`${row.name} ${row.editions.map(item => item.slug).join(" ")}`).includes(search)));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const current = Math.min(page, pages);
  const shown = rows.slice((current - 1) * PAGE, current * PAGE);
  const filter = (apply: () => void) => { apply(); setPage(1); };
  const tabs: [Tab, string, string][] = [["slots", "Slots", String(editions)], ["ruletas", "Ruletas", ""], ["otros", "Otros juegos", ""]];

  return <div className="flex flex-col gap-5">
    <div role="tablist" aria-label="Tipo de juego" className="flex flex-wrap gap-1 border-b border-[#2c263b]">
      {tabs.map(([id, label, count]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
        className={`min-h-11 border-b-2 px-4 text-sm font-semibold ${tab === id ? "border-violet-400 text-white" : "border-transparent text-[#b9b3c9] hover:text-white"}`}>
        {label}{count && <span className="ml-1.5 font-medium text-[#a5a0b9]">{count}</span>}
      </button>)}
    </div>

    {tab === "slots" && <>
      <section aria-label="Filtros" className="flex flex-wrap items-end gap-4">
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-xs text-[#a5a0b9]">Familia</legend>
          <div className="flex flex-wrap gap-1.5">
            {(["all", "jokers", "themes", "special"] as const).map(id => <button key={id} type="button" aria-pressed={family === id} onClick={() => filter(() => setFamily(id))} className={chip(family === id)}>
              {id === "all" ? "Todas" : familyLabels[id]} <span className="text-[#b9b3c9]">{id === "all" ? tallerRows.length : tallerRows.filter(row => row.family === id).length}</span>
            </button>)}
          </div>
        </fieldset>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-xs text-[#a5a0b9]">Edición</legend>
          <div className="flex flex-wrap gap-1.5">
            {([["all", "Todas"], ["I", "I · 3×3"], ["II", "II · 5×3"], ["III", "III · 5×5"], ["3-4-3", "3-4-3"]] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={edition === id} onClick={() => filter(() => setEdition(id))} className={chip(edition === id)}>{label}</button>)}
          </div>
        </fieldset>
        <label className="flex flex-col gap-1.5 text-xs text-[#a5a0b9]">Estado
          <select value={status} onChange={event => filter(() => setStatus(event.target.value as Status))} className="min-h-9 rounded-lg border border-white/15 bg-[#1d1b28] px-3 text-sm text-white">
            <option value="all">Todos</option><option value="draft">En taller</option><option value="published">En catálogo</option><option value="retired">Retirado</option>
          </select>
        </label>
        <label className="flex min-w-[220px] flex-1 flex-col gap-1.5 text-xs text-[#a5a0b9]">Buscar
          <input type="search" value={query} onChange={event => filter(() => setQuery(event.target.value))} placeholder="Nombre del juego…" className="min-h-9 rounded-lg border border-white/15 bg-[#1d1b28] px-3 text-sm text-white" />
        </label>
      </section>

      <section aria-label="Juegos" className="overflow-hidden rounded-2xl border border-[#2c263b] bg-[#191823]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-[#1d1b28] text-xs text-[#a5a0b9]">
              <tr>
                <th scope="col" className="w-[30%] px-4 py-2.5 text-left font-semibold">Juego</th>
                <th scope="col" className="w-[24%] px-3 py-2.5 text-left font-semibold">Ediciones</th>
                <th scope="col" className="w-[14%] px-3 py-2.5 text-left font-semibold">Estado</th>
                <th scope="col" className="w-[10%] px-3 py-2.5 text-right font-semibold">RTP</th>
                <th scope="col" className="w-[14%] px-3 py-2.5 text-left font-semibold">Probabilidades</th>
                <th scope="col" className="w-[8%] px-4 py-2.5"><span className="sr-only">Abrir</span></th>
              </tr>
            </thead>
            <tbody>{shown.map(row => <LibraryRow key={row.key} row={row} states={states} />)}</tbody>
          </table>
        </div>
        {!rows.length && <p className="p-6 text-center text-sm text-[#b9b3c9]">No hay juegos con esos filtros.</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#2c263b] px-4 py-3 text-xs text-[#b9b3c9]">
          <span>{rows.length ? `${(current - 1) * PAGE + 1}–${(current - 1) * PAGE + shown.length} de ${rows.length} juegos` : "0 juegos"}</span>
          <span className="flex items-center gap-2">
            <button type="button" disabled={current === 1} onClick={() => setPage(current - 1)} className="min-h-9 rounded-lg border border-white/15 px-3 disabled:opacity-40">Anterior</button>
            <span>Página {current} de {pages}</span>
            <button type="button" disabled={current === pages} onClick={() => setPage(current + 1)} className="min-h-9 rounded-lg border border-white/15 px-3 disabled:opacity-40">Siguiente</button>
          </span>
        </div>
      </section>
    </>}
    {tab === "ruletas" && roulette}
    {tab === "otros" && others}
  </div>;
}

function LibraryRow({ row, states }: { row: TallerRow; states: Record<string, TallerGameState> }) {
  const editionStates = row.editions.map(item => stateOf(states, item.slug));
  const published = editionStates.filter(item => item === "published").length;
  const summary = editionStates.every(item => item === editionStates[0]) ? statusText[editionStates[0]] : `${published} de ${row.editions.length} en catálogo`;
  const tone = editionStates.every(item => item === editionStates[0]) ? editionStates[0] : "published";
  const rtps = [...new Set(row.editions.map(item => states[item.slug]?.rtpBps ?? 9600))].sort((a, b) => a - b);
  const tables = row.editions.filter(item => states[item.slug]?.oddsVersion);
  const odds = !tables.length ? "Tabla original"
    : row.editions.length === 1 ? `Tabla v${states[row.editions[0].slug]!.oddsVersion}` : `${tables.length} de ${row.editions.length} con tabla propia`;
  return <tr className="border-t border-[#2c263b]">
    <th scope="row" className="px-4 py-2.5 text-left font-medium">
      <span className="flex items-center gap-3">
        <img src={row.cover} alt="" loading="lazy" className="size-11 shrink-0 rounded-lg bg-black/30 object-cover" />
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold" style={{ color: row.accent }}>{row.name}</span>
          <span className="text-xs text-[#a5a0b9]">{row.detail}</span>
        </span>
      </span>
    </th>
    <td className="px-3 py-2.5">
      <span className="flex flex-wrap gap-1">{row.editions.map((item, index) => <Link key={item.slug} href={`/juegos/slot/${item.slug}`}
        className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-[#2a2638] px-2 text-xs text-[#e4dcf5] hover:bg-[#3a3350]">
        <span aria-hidden="true" className={`size-1.5 rounded-full ${statusDot[editionStates[index]]}`} />{item.label}
        <span className="sr-only">, {statusText[editionStates[index]]}</span>
      </Link>)}</span>
    </td>
    <td className="px-3 py-2.5"><span className={`inline-flex items-center gap-1.5 text-xs ${statusColor[tone]}`}><span aria-hidden="true" className={`size-2 rounded-full ${statusDot[tone]}`} />{summary}</span></td>
    <td className="px-3 py-2.5 text-right tabular-nums">{rtps.length === 1 ? percent(rtps[0]) : `${percent(rtps[0])} – ${percent(rtps.at(-1)!)}`}</td>
    <td className="px-3 py-2.5 text-xs text-[#b9b3c9]">{odds}</td>
    <td className="px-4 py-2.5 text-right"><Link href={`/juegos/slot/${row.editions[0].slug}`} aria-label={`Abrir ${row.name}`}
      className="inline-flex min-h-9 items-center rounded-lg bg-[#2a2638] px-3.5 text-xs font-semibold text-white hover:bg-[#3a3350]">Abrir</Link></td>
  </tr>;
}
