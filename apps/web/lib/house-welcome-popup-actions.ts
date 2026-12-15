"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { welcomePopupIdPattern, type WelcomePopup } from "./house-welcome-popups";
import { adminSession, casinoBySlug } from "./platform";
import { deleteHouseDocument, sessionCookie, supabaseRequest, uploadHouseDocument } from "./supabase";
import { supportHeader } from "./support-path";

const imageLimit = 3_000_000;
const dateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export async function saveWelcomePopup(form: FormData) {
  const request = await headers();
  const slug = request.get("x-homebet-slug");
  const account = slug && request.get("x-homebet-surface") === "admin" ? await adminSession(slug) : null;
  if (account?.casino.status !== "active") return { ok: false, message: "No tenés acceso para editar anuncios de esta casa." };

  const id = String(form.get("id") ?? "");
  const expectedVersion = String(form.get("version") ?? "");
  const name = String(form.get("name") ?? "").trim();
  const alt = String(form.get("alt") ?? "").trim();
  const frequency = form.get("frequency");
  const priority = String(form.get("priority") ?? "");
  const schedule = form.get("schedule");
  const starts = schedule === "manual" ? "" : String(form.get("starts") ?? "");
  const ends = schedule === "manual" ? "" : String(form.get("ends") ?? "");
  const file = form.get("image");
  const image = file instanceof File && file.size > 0 ? file : null;

  if ((id && (!welcomePopupIdPattern.test(id) || !welcomePopupIdPattern.test(expectedVersion))) ||
      !name || name.length > 80 || alt.length > 500 || !/^\d{1,3}$/.test(priority) || Number(priority) > 100 ||
      (frequency !== "once" && frequency !== "login") || (starts && !dateTime.test(starts)) ||
      (ends && !dateTime.test(ends)) || (starts && ends && ends <= starts)) {
    return { ok: false, message: "Revisá el nombre, la prioridad y las fechas del anuncio." };
  }
  if ((!id && !image) || (image && (image.size > imageLimit || !["image/jpeg", "image/png", "image/webp"].includes(image.type)))) {
    return { ok: false, message: "Elegí una imagen JPG, PNG o WebP de hasta 3 MB." };
  }
  if (schedule === "scheduled" && !starts && !ends) {
    return { ok: false, message: "Indicá una fecha de inicio o de cierre, o elegí «Hasta que lo desactive»." };
  }

  const { casino, session } = account;
  const popupId = id || randomUUID();
  const version = randomUUID();
  const collection = "/rest/v1/house_welcome_popups";
  const path = `${collection}?casino_id=eq.${casino.id}&id=eq.${popupId}&version=eq.${expectedVersion}`;
  const conflict = { ok: false, message: "El anuncio cambió en otra sesión. Recargá la página y volvé a intentar." };

  try {
    const previous = id ? (await supabaseRequest<Pick<WelcomePopup, "image_path">[]>(`${path}&select=image_path`, session.auth))[0] : null;
    if (id && !previous) return conflict;
    const newImage = image ? await uploadHouseDocument(`${casino.id}/welcome/${popupId}/${version}`, image, imageLimit) : null;
    const fields = {
      name, image_alt: alt, image_path: newImage ?? previous?.image_path, version,
      enabled: form.has("enabled"), frequency, priority: Number(priority), starts_at: starts || null, ends_at: ends || null,
    };
    const [saved] = await supabaseRequest<{ id: string }[]>(
      id ? `${path}&select=id` : `${collection}?select=id`,
      session.auth, id ? fields : { ...fields, id: popupId, casino_id: casino.id },
      id ? "PATCH" : "POST", { Prefer: "return=representation" },
    );
    if (!saved) {
      if (newImage) await deleteHouseDocument(newImage).catch(() => {});
      return conflict;
    }
    if (newImage && previous) await deleteHouseDocument(previous.image_path).catch(() => {});
    revalidatePath(`/s/admin/${casino.slug}/anuncios`);
    revalidatePath(`/s/casa/${casino.slug}`, "layout");
    return { ok: true, message: "Anuncio guardado." };
  } catch {
    return { ok: false, message: "No se pudo guardar el anuncio. Revisá la imagen y volvé a intentar." };
  }
}

export async function claimWelcomePopup(id: string, version: string) {
  if (!welcomePopupIdPattern.test(id) || !welcomePopupIdPattern.test(version)) return false;
  const [request, jar] = await Promise.all([headers(), cookies()]);
  const slug = request.get("x-homebet-slug");
  const token = jar.get(sessionCookie.access)?.value;
  if (!slug || !token || request.has(supportHeader) || request.get("x-homebet-surface") !== "casa") return false;
  const house = await casinoBySlug(slug);
  if (house?.status !== "active") return false;
  // The RPC checks the JWT, the player's house and whether this session can show the ad.
  return supabaseRequest<boolean>("/rest/v1/rpc/claim_house_welcome_popup", { token }, {
    house: house.id, popup: id, expected_version: version,
  });
}
