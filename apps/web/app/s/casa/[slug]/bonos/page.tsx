import { WelcomeBonusCard } from "@/components/welcome-bonus-card";
import Link from "next/link";
import { BonusFlipCard } from "@/components/bonus-flip-card";
import { HouseGate } from "@/components/house-gate";
import { HouseBonusesSkeleton } from "@/components/house-skeletons";
import { NavIcon } from "@/components/nav-icon";
import { houseBonusCards } from "@/lib/house-operations";
import { portalAccount, portalPlayer } from "@/lib/player-support";
import { portalPath } from "@/lib/support-path";

const button = "inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-700 px-4 text-sm font-semibold text-white hover:bg-indigo-600 focus-visible:outline-2 focus-visible:outline-offset-2";

export default function BonusesPage({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params} fallback={<HouseBonusesSkeleton />}>{async (slug) => {
    const player = await portalPlayer(slug);
    const wallet = player?.session.profile.verified_at ? await portalAccount(slug) : null;
    const auth = player?.session.auth;
    const bonuses = player && auth && auth !== "service" ? await houseBonusCards(player.casino.id, auth) : [];

    return <section className="mx-auto max-w-lg space-y-4 p-4 text-white">
      <h1 className="flex items-center gap-2 text-xl font-semibold"><NavIcon href="/bonos" />Bonos</h1>
      {wallet?.welcomeBonus && <WelcomeBonusCard bonus={wallet.welcomeBonus} />}
      {!player ? <Link href="/cuenta" className={button}>Ingresá para ver tus bonos</Link>
        : player.base ? <p className="text-sm text-slate-300">Los bonos se consultan desde la cuenta del jugador.</p>
        : bonuses.length ? <ul className="grid gap-3">
          {bonuses.map((bonus) => <li key={bonus.id}>
            <BonusFlipCard bonus={bonus}
              href={player.session.profile.verified_at ? `/cargar?bono=${encodeURIComponent(bonus.id)}` : portalPath("/verificacion", player.base)} />
          </li>)}
        </ul> : <p className="text-sm text-slate-300">Por ahora no hay bonos de carga disponibles.</p>}
    </section>;
  }}</HouseGate>;
}
