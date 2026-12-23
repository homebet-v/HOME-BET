import { CasinoLobby } from "@/components/casino-lobby";
import { defaultAppearance } from "@/lib/appearance";
import { HouseGate } from "@/components/house-gate";
import { HouseHomeSkeleton } from "@/components/house-skeletons";
import { MissingHouse } from "@/components/missing-house";
import { houseLobbyBanners } from "@/lib/house-lobby-banners";
import { casinoBySlug, publicHouseCatalog } from "@/lib/platform";
import { portalPlayer } from "@/lib/player-support";

async function Lobby({ slug }: { slug: string }) {
  const [house, player] = await Promise.all([casinoBySlug(slug), portalPlayer(slug)]);
  if (!house) return <MissingHouse slug={slug} />;

  if (house.status === "suspended") return <p className="text-sm text-zinc-400">Esta casa está suspendida.</p>;
  const [games, settings] = await Promise.all([
    player ? publicHouseCatalog(slug) : Promise.resolve([]),
    houseLobbyBanners(house.id, house.name, "service").catch(() => null),
  ]);
  const appearance = defaultAppearance(house.name);
  return <CasinoLobby appearance={{ ...appearance, banners: settings?.banners ?? appearance.banners }} games={games} framed={false} />;
}

export default function CasaHomePage({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params} fallback={<HouseHomeSkeleton />}>{(slug) => <Lobby slug={slug} />}</HouseGate>;
}
