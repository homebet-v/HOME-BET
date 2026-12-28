"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { SkeletonLines } from "@/components/data-skeleton";
import { assignHouseChips, houseChipAssignments } from "@/lib/house-chip-actions";
import { formatChips as chips, houseChipStatus, lowHouseChipsCents as lowBalance, parseHouseChipAssignment } from "@/lib/house-chips";
import type { HomeChipAccount } from "@/lib/platform";

const format = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion" });
const zero = BigInt(0);
const field = "w-full min-w-0 rounded-lg border border-[#423650] bg-[#211a2e] px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-violet-400";
const button = "inline-flex min-h-9 items-center justify-center rounded-lg border border-[#56406d] px-3 py-1.5 text-xs font-semibold text-violet-100 hover:bg-violet-400/15 focus-visible:outline-2 focus-visible:outline-violet-400 disabled:opacity-50";
export const chipStatuses = {
  empty: { label: "Sin fichas", style: "text-rose-300" },
  low: { label: "Saldo bajo", style: "text-amber-200" },
  ready: { label: "Suficiente", style: "text-emerald-300" },
  suspended: { label: "Suspendida", style: "text-[#c2b7cf]" },
} as const;

function assignmentAmount(amount: string) {
  try {
    return parseHouseChipAssignment(amount);
  } catch {
    return null;
  }
}

function houseStatus(house: HomeChipAccount): keyof typeof chipStatuses {
  return houseChipStatus(house.casino_status, house.available_cents);
}

