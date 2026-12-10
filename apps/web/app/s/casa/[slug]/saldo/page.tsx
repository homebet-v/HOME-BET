import Link from "next/link";
import { HouseGate } from "@/components/house-gate";
import { WalletBreakdown } from "@/components/wallet-breakdown";
import { depositStatusLabels, type DepositRequest } from "@/lib/deposits";
import { playerLedger } from "@/lib/platform";
import { portalAccount, portalPlayer } from "@/lib/player-support";
import { portalPath } from "@/lib/support-path";
import { supabaseRequest } from "@/lib/supabase";
import { ledgerMovementLabels } from "@/lib/wallet";
import { withdrawalStatusLabels, type WithdrawalStatus } from "@/lib/withdrawals";

export const metadata = { title: "Movimientos · Mi casa" };
const display = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2 });
const when = new Intl.DateTimeFormat("es-PY", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function WalletPage({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{async (slug) => {
    const wallet = await portalAccount(slug);
    if (!wallet) return <Link href={portalPath("/cuenta", (await portalPlayer(slug))?.base)}>Ingresá para ver tu saldo</Link>;
    const filter = `player_id=eq.${wallet.session.profile.id}&casino_id=eq.${wallet.casino.id}&order=created_at.desc&limit=30`;
    const [loads, payouts, entries] = await Promise.all([
      supabaseRequest<{ id: string; status: DepositRequest["status"]; requested_cents: number; created_at: string; reason: string }[]>(
        `/rest/v1/deposit_requests?select=id,status,requested_cents,created_at,reason&${filter}`, wallet.session.auth),
      supabaseRequest<{ id: string; status: WithdrawalStatus; requested_cents: number; created_at: string; reason: string }[]>(
        `/rest/v1/withdrawal_requests?select=id,status,requested_cents,created_at,reason&${filter}`, wallet.session.auth),
      playerLedger(wallet.casino.id, wallet.session.profile.id, wallet.session.auth),
    ]);
    const plays = entries.filter((entry) => entry.kind === "stake" || entry.kind === "win");
    return <section className="mx-auto max-w-lg space-y-6 p-4 text-white">
      <div className="space-y-4">
        <h1 className="text-xl font-bold">Movimientos</h1>
        <WalletBreakdown totalCents={wallet.balanceCents} withdrawableCents={wallet.withdrawableCents} />
      </div>
      <MovementList title="Mis cargas" empty="Todavía no enviaste cargas." rows={loads.map((row) => ({ id: row.id, text: `${display.format(row.requested_cents / 100)} fichas`, status: depositStatusLabels[row.status], reason: row.reason }))} />
      <MovementList title="Mis retiros" empty="Todavía no pediste retiros." rows={payouts.map((row) => ({ id: row.id, text: `${display.format(row.requested_cents / 100)} fichas`, status: withdrawalStatusLabels[row.status], reason: row.reason }))} />
      <MovementList title="Jugadas" empty="Todavía no hay apuestas ni premios." rows={plays.map((entry) => ({ id: entry.id, text: `${entry.amount_cents < 0 ? "−" : "+"}${display.format(Math.abs(entry.amount_cents) / 100)} fichas`, status: `${ledgerMovementLabels[entry.kind]} · ${when.format(new Date(entry.created_at))}`, reason: "" }))} />
    </section>;
  }}</HouseGate>;
}

function MovementList({ title, empty, rows }: { title: string; empty: string; rows: readonly { id: string; text: string; status: string; reason: string }[] }) {
  return <section className="space-y-2">
    <h2 className="font-semibold">{title}</h2>
    {rows.length ? <ul className="space-y-2">
      {rows.map((row) => <li key={row.id} className="rounded-[6px] border border-white/10 bg-black px-4 py-3 text-sm">
        <strong>{row.text}</strong> · {row.status}
        {row.reason ? <p className="mt-1 text-xs text-slate-300">{row.reason}</p> : null}
      </li>)}
    </ul> : <p className="rounded-[6px] border border-white/10 bg-black px-4 py-3 text-sm text-slate-300">{empty}</p>}
  </section>;
}
