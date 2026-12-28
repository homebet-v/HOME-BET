"use client";

import Link from "next/link";
import { useState } from "react";
import { chipStatuses } from "@/components/home-chip-accounts";
import type { HomeCasinoRow } from "@/lib/home-casinos";
import { formatChips as chips, lowHouseChipsCents } from "@/lib/house-chips";

type Filter = "all" | "active" | "suspended" | "low";
const filters: [Filter, string][] = [["all", "Todos"], ["active", "Activos"], ["suspended", "Suspendidos"], ["low", "Con poco saldo"]];
const card = "flex min-w-0 flex-[1_1_200px] flex-col gap-1 rounded-2xl border bg-[#191823] p-4";
const zero = BigInt(0);
const needsChips = (row: HomeCasinoRow) => row.chipStatus === "low" || row.chipStatus === "empty";
const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function HomeCasinoList({ rows }: { rows: HomeCasinoRow[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const term = normalize(search.trim());
  const visible = rows.filter(row => (filter === "all" || (filter === "low" ? needsChips(row) : row.status === filter)) &&
    (!term || normalize(`${row.name} ${row.slug} ${row.casa} ${row.panel}`).includes(term)));
  const active = rows.filter(row => row.status === "active").length;
  const low = rows.filter(needsChips).length;
  const sum = (pick: (row: HomeCasinoRow) => number) => chips(rows.reduce((total, row) => total + BigInt(pick(row)), zero));
  const count = (id: Filter) => id === "all" ? rows.length : id === "low" ? low : rows.filter(row => row.status === id).length;

  return <div className="flex flex-col gap-5">
    <section aria-label="Totales" className="flex flex-wrap gap-3">
      <div className={`${card} border-[#2c263b]`}><span className="text-xs text-[#a5a0b9]">Casinos activos</span><strong className="text-[28px] leading-tight tabular-nums">{active}</strong><span className="text-xs text-[#b9b3c9]">{rows.length - active} suspendidos</span></div>
      <div className={`${card} border-[#2c263b]`}><span className="text-xs text-[#a5a0b9]">Fichas disponibles en las casas</span><strong className="text-[28px] leading-tight break-words tabular-nums">{sum(row => row.availableCents)}</strong><span className="text-xs text-[#b9b3c9]">para repartir a jugadores</span></div>
      <div className={`${card} border-[#2c263b]`}><span className="text-xs text-[#a5a0b9]">Fichas en jugadores</span><strong className="text-[28px] leading-tight break-words tabular-nums">{sum(row => row.playerCents)}</strong><span className="text-xs text-[#b9b3c9]">saldo de todas las casas</span></div>
      <div className={`${card} ${low ? "border-amber-300/35" : "border-[#2c263b]"}`}><span className="text-xs text-[#a5a0b9]">Con poco saldo</span><strong className={`text-[28px] leading-tight tabular-nums ${low ? "text-amber-200" : ""}`}>{low}</strong><span className="text-xs text-[#b9b3c9]">activas con menos de {chips(lowHouseChipsCents)} fichas</span></div>
    </section>

    <section aria-label="Filtros" className="flex flex-wrap items-end gap-3">
      <div className="flex flex-wrap gap-1.5">
        {filters.map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}
          className={`min-h-9 rounded-full border px-3 text-[13px] ${filter === id ? "border-violet-400 bg-violet-500/20 text-white" : "border-[#3a3350] text-[#e4dcf5] hover:bg-white/5"}`}>{label} <span className="text-[#b9b3c9]">{count(id)}</span></button>)}
      </div>
      <label className="flex min-w-0 flex-[1_1_240px] flex-col gap-1.5 text-xs text-[#a5a0b9]">Buscar
        <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nombre o dominio…"
          className="min-h-9 rounded-lg border border-[#3a3350] bg-[#1d1b28] px-3 text-[13px] text-white" />
      </label>
    </section>

    <section aria-label="Lista de casinos" className="overflow-hidden rounded-2xl border border-[#2c263b] bg-[#191823]">
      <p aria-live="polite" className="sr-only">{visible.length} de {rows.length} casinos</p>
      {visible.length ? <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-left text-sm">
          <caption className="sr-only">Casinos con sus dominios, estado y fichas</caption>
          <thead className="bg-[#1d1b28] text-xs text-[#a5a0b9]">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-semibold">Casino</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">Dominios</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">Estado</th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold">Disponible</th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold">En jugadores</th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold">Juegos</th>
              <th scope="col" className="px-4 py-2.5"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#2c263b]">
            {visible.map(row => <tr key={row.id}>
              <th scope="row" className="px-4 py-3 font-normal">
                <span className="flex flex-col gap-0.5"><span className="font-semibold">{row.name}</span><span className="text-xs text-[#a5a0b9]">{row.slug}</span></span>
              </th>
              <td className="px-3 py-3 text-[13px]">
                <span className="flex flex-col gap-1">
                  <span className="flex gap-2"><span className="w-16 shrink-0 text-[11px] text-[#a5a0b9]">Jugadores</span><a href={row.casaUrl} className="text-violet-200 hover:text-white">{row.casa}</a></span>
                  <span className="flex gap-2"><span className="w-16 shrink-0 text-[11px] text-[#a5a0b9]">Panel</span><a href={row.panelUrl} className="text-violet-200 hover:text-white">{row.panel}</a></span>
                </span>
              </td>
              <td className="px-3 py-3">
                <span className={`inline-flex items-center gap-1.5 text-[13px] ${row.status === "active" ? "text-emerald-300" : "text-[#b9b3c9]"}`}>
                  <span aria-hidden="true" className={`size-2 rounded-full ${row.status === "active" ? "bg-emerald-300" : "bg-[#8d87a0]"}`} />{row.status === "active" ? "Activa" : "Suspendida"}
                </span>
                {needsChips(row) && <span className={`block text-xs ${chipStatuses[row.chipStatus].style}`}>{chipStatuses[row.chipStatus].label}</span>}
              </td>
              <td className={`px-3 py-3 text-right tabular-nums ${needsChips(row) ? "text-amber-200" : ""}`}>{chips(row.availableCents)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{chips(row.playerCents)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{row.games}</td>
              <td className="px-4 py-3 text-right">
                <span className="inline-flex gap-1.5">
                  <Link href={`/casas/${row.slug}?pestana=fichas`} aria-label={`Fichas de ${row.name}`} className="inline-flex min-h-9 items-center rounded-lg border border-[#3a3350] px-3 text-[13px] hover:bg-white/5">Fichas</Link>
                  <Link href={`/casas/${row.slug}`} aria-label={`Abrir ${row.name}`} className="inline-flex min-h-9 items-center rounded-lg bg-[#2a2638] px-3.5 text-[13px] font-semibold hover:bg-[#363049]">Abrir</Link>
                </span>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div> : <p className="p-6 text-center text-sm text-[#b9b3c9]">{rows.length ? "No hay casinos con esos filtros." : "Todavía no hay casinos. Creá el primero."}</p>}
    </section>
  </div>;
}
