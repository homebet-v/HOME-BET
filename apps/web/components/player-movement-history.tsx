"use client";

import { useEffect, useRef, useState } from "react";
import { ROULETTE_SPOT_BY_ID } from "@homebet/proveedores/roulette-engine";
import { SkeletonLines } from "@/components/data-skeleton";
import { formatChips } from "@/lib/house-chips";
import { loadAdminPlayerMovements } from "@/lib/house-operations-actions";
import type { PlayerMovement, PlayerMovementCursor } from "@/lib/house-operations";
import { ledgerMovementLabels } from "@/lib/wallet";

const day = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeZone: "America/Asuncion" });
const time = new Intl.DateTimeFormat("es-PY", { timeStyle: "medium", timeZone: "America/Asuncion", hourCycle: "h23" });
const widths = ["11%", "22%", "12%", "16%", "10%", "14%", "15%"];
const cell = "px-2.5 py-2.5 align-top";
const amountCell = `${cell} text-right tabular-nums`;
const negativeAmount = "text-[#ff555f]";
const positiveAmount = "text-[#22d66a]";
const detail = "mt-0.5 block text-xs leading-4 text-slate-300";
const button = "min-h-11 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold enabled:hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:opacity-50";
const types = {
  "free-spin": "Tragamonedas · Giro gratis",
  "bonus-payout": "Tragamonedas · Premio de bono",
  "opens-bonus": "Tragamonedas · Activó un bono",
  "opens-free-spins": "Tragamonedas · Activó giros gratis",
  slot: "Tragamonedas · Giro normal",
} as const;

function roundType(movement: PlayerMovement) {
  if (movement.round_type === "roulette") {
    const spot = movement.roulette_spot;
    if (spot === "multiple") return "Ruleta · Apuestas múltiples";
    const label = spot ? ROULETTE_SPOT_BY_ID.get(spot)?.label : undefined;
    return label ? `Ruleta · ${label}` : "Ruleta";
  }
  return movement.round_type ? types[movement.round_type] : null;
}

function resultLabel(movement: PlayerMovement, net: bigint | null) {
  if (net === null) return null;
  if (movement.kind === "round") return net > 0 ? "Ganancia neta" : net < 0 ? "Pérdida neta" : "Sin cambio";
  if (movement.kind === "deposit") return "Total acreditado";
  if (movement.kind === "adjustment") return net > 0 ? "Fichas acreditadas" : "Ajuste de saldo";
  if (movement.kind === "win") return "Premio acreditado";
  if (movement.kind === "stake") return "Fichas apostadas";
  return "Fichas debitadas";
}

function Amount({ cents, sign = "" }: { cents: string | bigint | null; sign?: string }) {
  if (cents === null) return <span className="text-slate-400" aria-label="Sin datos">—</span>;
  return <>{sign}{formatChips(BigInt(cents))}</>;
}

