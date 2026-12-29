"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { defaultAppearance } from "./appearance";
import { houseLoginBanner, lobbyBannerId, lobbyBannerImageTypes, lobbyBannerSizeLimit, lobbyBannerVideoSizeLimit, lobbyBannerVideoTypes, validBannerLift, validLobbyBannerPath, validLobbyBannerVideoPath, type LobbyBannerEntry } from "./house-lobby-banners";
import { adminSession } from "./platform";
import { supabaseRequest, uploadHouseBanner, uploadHouseBannerVideo } from "./supabase";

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

export async function uploadLobbyBannerVideo(form: FormData) {
  const account = await bannerAdmin();
  if (!account) return { ok: false as const, message: "No tenés permiso para editar los banners de esta casa." };
  const file = form.get("video");
  if (!(file instanceof File) || !file.size || file.size > lobbyBannerVideoSizeLimit || !lobbyBannerVideoTypes.split(",").includes(file.type)) {
    return { ok: false as const, message: "Elegí un video MP4 o WebM de hasta 12 MB." };
  }
  try {
    const path = await uploadHouseBannerVideo(`${account.casino.id}/${randomUUID()}`, file, lobbyBannerVideoSizeLimit);
    return { ok: true as const, path };
  } catch {
    return { ok: false as const, message: "No se pudo subir el video. Revisá el archivo y volvé a intentar." };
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
        (slide.path === undefined ? !builtIn.has(slide.id) : typeof slide.path !== "string" || !validLobbyBannerPath(casino.id, slide.path)) ||
        (slide.videoPath !== undefined && (typeof slide.videoPath !== "string" || !validLobbyBannerVideoPath(casino.id, slide.videoPath)))) {
      return { ok: false as const, message: "Uno de los banners no es válido." };
    }
    ids.add(slide.id);
  }
  try {
    const saved = await supabaseRequest<string | null>("/rest/v1/rpc/publish_house_lobby_banners", session.auth, {
      target_casino: casino.id, expected_version: version,
      slides: slides.map(({ id, alt, path, videoPath, liftPx }) => ({ id, alt, path, videoPath, liftPx })),
    });
    if (!saved) return { ok: false as const, message: "Los banners cambiaron en otra sesión. Recargá el panel y revisá los cambios." };
    revalidatePath(`/s/admin/${casino.slug}/apariencia`);
    revalidatePath(`/s/casa/${casino.slug}`);
    return { ok: true as const, version: saved };
  } catch {
    return { ok: false as const, message: "No se pudieron publicar los banners. Volvé a intentar." };
  }
}

export async function saveLoginBanner(form: FormData) {
  const account = await bannerAdmin();
  if (!account) return { ok: false as const, message: "No tenés permiso para editar el banner de ingreso." };
  const remove = form.get("remove") === "true";
  const file = form.get("image");
  const info = form.get("info");
  if (typeof info !== "string" || info.length > 3000) return { ok: false as const, message: "La información admite hasta 3.000 caracteres." };
  if (!remove && file !== null && (!(file instanceof File) || !file.size || file.size > lobbyBannerSizeLimit || !lobbyBannerImageTypes.split(",").includes(file.type))) {
    return { ok: false as const, message: "Elegí una imagen PNG, JPG o WebP de hasta 3 MB." };
  }
  const { casino, session } = account;
  try {
    const path = !remove && file instanceof File ? await uploadHouseBanner(`${casino.id}/${randomUUID()}`, file, lobbyBannerSizeLimit) : null;
    const saved = await supabaseRequest<boolean>("/rest/v1/rpc/publish_house_login_banner_details", session.auth, {
      target_casino: casino.id, asset: path, replace_asset: remove || path !== null, info: info.trim(),
    });
    if (!saved) return { ok: false as const, message: "Subí una imagen para publicar la información." };
    revalidatePath(`/s/admin/${casino.slug}/apariencia`);
    revalidatePath(`/s/casa/${casino.slug}/cuenta`);
    revalidatePath(`/s/casa/${casino.slug}/retiros`);
    revalidatePath(`/s/casa/${casino.slug}`, "layout");
    const banner = await houseLoginBanner(casino.id, session.auth);
    return { ok: true as const, banner, message: remove ? "Se restauró el banner predeterminado." : "Banner de ingreso e información publicados." };
  } catch {
    return { ok: false as const, message: "No se pudo guardar el banner. Volvé a intentar." };
  }
}

const homeOptionLabels = {
  timer: ["La barra de tiempo se muestra en el inicio.", "La barra de tiempo quedó oculta."],
  providers: ["Los proveedores se muestran en el inicio.", "Los proveedores quedaron ocultos en el inicio."],
} as const;

/** Turns one of the home page options on or off: the timer bar under "Juegos nuevos" or the provider strip. */
export async function saveHomeOption(option: keyof typeof homeOptionLabels, visible: boolean) {
  const account = await bannerAdmin();
  if (!account || typeof visible !== "boolean" || !Object.hasOwn(homeOptionLabels, option))
    return { ok: false as const, message: "No tenés permiso para cambiar la apariencia de esta casa." };
  const { casino, session } = account;
  try {
    await supabaseRequest<boolean>("/rest/v1/rpc/set_house_home_option", session.auth, { target_casino: casino.id, home_option: option, visible });
    revalidatePath(`/s/admin/${casino.slug}/apariencia`);
    revalidatePath(`/s/casa/${casino.slug}`);
    return { ok: true as const, message: homeOptionLabels[option][visible ? 0 : 1] };
  } catch {
    return { ok: false as const, message: "No se pudo guardar. Volvé a intentar." };
  }
}
