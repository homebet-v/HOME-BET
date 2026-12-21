import Link from "next/link";
import { BonusCardArtwork } from "@/components/bonus-card-artwork";
import { BonusCardInfo } from "@/components/bonus-card-info";
import { HouseGate } from "@/components/house-gate";
import { HouseBonusesSkeleton } from "@/components/house-skeletons";
import { NavIcon } from "@/components/nav-icon";
import { houseBonusCards } from "@/lib/house-operations";
import { portalPlayer } from "@/lib/player-support";
import { portalPath } from "@/lib/support-path";

const button = "inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-700 px-4 text-sm font-semibold text-white hover:bg-indigo-600 focus-visible:outline-2 focus-visible:outline-offset-2";

export default function BonusesPage({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params} fallback={<HouseBonusesSkeleton />}>{async (slug) => {
    const player = await portalPlayer(slug);
    const auth = player?.session.auth;
    const bonuses = player && auth && auth !== "service" ? await houseBonusCards(player.casino.id, auth) : [];

    return <section className="mx-auto max-w-lg space-y-4 p-4 text-white">
      <h1 className="flex items-center gap-2 text-xl font-semibold"><NavIcon href="/bonos" />Bonos</h1>
      {!player ? <Link href="/cuenta" className={button}>Ingresá para ver tus bonos</Link>
        : player.base ? <p className="text-sm text-slate-300">Los bonos se consultan desde la cuenta del jugador.</p>
        : bonuses.length ? <ul className="grid gap-3">
          {bonuses.map((bonus) => <li key={bonus.id} className="overflow-hidden rounded-xl border border-indigo-400/30"
            style={{ backgroundColor: bonus.card.cardColor }}>
            <BonusCardArtwork design={bonus.card} imageUrl={bonus.imageUrl} bonusName={bonus.name}
              href={player.session.profile.verified_at ? `/cargar?bono=${encodeURIComponent(bonus.id)}` : portalPath("/verificacion", player.base)}
              info={<BonusCardInfo bonus={bonus} />} />
          </li>)}
        </ul> : <p className="text-sm text-slate-300">Por ahora no hay bonos de carga disponibles.</p>}
    </section>;
  }}</HouseGate>;
}
