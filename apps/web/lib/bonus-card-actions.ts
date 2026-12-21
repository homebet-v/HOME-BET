"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { bonusArtworkPath, bonusImageTypes, maxBonusImageSize, maxBonusTermsLength, normalizeBonusCard } from "./bonus-card";
import { adminSession } from "./platform";
import { deleteHouseDocument, signedHouseDocument, supabaseRequest, uploadHouseDocument } from "./supabase";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
type CardRow = { card_image_path: string | null; card_version: string | null };

export async function saveDepositBonusCard(data: FormData) {
  const request = await headers();
  const slug = request.get("x-homebet-slug");
  const account = slug && request.get("x-homebet-surface") === "admin" ? await adminSession(slug) : null;
  if (account?.casino.status !== "active") return { ok: false as const, message: "No tenés acceso para editar esta tarjeta." };

  const bonusId = data.get("bonusId");
  const expected = data.get("version");
  const designValue = data.get("design");
  const termsValue = data.get("terms");
  const file = data.get("image");
  if (typeof bonusId !== "string" || !uuid.test(bonusId) || typeof expected !== "string" ||
    (expected && !uuid.test(expected)) || typeof designValue !== "string" || designValue.length > 2048) {
    return { ok: false as const, message: "La tarjeta no es válida." };
  }
  if (termsValue !== null && (typeof termsValue !== "string" || termsValue.length > maxBonusTermsLength)) {
    return { ok: false as const, message: "Las reglas del bono admiten hasta 3.000 caracteres." };
  }
  const terms = typeof termsValue === "string" ? termsValue.trim() : null;
  const upload = file instanceof File && file.size > 0 ? file : null;
  if (upload && (upload.size > maxBonusImageSize || !bonusImageTypes.split(",").includes(upload.type))) {
    return { ok: false as const, message: "Elegí una imagen JPG, PNG o WebP de hasta 3 MB." };
  }

  const { casino, session } = account;
  const path = `/rest/v1/deposit_bonuses?id=eq.${bonusId}&casino_id=eq.${casino.id}&deleted_at=is.null`;
  const stale = { ok: false as const, message: "Esta tarjeta se actualizó en otra sesión. Recargá la página antes de volver a guardar." };
  try {
    const design = normalizeBonusCard(JSON.parse(designValue));
    const [previous] = await supabaseRequest<CardRow[]>(`${path}&select=card_image_path,card_version`, session.auth);
    if (!previous) return { ok: false as const, message: "El bono no está disponible en esta casa." };
    if ((previous.card_version ?? "") !== expected) return stale;

    const oldImage = bonusArtworkPath(casino.id, bonusId, previous.card_image_path);
    const newImage = upload ? await uploadHouseDocument(`${casino.id}/bonuses/${bonusId}/${randomUUID()}`, upload, maxBonusImageSize) : null;
    const imagePath = newImage ?? (data.has("removeImage") ? null : oldImage);
    const version = randomUUID();
    const [saved] = await supabaseRequest<CardRow[]>(
      `${path}&card_version=${expected ? `eq.${expected}` : "is.null"}&select=card_image_path,card_version`,
      session.auth, { card_design: design, card_image_path: imagePath, card_version: version,
        ...(terms !== null ? { terms_text: terms } : {}) },
      "PATCH", { Prefer: "return=representation" },
    );
    if (!saved) {
      if (newImage) await deleteHouseDocument(newImage).catch(() => {});
      return stale;
    }
    if (oldImage && oldImage !== imagePath) await deleteHouseDocument(oldImage).catch(() => {});
    revalidatePath(`/s/admin/${casino.slug}/bonos`);
    revalidatePath(`/s/casa/${casino.slug}/bonos`);
    const imageUrl = imagePath ? await signedHouseDocument(imagePath, 3600).catch(() => null) : null;
    return { ok: true as const, design, version, imageUrl, terms, message: "Tarjeta guardada." };
  } catch {
    return { ok: false as const, message: "No se pudo guardar la tarjeta. Revisá la imagen y volvé a intentar." };
  }
}
