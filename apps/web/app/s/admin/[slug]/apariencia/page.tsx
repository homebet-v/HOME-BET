import { adminPageSession, HouseGate } from "@/components/house-gate";
import { MissingHouse } from "@/components/missing-house";
import { AppearanceEditor } from "@/components/appearance-editor";
import { ShowcaseSettings } from "@/components/showcase-settings";
import { houseShowcaseTimer } from "@/lib/game-showcase";
import { houseLobbyBanners, houseLoginBanner } from "@/lib/house-lobby-banners";
import { publicHouseCatalog } from "@/lib/platform";

export const metadata = { title: "Apariencia · Mi casino" };
async function Editor({ slug }: { slug: string }) {
  const account = await adminPageSession(slug);
  if (!account) return <MissingHouse slug={slug} />;
  const { casino, session } = account;
  const [games, banners, loginBanner, showTimer] = await Promise.all([
    publicHouseCatalog(slug),
    houseLobbyBanners(casino.id, casino.name, session.auth).catch(() => null),
    houseLoginBanner(casino.id, session.auth).catch(() => undefined),
    houseShowcaseTimer(casino.id, session.auth).catch(() => undefined),
  ]);
  return <><AppearanceEditor key={slug} name={casino.name} games={games} bannerSettings={banners} canPublish={casino.status === "active" && banners !== null} loginBanner={loginBanner ?? null} canPublishLoginBanner={casino.status === "active" && loginBanner !== undefined} />
    <ShowcaseSettings showTimer={showTimer} canEdit={casino.status === "active"} /></>;
}
export default function AppearancePage({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{(slug) => <Editor slug={slug} />}</HouseGate>;
}
