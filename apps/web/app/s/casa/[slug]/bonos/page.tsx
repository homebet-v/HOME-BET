import Link from "next/link";
import { WelcomeBonusCard } from "@/components/welcome-bonus-card";
import { PlayerLogin } from "@/components/player-profile";
import { defaultAppearance } from "@/lib/appearance";
import { houseLoginBanner } from "@/lib/house-lobby-banners";
import { casinoBySlug } from "@/lib/platform";
import { MissingHouse } from "@/components/missing-house";
import { BonusFlipCard } from "@/components/bonus-flip-card";
import { HouseGate } from "@/components/house-gate";
import { HouseBonusesSkeleton } from "@/components/house-skeletons";
import { NavIcon } from "@/components/nav-icon";
import { houseBonusCards } from "@/lib/house-operations";
import { portalAccount, portalPlayer } from "@/lib/player-support";
import { portalPath } from "@/lib/support-path";

export default function BonusesPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ desde?: string; monto?: string }> }) {
  return <HouseGate params={params} fallback={<HouseBonusesSkeleton />}>{async (slug) => {
    const player = await portalPlayer(slug);
    if (!player) {
      const house = await casinoBySlug(slug);
      if (!house) return <MissingHouse slug={slug} />;
      return <PlayerLogin appearance={defaultAppearance(house.name)}
        bannerImage={await houseLoginBanner(house.id, "service").catch(() => null)}
        lead="Ingresá o registrate para consultar tus bonos y promociones." />;
    }
    const wallet = player.session.profile.verified_at ? await portalAccount(slug) : null;
    const { desde, monto } = await searchParams;
    const fromDeposit = desde === "cargar" && !player.base && Boolean(player.session.profile.verified_at);
    const amount = fromDeposit && typeof monto === "string" && /^\d{1,7}(?:[.,]\d{0,2})?$/.test(monto) ? monto : "";
    const depositHref = (bonusId?: string) => `/cargar?${new URLSearchParams({ ...(bonusId ? { bono: bonusId } : {}), ...(amount ? { monto: amount } : {}) })}`;
    const auth = player.session.auth;
    const bonuses = auth !== "service" ? await houseBonusCards(player.casino.id, auth) : [];

    return <section className="mx-auto max-w-lg space-y-4 p-4 text-white">
      <h1 className="flex items-center gap-2 text-xl font-semibold"><NavIcon href="/bonos" />Bonos</h1>
      {fromDeposit && <Link href={depositHref()} className="flex min-h-10 items-center justify-center rounded-lg border border-violet-400/35 bg-[#241438] px-4 text-sm font-semibold text-violet-100">Continuar sin bono</Link>}
      {wallet?.welcomeBonus && <WelcomeBonusCard bonus={wallet.welcomeBonus} />}
      {player.base ? <p className="text-sm text-slate-300">Los bonos se consultan desde la cuenta del jugador.</p>
        : bonuses.length ? <ul className="grid gap-3">
          {bonuses.map((bonus) => <li key={bonus.id}>
            <BonusFlipCard bonus={bonus}
              href={player.session.profile.verified_at ? depositHref(bonus.id) : portalPath("/verificacion", player.base)} />
          </li>)}
        </ul> : <p className="text-sm text-slate-300">Por ahora no hay bonos de carga disponibles.</p>}
    </section>;
  }}</HouseGate>;
}
