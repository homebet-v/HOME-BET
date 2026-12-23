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

export default function BonusesPage({ params }: { params: Promise<{ slug: string }> }) {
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
    const auth = player.session.auth;
    const bonuses = auth !== "service" ? await houseBonusCards(player.casino.id, auth) : [];

    return <section className="mx-auto max-w-lg space-y-4 p-4 text-white">
      <h1 className="flex items-center gap-2 text-xl font-semibold"><NavIcon href="/bonos" />Bonos</h1>
      {wallet?.welcomeBonus && <WelcomeBonusCard bonus={wallet.welcomeBonus} />}
      {player.base ? <p className="text-sm text-slate-300">Los bonos se consultan desde la cuenta del jugador.</p>
        : bonuses.length ? <ul className="grid gap-3">
          {bonuses.map((bonus) => <li key={bonus.id}>
            <BonusFlipCard bonus={bonus}
              href={player.session.profile.verified_at ? `/cargar?bono=${encodeURIComponent(bonus.id)}` : portalPath("/verificacion", player.base)} />
          </li>)}
        </ul> : <p className="text-sm text-slate-300">Por ahora no hay bonos de carga disponibles.</p>}
    </section>;
  }}</HouseGate>;
}
