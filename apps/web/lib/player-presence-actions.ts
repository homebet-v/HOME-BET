"use server";

import { headers } from "next/headers";
import { playerHouseSession } from "./platform";
import { supabaseRequest } from "./supabase";

export async function recordPlayerPresence() {
  const request = await headers();
  const slug = request.get("x-homebet-slug");
  const account = slug && request.get("x-homebet-surface") === "casa" ? await playerHouseSession(slug) : null;
  if (!account) return false;
  return supabaseRequest<boolean>("/rest/v1/rpc/record_player_presence", account.session.auth, {
    target_casino: account.casino.id,
  });
}
