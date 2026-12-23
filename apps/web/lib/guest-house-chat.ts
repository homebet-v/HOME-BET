import "server-only";

import { createHash } from "node:crypto";
import { cookies, headers } from "next/headers";
import { authenticatedUser, casinoBySlug } from "./platform";
import { playerPortalRestrictions, trustedPlayerIp } from "./player-restrictions";
import { supportHeader } from "./support-path";
import { supabaseRequest } from "./supabase";

export const guestChatCookie = "hb-guest-chat";
export const guestChatTokenPattern = /^[0-9a-f]{64}$/;
export const guestChatHash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function guestChatHouse(slug: string) {
  const request = await headers();
  if (request.get("x-homebet-surface") !== "casa" || request.get("x-homebet-slug") !== slug || request.has(supportHeader)) return null;
  const [casino, user] = await Promise.all([casinoBySlug(slug), authenticatedUser()]);
  if (user || casino?.status !== "active") return null;
  const ip = trustedPlayerIp(request);
  const restrictions = await playerPortalRestrictions(casino.id, null, ip);
  if (restrictions.ip_blocked) return null;
  return { casino, ip, host: request.get("host") ?? "" };
}

export async function guestChatIdentity(slug: string) {
  const house = await guestChatHouse(slug);
  if (!house) return null;
  const token = (await cookies()).get(guestChatCookie)?.value;
  if (!token || !guestChatTokenPattern.test(token)) return { ...house, guestId: null };
  const [guest] = await supabaseRequest<{ id: string }[]>(
    `/rest/v1/house_chat_guests?select=id&casino_id=eq.${house.casino.id}&credential_hash=eq.${guestChatHash(token)}&limit=1`, "service",
  );
  return { ...house, guestId: guest?.id ?? null };
}
