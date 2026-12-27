import "server-only";

import { isIP } from "node:net";
import { supabaseRequest } from "./supabase";

export type Restriction = "deposit" | "withdrawal" | "permanent" | "ip";
export type PortalRestrictions = {
  deposit_blocked: boolean;
  withdrawal_blocked: boolean;
  permanently_blocked: boolean;
  ip_blocked: boolean;
  disabled: boolean;
};
export type HousePlayerRestrictions = Omit<PortalRestrictions, "disabled"> & {
  has_ip: boolean; disabled_at: string | null; disabled_reason: string; disabled_by_name: string | null;
};

export function trustedPlayerIp(request: Headers) {
  if (process.env.VERCEL !== "1") return null;
  const ip = request.get("x-vercel-forwarded-for")?.trim() ?? "";
  return isIP(ip) ? ip : null;
}

export async function playerPortalRestrictions(casinoId: string, playerId: string | null, ip: string | null) {
  const [settings] = await supabaseRequest<PortalRestrictions[]>("/rest/v1/rpc/read_player_portal_restrictions", "service", {
    target_casino: casinoId, target_player: playerId, source_ip: ip,
  });
  if (!settings) throw new Error("No se pudo comprobar el acceso del jugador.");
  return settings;
}
