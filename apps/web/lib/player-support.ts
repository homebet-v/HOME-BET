import "server-only";
import type { WelcomeWallet } from "./welcome-bonus";

import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { playerAccount, playerHouseSession } from "./platform";
import { supabaseRequest } from "./supabase";
import { supportCookie, supportHeader, supportIdPattern, supportPath, supportTokenPattern } from "./support-path";
import { playerPortalRestrictions } from "./player-restrictions";

export const newSupportToken = () => randomBytes(32).toString("hex");
export const hashSupportToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function postedFromHost(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const url = new URL(origin);
    return (url.protocol === "https:" || url.protocol === "http:") && url.host === request.headers.get("host");
  } catch {
    return false;
  }
}

export const playerSupport = cache(async (slug: string) => {
  const id = (await headers()).get(supportHeader) ?? "";
  if (!supportIdPattern.test(id)) return null;
  const token = (await cookies()).get(supportCookie)?.value ?? "";
  if (!supportTokenPattern.test(token)) return null;
  const [row] = await supabaseRequest<{
    casino_id: string; casino_name: string; player_id: string;
    display_name: string | null; identity_number: string | null; verified_at: string | null; expires_at: string;
  }[]>("/rest/v1/rpc/read_player_support", "service", {
    target_slug: slug, support_id: id, credential: hashSupportToken(token),
  });
  if (!row) return null;
  return {
    id,
    base: supportPath(id),
    expiresAt: row.expires_at,
    casino: { id: row.casino_id, name: row.casino_name, slug, status: "active" as const },
    session: {
      auth: "service" as const,
      profile: {
        id: row.player_id, display_name: row.display_name,
        verified_at: row.verified_at, identity_number: row.identity_number,
      },
    },
  };
});

export const portalPlayer = cache(async (slug: string) => {
  const support = await playerSupport(slug);
  if (support) return support;
  const normal = await playerHouseSession(slug);
  return normal ? { ...normal, base: "" } : null;
});

export const portalAccount = cache(async (slug: string) => {
  const support = await playerSupport(slug);
  if (!support) {
    const normal = await playerAccount(slug);
    return normal ? { ...normal, base: "" } : null;
  }
  if (!support.session.profile.verified_at) return null;
  const [[wallet], restrictions] = await Promise.all([
    supabaseRequest<WelcomeWallet[]>(
      "/rest/v1/rpc/refresh_welcome_wallet", "service",
      { target_casino: support.casino.id, target_player: support.session.profile.id },
    ),
    playerPortalRestrictions(support.casino.id, support.session.profile.id, null),
  ]);
  return wallet ? { ...support, restrictions, balanceCents: wallet.total_cents, withdrawableCents: wallet.withdrawable_cents, welcomeBonus: wallet.welcome_bonus } : null;
});
