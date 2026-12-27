import Link from "next/link";
import { HouseGate } from "@/components/house-gate";
import { HouseWithdrawalSkeleton } from "@/components/house-skeletons";
import { PlayerLogin } from "@/components/player-profile";
import { WithdrawalRequest } from "@/components/withdrawal-request";
import { houseLoginBanner } from "@/lib/house-lobby-banners";
import { casinoBySlug } from "@/lib/platform";
import { defaultAppearance } from "@/lib/appearance";
import { submitWithdrawal } from "@/lib/house-operations-actions";
import { portalAccount, portalPlayer } from "@/lib/player-support";
import { portalPath } from "@/lib/support-path";
import { supabaseRequest } from "@/lib/supabase";
import { missingWithdrawalDeposit, playerCashRules } from "@/lib/house-cash-rules";
import { withdrawalPayoutFields, withdrawalStatusLabels, type WithdrawalPayoutData, type WithdrawalStatus } from "@/lib/withdrawals";

const chips = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2 });

function payoutLines(row: WithdrawalPayoutData) {
  if (row.payout_method === "manual") return ["Retiro manual"];
  return withdrawalPayoutFields(row).filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`);
}

export default function WithdrawalsPage({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params} fallback={<HouseWithdrawalSkeleton />}>{async (slug) => {
    const player = await portalPlayer(slug);
    if (!player) {
      const house = await casinoBySlug(slug);
      return <PlayerLogin appearance={defaultAppearance(house?.name ?? slug)} bannerImage={house ? await houseLoginBanner(house.id, "service").catch(() => null) : null} lead="Entrá con tu CI para pedir el retiro de tus premios." />;
    }
    const account = await portalAccount(slug);
    if (!account) return <section className="mx-auto max-w-lg space-y-4 p-4 text-white">
      <h1 className="text-xl font-semibold">Retiros</h1>
      <p className="text-sm leading-6 text-slate-300">Cuando la casa verifique tu cuenta vas a poder retirar los premios.</p>
      <Link href={portalPath("/verificacion", player.base)} className="block rounded-[6px] border border-white/10 bg-black px-4 py-3 text-sm font-semibold">{player.base ? "Ver verificación" : "Completar verificación"}</Link>
    </section>;

    const [requests, cashRules] = await Promise.all([supabaseRequest<(WithdrawalPayoutData & { id: string; status: WithdrawalStatus; requested_cents: number; reason: string })[]>(
      `/rest/v1/withdrawal_requests?select=id,status,requested_cents,destination,reason,payout_method,holder_name,bank_name,account_number,payout_identity&player_id=eq.${account.session.profile.id}&casino_id=eq.${account.casino.id}&order=created_at.desc&limit=20`,
      account.session.auth,
    ), playerCashRules(account.casino.id, account.session.profile.id)]);
    const missingDeposit = missingWithdrawalDeposit(cashRules);
    const open = requests.find((row) => row.status === "pending" || row.status === "reviewing");
    const withdrawable = account.withdrawableCents;
    const themeCard = slug === "kairobet";
    const balance = <div className={themeCard ? undefined : "rounded-[6px] border border-white/10 bg-black p-4"}>
      <p className={themeCard ? "text-xs text-slate-200" : "text-xs text-slate-400"}>Disponible para retirar</p>
      <p className={themeCard ? "text-3xl leading-none font-bold tabular-nums" : "mt-1 text-3xl font-bold tabular-nums"}>{chips.format(withdrawable / 100)} <span className={themeCard ? "text-base font-normal text-slate-200" : "text-base font-normal text-slate-300"}>fichas</span></p>
      <p className={themeCard ? "mt-1 text-[11px] leading-4 text-slate-300" : "mt-3 text-xs leading-5 text-slate-400"}>Solo los premios se retiran. Las cargas y los bonos quedan para jugar. Si el cajero rechaza el pago, las fichas vuelven.</p>
    </div>;
    const openRequest = open ? <div className={themeCard ? "text-sm leading-6" : "rounded-[6px] border border-white/10 bg-black p-4 text-sm leading-6"}>
      <p>Pediste <strong>{chips.format(open.requested_cents / 100)} fichas</strong>. El pedido está {withdrawalStatusLabels[open.status].toLowerCase()}. Esas fichas ya salieron de tu saldo.</p>
      <div className={themeCard ? "mt-2 space-y-1 text-sm text-slate-200" : "mt-2 space-y-1 text-xs text-slate-400"}>{payoutLines(open).map((line) => <p key={line}>{line}</p>)}</div>
    </div> : null;
    const ask = account.restrictions.withdrawal_blocked ? <p role="status" className="rounded-lg border border-amber-400/30 bg-black p-4 text-sm text-amber-200">Los retiros están bloqueados para esta cuenta.</p>
      : open || account.base ? null : missingDeposit > 0 && withdrawable > 0 ? <div className={themeCard ? "space-y-2 text-sm leading-6 text-slate-200" : "space-y-3 rounded-[6px] border border-amber-400/30 bg-black p-4 text-sm leading-6 text-amber-100"}>
        <p>Para tu primer retiro necesitás cargas aprobadas por al menos <strong>{chips.format(cashRules.first_withdrawal_deposit_cents / 100)} fichas</strong>. Te faltan <strong>{chips.format(missingDeposit / 100)} fichas</strong>.</p>
        <Link href={portalPath("/cargar", player.base)} className={`flex min-h-11 items-center justify-center rounded-lg px-4 font-semibold ${themeCard ? "kairo-account-action" : "bg-[color:var(--casino-accent)] text-black"}`}>Cargar fichas</Link>
      </div> : withdrawable > 0 ? <WithdrawalRequest action={submitWithdrawal} available={chips.format(withdrawable / 100)} themeCard={themeCard} /> : <p className={themeCard ? "text-sm leading-6 text-slate-200" : "text-sm leading-6 text-slate-300"}>Todavía no hay premios para retirar. Cuando ganes, el pedido se hace desde acá.</p>;

    return <section className={themeCard ? "mx-auto max-w-lg space-y-4 px-3 pt-1 text-white" : "mx-auto max-w-lg space-y-4 p-4 text-white"}>
      <div className={themeCard ? "flex h-[calc(100dvh-10.5rem)] flex-col gap-2 overflow-hidden" : "space-y-4"}>
        <h1 className={themeCard ? "shrink-0 text-lg font-semibold" : "text-xl font-semibold"}>Retiros</h1>
        {themeCard ? <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#e6bb66]/55 bg-[#070414] shadow-[0_0_28px_#961aff66]">
          <img src="/images/deposits/kairo-amount.webp" alt="" className="pointer-events-none absolute inset-x-0 top-0 h-24 w-full object-cover object-top" />
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div className="pointer-events-none absolute inset-x-0 top-8 h-6 bg-linear-to-b from-transparent to-[#070414]" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 top-12 bg-[#070414]" />
            <div className="relative flex h-full min-h-0 flex-col gap-1 overflow-hidden px-3 pt-12 pb-2 text-center">{balance}{openRequest}{ask}</div>
          </div>
        </div> : <>{balance}{openRequest}{ask}</>}
      </div>
      <h2 className="font-semibold">Mis retiros</h2>
      {requests.length ? <ul className="divide-y divide-white/10 rounded-[6px] border border-white/10 bg-black px-4">
        {requests.map((row) => <li key={row.id} className="space-y-1 py-3 text-sm">
          <p><strong>{chips.format(row.requested_cents / 100)} fichas</strong> · {withdrawalStatusLabels[row.status]}</p>
          <div className="text-xs wrap-anywhere text-slate-400">{payoutLines(row).map((line) => <p key={line}>{line}</p>)}</div>
          {row.status === "rejected" && row.reason && <p className="whitespace-pre-wrap wrap-anywhere text-rose-200"><strong>Motivo del rechazo</strong> · {row.reason}</p>}
        </li>)}
      </ul> : <p className="text-sm text-slate-300">Todavía no pediste retiros.</p>}
    </section>;
  }}</HouseGate>;
}
