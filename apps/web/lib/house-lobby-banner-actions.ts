"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { defaultAppearance } from "./appearance";
import { lobbyBannerId, lobbyBannerImageTypes, lobbyBannerSizeLimit, validBannerLift, validLobbyBannerPath, type LobbyBannerEntry } from "./house-lobby-banners";
import { adminSession } from "./platform";
import { supabaseRequest, uploadHouseBanner } from "./supabase";

const versionPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function bannerAdmin() {
  const request = await headers();
  const slug = request.get("x-homebet-slug");
  const account = slug && request.get("x-homebet-surface") === "admin" ? await adminSession(slug) : null;
  return account?.casino.status === "active" ? account : null;
}

export async function uploadLobbyBanner(form: FormData) {
  const account = await bannerAdmin();
  if (!account) return { ok: false as const, message: "No tenés permiso para editar los banners de esta casa." };
  const file = form.get("image");
  if (!(file instanceof File) || !file.size || file.size > lobbyBannerSizeLimit || !lobbyBannerImageTypes.split(",").includes(file.type)) {
    return { ok: false as const, message: "Elegí un banner PNG, JPG o WebP de hasta 3 MB." };
  }
  try {
    const path = await uploadHouseBanner(`${account.casino.id}/${randomUUID()}`, file, lobbyBannerSizeLimit);
    return { ok: true as const, path };
  } catch {
    return { ok: false as const, message: "No se pudo subir el banner. Revisá el archivo y volvé a intentar." };
  }
}

export async function publishLobbyBanners(slides: LobbyBannerEntry[], version: string | null) {
  const account = await bannerAdmin();
  if (!account) return { ok: false as const, message: "No tenés permiso para publicar los banners de esta casa." };
  if (!Array.isArray(slides) || slides.length > 5 || (version !== null && (typeof version !== "string" || !versionPattern.test(version)))) {
    return { ok: false as const, message: "Revisá la lista de banners antes de publicar." };
  }
  const { casino, session } = account;
  const builtIn = new Set(defaultAppearance(casino.name).banners.map((banner) => banner.id));
  const ids = new Set<string>();
  for (const slide of slides) {
    if (!slide || typeof slide.id !== "string" || !lobbyBannerId.test(slide.id) || ids.has(slide.id) ||
        typeof slide.alt !== "string" || slide.alt.length > 100 ||
        (slide.liftPx !== undefined && !validBannerLift(slide.liftPx)) ||
        (slide.path === undefined ? !builtIn.has(slide.id) : typeof slide.path !== "string" || !validLobbyBannerPath(casino.id, slide.path))) {
      return { ok: false as const, message: "Uno de los banners no es válido." };
    }
    ids.add(slide.id);
  }
  try {
    const saved = await supabaseRequest<string | null>("/rest/v1/rpc/publish_house_lobby_banners", session.auth, {
      target_casino: casino.id, expected_version: version,
      slides: slides.map(({ id, alt, path, liftPx }) => ({ id, alt, path, liftPx })),
    });
    if (!saved) return { ok: false as const, message: "Los banners cambiaron en otra sesión. Recargá el panel y revisá los cambios." };
    revalidatePath(`/s/admin/${casino.slug}/apariencia`);
    revalidatePath(`/s/casa/${casino.slug}`);
    return { ok: true as const, version: saved };
  } catch {
    return { ok: false as const, message: "No se pudieron publicar los banners. Volvé a intentar." };
  }
}
