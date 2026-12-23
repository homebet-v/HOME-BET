import { GameCatalog } from "@/components/game-catalog";
import { HouseGate } from "@/components/house-gate";
import { HouseGamesSkeleton } from "@/components/house-skeletons";
import { MissingHouse } from "@/components/missing-house";
import { casinoBySlug, publicHouseCatalog } from "@/lib/platform";
import { portalPlayer } from "@/lib/player-support";
import { PlayerLogin } from "@/components/player-profile";
import { defaultAppearance } from "@/lib/appearance";
import { houseLoginBanner } from "@/lib/house-lobby-banners";

async function Games({ slug }: { slug: string }) {
  const [house, player] = await Promise.all([casinoBySlug(slug), portalPlayer(slug)]);
  if (!house) return <MissingHouse slug={slug} />;

  if (house.status === "suspended") return <p className="p-4 text-sm text-zinc-400">La casa está suspendida y no muestra juegos.</p>;
  if (!player) return <PlayerLogin appearance={defaultAppearance(house.name)}
    bannerImage={await houseLoginBanner(house.id, "service").catch(() => null)}
    lead="Ingresá o registrate para acceder a los juegos de la casa." />;
  const games = await publicHouseCatalog(slug);

  return <div className="casino-catalog-scenery px-4 pt-4 sm:px-5" data-screen="casa-juegos">
    {games.length === 0 ? <p className="text-sm text-zinc-400">No hay juegos activos.</p> : <GameCatalog games={games} />}
  </div>;
}

export default function CasaGamesPage({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params} fallback={<HouseGamesSkeleton />}>{(slug) => <Games slug={slug} />}</HouseGate>;
}