/** Balances, the assignment form and the latest assignments of one house. Used in the dialog and in the house sheet. */
export function HouseChipPanel({ house, onAssigned, onBusy }: {
  house: HomeChipAccount;
  onAssigned: () => void;
  onBusy?: (busy: boolean) => void;
}) {
  const submitting = useRef(false);
  const operation = useRef<{ key: string; reference: string } | null>(null);
  const [history, setHistory] = useState<Awaited<ReturnType<typeof houseChipAssignments>> | undefined>();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusyState] = useState(false);
  const [message, setMessage] = useState("");
  const [loaded, setLoaded] = useState(0);
  const cents = assignmentAmount(amount);
  const preview = cents === null ? null : BigInt(house.available_cents) + BigInt(cents);
  const setBusy = (value: boolean) => { setBusyState(value); onBusy?.(value); };

  useEffect(() => {
    let active = true;
    void houseChipAssignments(house.casino_id).then(
      (rows) => { if (active) setHistory(rows); },
      () => { if (active) setHistory(null); },
    );
    return () => { active = false; };
  }, [house.casino_id, loaded]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || cents === null) return;
    const form = new FormData(event.currentTarget);
    const key = JSON.stringify([house.casino_id, cents, reason.trim()]);
    if (operation.current?.key !== key) operation.current = { key, reference: crypto.randomUUID() };
    form.set("casinoId", house.casino_id);
    form.set("reference", operation.current.reference);
    submitting.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result = await assignHouseChips(form);
      if (result.ok) {
        operation.current = null;
        setAmount("");
        setReason("");
        setLoaded((value) => value + 1);
        onAssigned();
      } else {
        setMessage(result.message);
      }
    } catch {
      setMessage("No se pudo confirmar la asignación. Reintentá con los mismos datos.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <>
    <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[#423650] bg-[#191522] p-3">
      {([
        ["Disponible", house.available_cents],
        ["Asignado por Home", house.assigned_cents],
        ["Repartido desde la cuenta", house.assigned_cents - house.available_cents],
        ["Saldo de jugadores", house.player_balance_cents],
        ["Acreditado histórico", house.credited_cents],
        ["Neto de juego", house.net_play_cents],
      ] as const).map(([label, cents]) => <div key={label} className="min-w-0">
        <dt className="text-xs text-[#c1b5d0]">{label}</dt>
        <dd className="font-semibold break-words tabular-nums">{chips(cents)} fichas</dd>
      </div>)}
    </dl>
    {house.casino_status === "active" ? <form onSubmit={submit} className="mt-5 space-y-3">
      <label className="grid gap-1 text-sm">Fichas a asignar
        <input name="amount" inputMode="decimal" required maxLength={24} className={field} value={amount} onChange={(event) => setAmount(event.target.value)} disabled={busy} placeholder="Ej. 100.000.000" aria-invalid={!!amount.trim() && cents === null} aria-describedby={`chip-amount-status-${house.casino_id}`} />
      </label>
      <label className="grid gap-1 text-sm">Motivo
        <input name="reason" required maxLength={120} className={field} value={reason} onChange={(event) => setReason(event.target.value)} disabled={busy} />
      </label>
      <p id={`chip-amount-status-${house.casino_id}`} className="text-sm text-violet-200" aria-live="polite">
        {preview !== null ? <>Saldo estimado después de asignar <strong>{chips(preview)} fichas</strong></> :
          amount.trim() ? "Ingresá una cantidad válida de fichas." : ""}
      </p>
      <button type="submit" className={`${button} bg-violet-700 px-4 text-white hover:bg-violet-600`} disabled={busy || preview === null || !reason.trim()}>{busy ? "Asignando…" : "Asignar fichas"}</button>
      {message && <p role="status" className="text-sm text-amber-200">{message}</p>}
    </form> : <p className="mt-4 text-sm text-[#c1b5d0]">La casa está suspendida.</p>}
    <section className="mt-5 border-t border-[#423650] pt-4">
      <h3 className="text-sm font-semibold">Últimas asignaciones de Home</h3>
      {history?.length ? <ul className="mt-2 divide-y divide-[#423650]">
        {history.map((entry) => <li key={entry.id} className="flex flex-wrap justify-between gap-x-3 py-2 text-sm">
          <span className="min-w-0 wrap-break-word">{entry.reason}<time className="ml-2 text-xs text-[#c1b5d0]" dateTime={entry.created_at}>{date.format(new Date(entry.created_at))}</time></span>
          <strong className="tabular-nums">+{chips(entry.amount_cents)} fichas</strong>
        </li>)}
      </ul> : history === undefined ? <div className="mt-3"><SkeletonLines tone="home" label="Cargando asignaciones" lines={3} /></div> : <p className="mt-2 text-sm text-[#c1b5d0]">{history === null ? "No se pudieron consultar las asignaciones." : "Todavía no hay asignaciones."}</p>}
    </section>
  </>;
}

function ChipAccount({ house, onClose, onAssigned }: {
  house: HomeChipAccount;
  onClose: () => void;
  onAssigned: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  return <dialog ref={dialog} aria-labelledby="chip-account-title" onClose={onClose} onCancel={(event) => { if (busy.current) event.preventDefault(); }}
    className="m-auto max-h-[calc(100dvh_-_1.5rem)] w-[calc(100%_-_1.5rem)] max-w-lg overflow-y-auto rounded-2xl border border-[#49365d] bg-[#21192c] p-5 text-[#f3edf9] shadow-2xl backdrop:bg-black/70">
    <header className="mb-4 flex items-start justify-between gap-4">
      <div>
        <p className="text-xs text-[#c1b5d0]">Cuenta de fichas</p>
        <h2 id="chip-account-title" className="mt-1 text-xl font-semibold wrap-break-word">{house.casino_name}</h2>
      </div>
      <button type="button" className={button} disabled={locked} onClick={() => dialog.current?.close()}>Cerrar</button>
    </header>
    <HouseChipPanel house={house} onBusy={(value) => { busy.current = value; setLocked(value); }}
      onAssigned={() => { dialog.current?.close(); onAssigned(); }} />
  </dialog>;
}

export function HomeChipAccounts({ houses }: { houses: HomeChipAccount[] }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [order, setOrder] = useState("lowest");
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const house = houses.find((item) => item.casino_id === selected);
  const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const term = normalize(search.trim());
  const visible = houses.filter((item) => (
    normalize(`${item.casino_name} ${item.casino_slug}`).includes(term) &&
    (filter === "all" || houseStatus(item) === filter)
  )).sort((a, b) => {
    const byName = a.casino_name.localeCompare(b.casino_name, "es");
    if (order === "name") return byName;
    const byBalance = a.available_cents - b.available_cents;
    return (order === "highest" ? -byBalance : byBalance) || byName;
  });
  const needsAttention = houses.filter((item) => item.casino_status === "active" && item.available_cents < lowBalance).length;

  return <section className="space-y-4" data-screen="home-fichas">
    <header>
      <h1 className="text-2xl font-semibold tracking-tight">Cuentas de las casas</h1>
      <p className="mt-1 text-sm text-[#c1b5d0]">Fichas que Home asigna a cada casa para repartir a sus jugadores.</p>
    </header>
    <dl className="grid gap-2.5 sm:grid-cols-3">
      {[
        ["Disponible para repartir", chips(houses.reduce((sum, item) => sum + BigInt(item.available_cents), zero))],
        ["Saldo de jugadores", chips(houses.reduce((sum, item) => sum + BigInt(item.player_balance_cents), zero))],
        ["Casas activas con menos de 500 fichas", format.format(needsAttention)],
      ].map(([label, value]) => <div key={label} className="rounded-xl border border-[#3a3048] bg-[#1e192a] px-4 py-3">
        <dt className="text-xs text-[#c1b5d0]">{label}</dt>
        <dd className="mt-1 text-xl font-semibold break-words tabular-nums">{value}</dd>
      </div>)}
    </dl>
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[2fr_1fr_1fr]">
      <label className="col-span-2 grid min-w-0 gap-1 text-xs text-[#c1b5d0] sm:col-span-1">Buscar casa
        <input type="search" className={field} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre o slug" />
      </label>
      <label className="grid min-w-0 gap-1 text-xs text-[#c1b5d0]">Estado
        <select className={field} value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="all">Todas</option>
          {Object.entries(chipStatuses).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-xs text-[#c1b5d0]">Orden
        <select className={field} value={order} onChange={(event) => setOrder(event.target.value)}>
          <option value="lowest">Menor saldo</option>
          <option value="highest">Mayor saldo</option>
          <option value="name">Nombre</option>
        </select>
      </label>
    </div>
    <div className="flex flex-wrap justify-between gap-2 text-xs">
      <p aria-live="polite" className="text-[#c1b5d0]">{visible.length} de {houses.length} casas</p>
      {notice && <p role="status" className="text-emerald-300">{notice}</p>}
    </div>
    {visible.length ? <div className="overflow-x-auto rounded-xl border border-[#3a3048] bg-[#191522]">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Saldos en fichas por casa</caption>
        <thead className="bg-[#261e32] text-xs text-[#d4c8e2]">
          <tr>
            <th scope="col" className="px-2 py-2.5 sm:px-3">Casa</th>
            <th scope="col" className="px-2 py-2.5 text-right sm:px-3">Disponible</th>
            <th scope="col" className="hidden px-3 py-2.5 text-right sm:table-cell">Asignado</th>
            <th scope="col" className="hidden px-3 py-2.5 text-right lg:table-cell">En jugadores</th>
            <th scope="col" className="hidden px-3 py-2.5 sm:table-cell">Estado</th>
            <th scope="col" className="px-2 sm:px-3"><span className="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#342b42]">
          {visible.map((item) => {
            const state = chipStatuses[houseStatus(item)];
            return <tr key={item.casino_id}>
              <th scope="row" className="px-2 py-1.5 font-semibold wrap-break-word sm:px-3">
                {item.casino_name}
                <span className={`block text-[11px] font-normal sm:hidden ${state.style}`}>{state.label}</span>
              </th>
              <td className="px-2 text-right font-semibold tabular-nums sm:px-3">{chips(item.available_cents)}</td>
              <td className="hidden px-3 text-right tabular-nums sm:table-cell">{chips(item.assigned_cents)}</td>
              <td className="hidden px-3 text-right tabular-nums lg:table-cell">{chips(item.player_balance_cents)}</td>
              <td className={`hidden px-3 text-xs sm:table-cell ${state.style}`}>{state.label}</td>
              <td className="px-2 py-1.5 text-right sm:px-3"><button type="button" className={button} aria-haspopup="dialog" aria-label={`Abrir cuenta de ${item.casino_name}`} onClick={() => { setNotice(""); setSelected(item.casino_id); }}>Cuenta</button></td>
            </tr>;
          })}
        </tbody>
      </table>
    </div> : <p className="text-sm text-[#c1b5d0]">{houses.length ? "No hay casas que coincidan con la búsqueda." : "Todavía no hay casas registradas."}</p>}
    {house && <ChipAccount key={house.casino_id} house={house} onClose={() => setSelected(null)}
      onAssigned={() => { setSelected(null); setNotice(`Fichas asignadas a ${house.casino_name}.`); router.refresh(); }} />}
  </section>;
}
