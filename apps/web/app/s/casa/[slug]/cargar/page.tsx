import Link from "next/link";
import { DepositWizard } from "@/components/deposit-wizard";
import { HouseGate } from "@/components/house-gate";
import { HouseDepositSkeleton } from "@/components/house-skeletons";
import { NavIcon } from "@/components/nav-icon";
import { PlayerLogin } from "@/components/player-profile";
import { defaultAppearance } from "@/lib/appearance";
import { houseLoginBanner } from "@/lib/house-lobby-banners";
import { casinoBySlug } from "@/lib/platform";
import { submitDeposit } from "@/lib/house-operations-actions";
import { houseBonuses } from "@/lib/house-operations";
import { playerCashRules } from "@/lib/house-cash-rules";
import { portalAccount, portalPlayer } from "@/lib/player-support";
import { portalPath } from "@/lib/support-path";

export default function LoadPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ bono?: string | string[]; monto?: string | string[] }>;
}) {
  return <HouseGate params={params} fallback={<HouseDepositSkeleton />}>{async (slug) => {
    const account = await portalAccount(slug);
    if (!account) {
      const player = await portalPlayer(slug);
      if (!player) {
        const house = await casinoBySlug(slug);
        return <PlayerLogin appearance={defaultAppearance(house?.name ?? slug)}
          bannerImage={house ? await houseLoginBanner(house.id, "service").catch(() => null) : null}
          lead="Ingresá o registrate para cargar fichas en tu cuenta." />;
      }
      const verified = Boolean(player.session.profile.verified_at);
      const kairo = slug === "kairobet";
      return <section className="mx-auto flex min-h-[calc(100dvh-10.5rem)] max-w-md flex-col justify-center px-4 py-6 text-white">
        <div className={`space-y-4 rounded-2xl border p-6 text-center ${kairo ? "border-violet-400/50 bg-linear-to-br from-[#2c1740] to-[#110b1c] shadow-[0_0_24px_#961aff33]" : "border-white/15 bg-black/70"}`}>
          <span className={`mx-auto grid size-14 place-items-center rounded-2xl border ${kairo ? "border-violet-400/50 bg-[#351452] text-violet-200" : "border-white/20 bg-white/10 text-[color:var(--casino-accent)]"}`}><NavIcon href="/cargar" className="!size-8" /></span>
          <h1 className="text-xl font-semibold">Cargar fichas</h1>
          <p className="text-sm leading-6 text-slate-300">{verified ? "No pudimos consultar tu cuenta en este momento." : "Completá la verificación de tu cuenta para solicitar una carga de fichas."}</p>
          <Link href={portalPath(verified ? "/cuenta" : "/verificacion", player.base)} className={`flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-bold ${kairo ? "kairo-account-action" : "bg-[color:var(--casino-accent)] text-black"}`}>
            {verified ? "Ir a mi cuenta" : player.base ? "Ver verificación" : "Completar verificación"}
          </Link>
        </div>
      </section>;
    }
    const { auth } = account.session;
    const [bonuses, cashRules] = await Promise.all([
      auth === "service" ? [] : houseBonuses(account.casino.id, auth),
      playerCashRules(account.casino.id, account.session.profile.id),
    ]);
    const { bono, monto } = await searchParams;
    const initialAmount = typeof monto === "string" && /^\d{1,7}(?:[.,]\d{0,2})?$/.test(monto) ? monto : "";
    const selectedBonus = bonuses.find((bonus) => bonus.id === bono)?.id ?? "";
    const showWizard = !account.restrictions.deposit_blocked && !account.base;
    return <section className={showWizard ? "mx-auto flex h-[calc(100dvh-10.5rem)] max-w-lg flex-col px-3 pt-2 text-white" : "mx-auto max-w-lg space-y-4 p-4 text-white"}>
      {showWizard ? null : <h1 className="text-xl font-semibold">Cargar fichas</h1>}
      {account.restrictions.deposit_blocked ? <p role="status" className="rounded-lg border border-amber-400/30 bg-black p-4 text-sm text-amber-200">Las cargas están bloqueadas para esta cuenta.</p> : null}
      {showWizard ? <DepositWizard key={`${selectedBonus}:${initialAmount}`} action={submitDeposit} bonuses={bonuses}
        initialBonus={selectedBonus} initialAmount={initialAmount} themeCard={slug === "kairobet"} minimumCents={cashRules.min_deposit_cents} /> : null}
    </section>;
  }}</HouseGate>;
}
