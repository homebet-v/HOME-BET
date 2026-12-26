import "server-only";

import { defaultAppearance, maxBannerLift, type Banner, type LoginBanner } from "./appearance";
import { supabaseRequest } from "./supabase";

export type LobbyBannerEntry = { id: string; alt: string; path?: string; videoPath?: string; liftPx?: number };
type BannerSettings = { version: string; banners: LobbyBannerEntry[] };

export const lobbyBannerSizeLimit = 3 * 1024 * 1024;
export const lobbyBannerImageTypes = "image/png,image/jpeg,image/webp";
export const lobbyBannerVideoSizeLimit = 12 * 1024 * 1024;
export const lobbyBannerVideoTypes = "video/mp4,video/webm";
export const lobbyBannerId = /^[a-z0-9][a-z0-9-]{0,71}$/;
const bannerFile = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$/;
const bannerVideoFile = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(mp4|webm)$/;

export function validLobbyBannerPath(casinoId: string, path: string) {
  return path.startsWith(`${casinoId}/`) && bannerFile.test(path.slice(casinoId.length + 1));
}

export function validLobbyBannerVideoPath(casinoId: string, path: string) {
  return path.startsWith(`${casinoId}/`) && bannerVideoFile.test(path.slice(casinoId.length + 1));
}

export function validBannerLift(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= maxBannerLift;
}

export async function houseLobbyBanners(casinoId: string, houseName: string, auth: { token: string } | "service") {
  const [settings] = await supabaseRequest<BannerSettings[]>(
    `/rest/v1/house_lobby_banner_settings?select=version,banners&casino_id=eq.${casinoId}&limit=1`, auth,
  );
  const defaults = defaultAppearance(houseName).banners;
  if (!settings) return { version: null, banners: defaults };
  const defaultsById = new Map(defaults.map((banner) => [banner.id, banner]));
  const banners = settings.banners.flatMap((entry): Banner[] => {
    const liftPx = validBannerLift(entry.liftPx) ? entry.liftPx : 0;
    const video = entry.videoPath && validLobbyBannerVideoPath(casinoId, entry.videoPath)
      ? new URL(`/storage/v1/object/public/house-banners/${entry.videoPath}`, process.env.NEXT_PUBLIC_SUPABASE_URL).href
      : undefined;
    if (entry.path && validLobbyBannerPath(casinoId, entry.path)) {
      const image = new URL(`/storage/v1/object/public/house-banners/${entry.path}`, process.env.NEXT_PUBLIC_SUPABASE_URL).href;
      return [{ id: entry.id, alt: entry.alt, image, path: entry.path, liftPx, ...(video ? { video, videoPath: entry.videoPath } : {}) }];
    }
    const original = defaultsById.get(entry.id);
    return original ? [{ ...original, alt: entry.alt, liftPx, ...(video ? { video, videoPath: entry.videoPath } : {}) }] : [];
  });
  return { version: settings.version, banners };
}

export async function houseLoginBanner(casinoId: string, auth: { token: string } | "service"): Promise<LoginBanner | null> {
  const [row] = await supabaseRequest<{ image_path: string; info_text: string }[]>(
    `/rest/v1/house_login_banner_settings?select=image_path,info_text&casino_id=eq.${casinoId}&limit=1`, auth,
  );
  return row && validLobbyBannerPath(casinoId, row.image_path)
    ? { image: new URL(`/storage/v1/object/public/house-banners/${row.image_path}`, process.env.NEXT_PUBLIC_SUPABASE_URL).href, info: row.info_text }
    : null;
}