function MovementTable({ movements }: { movements: PlayerMovement[] }) {
  return <>
    <p className="border-t border-white/10 px-3 py-1.5 text-xs text-slate-300 @min-[720px]:hidden">
      Deslizá la tabla para ver todas las columnas.
    </p>
    <div tabIndex={0} role="region" aria-label="Tabla de movimientos" className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-300">
      <table className="w-full min-w-[720px] table-fixed text-sm">
        <colgroup>{widths.map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
        <thead className="bg-[#1d2a40] text-xs text-slate-200">
          <tr>
            <th scope="col" className={`${cell} text-left`}>Fecha y hora</th>
            <th scope="col" className={`${cell} text-left`}>Jugada o movimiento</th>
            <th scope="col" className={amountCell}>Saldo antes</th>
            <th scope="col" className={amountCell}>Apuesta</th>
            <th scope="col" className={amountCell}>Premio</th>
            <th scope="col" className={amountCell}>Resultado</th>
            <th scope="col" className={amountCell}>Saldo después</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/10">
          {movements.map((movement) => {
            const date = new Date(movement.created_at);
            const net = movement.net_cents === null ? null : BigInt(movement.net_cents);
            const stake = movement.stake_cents === null ? null : BigInt(movement.stake_cents);
            const prize = movement.prize_cents === null ? null : BigInt(movement.prize_cents);
            const label = movement.kind === "round" ? (movement.game_name ?? "Juego sin identificar")
              : movement.kind === "deposit" ? "Carga aprobada" : ledgerMovementLabels[movement.kind];
            const type = roundType(movement);
            const shortId = `${movement.id.slice(0, 8)}…${movement.id.slice(-4)}`;
            const outcome = resultLabel(movement, net);
            const netColor = net === null || net === BigInt(0) ? "text-slate-300"
              : net < 0 ? negativeAmount : movement.kind === "round" || movement.kind === "win" ? positiveAmount : "text-sky-200";

            return <tr key={movement.id} className="odd:bg-[#141e30] even:bg-[#192438]">
              <td className={`${cell} whitespace-nowrap tabular-nums`}>
                <time dateTime={movement.created_at}>{day.format(date)}<span className={detail}>{time.format(date)}</span></time>
              </td>
              <th scope="row" className={`${cell} text-left font-semibold wrap-break-word`}>
                {label}
                {type && <span className={`${detail} font-medium`}>{type}</span>}
                {movement.deposit && <span className={`${detail} font-normal tabular-nums`}>
                  Carga <strong className="font-semibold text-slate-100">{formatChips(movement.deposit.requested_cents)}</strong>
                  {" · "}Bono <strong className="font-semibold text-slate-100">{movement.deposit.bonus_cents > 0 ? "+" : ""}{formatChips(movement.deposit.bonus_cents)}</strong>
                </span>}
                <span className={`${detail} font-normal`} title={movement.id} aria-label={`ID ${movement.id}`}>ID {shortId}</span>
              </th>
              <td className={`${amountCell} wrap-anywhere`}><Amount cents={movement.balance_before_cents} /></td>
              <td className={`${amountCell} wrap-anywhere`}>
                <span className={stake !== null && stake > 0 ? negativeAmount : ""}><Amount cents={stake === null ? null : -stake} /></span>
                {movement.balance_after_stake_cents !== null && <span className={detail}>Tras apostar <strong className="font-medium text-slate-200"><Amount cents={movement.balance_after_stake_cents} /></strong></span>}
              </td>
              <td className={`${amountCell} wrap-anywhere ${prize !== null && prize > 0 ? positiveAmount : ""}`}>
                <Amount cents={prize} sign={prize !== null && prize > 0 ? "+" : ""} />
                {prize === BigInt(0) && <span className={detail}>Sin premio</span>}
              </td>
              <td className={`${amountCell} wrap-anywhere ${netColor}`}>
                <strong><Amount cents={net} sign={net !== null && net > 0 ? "+" : ""} /></strong>
                {outcome && <span className={detail}>{outcome}</span>}
              </td>
              <td className={`${amountCell} wrap-anywhere`}><Amount cents={movement.balance_after_cents} /></td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
  </>;
}

type CursorStack = (PlayerMovementCursor | null)[];
type Request = { cursors: CursorStack };
type Result = Awaited<ReturnType<typeof loadAdminPlayerMovements>>;

export function PlayerMovementHistory({ playerId }: { playerId: string }) {
  const title = useRef<HTMLHeadingElement>(null);
  const [request, setRequest] = useState<Request>({ cursors: [null] });
  const [response, setResponse] = useState<{ request: Request; result: Result } | null>(null);
  const { cursors } = request;
  const page = cursors.length;
  const loading = response?.request !== request;
  const result = response?.result;

  useEffect(() => {
    let active = true;
    void loadAdminPlayerMovements(playerId, request.cursors.at(-1) ?? null).then(
      (data) => { if (active) setResponse({ request, result: data }); },
      () => { if (active) setResponse({ request, result: null }); },
    );
    return () => { active = false; };
  }, [playerId, request]);

  function goTo(next: CursorStack) {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView({ block: "start" });
    setRequest({ cursors: next });
  }

  return <section aria-label="Movimientos de fichas" className="@container min-w-0 overflow-hidden rounded-xl border border-white/10 bg-[#111b2f]">
    <header className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2">
      <h3 ref={title} tabIndex={-1} className="scroll-mt-20 text-sm font-semibold">Historial de fichas</h3>
      <p role="status" className="text-xs text-slate-300">{loading ? `Cargando página ${page}…` : `Página ${page}`}</p>
    </header>
    <div aria-busy={loading}>
      {result?.movements.length ? <MovementTable movements={result.movements} /> : loading ? (
        <div className="border-t border-white/10 p-3"><SkeletonLines label="Cargando movimientos" lines={4} /></div>
      ) : result === null ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-white/10 p-3">
          <p role="status" className="text-sm text-slate-300">No se pudieron cargar los movimientos.</p>
          <button type="button" className={button} onClick={() => setRequest({ cursors })}>Volver a intentar</button>
        </div>
      ) : (
        <p role="status" className="border-t border-white/10 p-3 text-sm text-slate-300">Todavía no hay movimientos en esta página.</p>
      )}
    </div>
    {(page > 1 || result?.nextCursor) && <nav aria-label="Páginas del historial de fichas" className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-3 py-2">
      <button type="button" className={button} disabled={loading || page === 1}
        onClick={() => goTo(cursors.slice(0, -1))}>Anterior</button>
      <span className="text-xs text-slate-300">Hasta 25 movimientos por página</span>
      <button type="button" className={button} disabled={loading || !result?.nextCursor}
        onClick={() => { if (result?.nextCursor) goTo([...cursors, result.nextCursor]); }}>Siguiente</button>
    </nav>}
  </section>;
}
