import "server-only";

import { signedHouseDocument, supabaseRequest } from "./supabase";

export type WelcomePopup = {
  id: string;
  version: string;
  name: string;
  image_alt: string;
  image_path: string;
  enabled: boolean;
  frequency: "once" | "login";
  priority: number;
  starts_at: string | null;
  ends_at: string | null;
};

export const welcomePopupIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const welcomePopupFields = "id,version,name,image_alt,image_path,enabled,frequency,priority,starts_at,ends_at";

export function welcomePopupImage(house: string, popup: Pick<WelcomePopup, "id" | "image_path">) {
  const prefix = `${house}/welcome/${popup.id}/`;
  if (!popup.image_path.startsWith(prefix) ||
      !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(popup.image_path.slice(prefix.length))) return null;
  return signedHouseDocument(popup.image_path, 3600).catch(() => null);
}

export async function nextWelcomePopup(house: string, auth: { token: string }) {
  const [row] = await supabaseRequest<Pick<WelcomePopup, "id" | "version" | "image_path" | "image_alt">[]>(
    "/rest/v1/rpc/next_house_welcome_popup", auth, { house },
  );
  if (!row) return null;
  const imageUrl = await welcomePopupImage(house, row);
  return imageUrl ? { id: row.id, version: row.version, alt: row.image_alt, imageUrl } : null;
}
