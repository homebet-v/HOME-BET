import "server-only";
import { maskPlayerName, type ReferralOverview, type ReferralRules, type ReferralStatus } from "./referrals";
import { supabaseRequest } from "./supabase";

/** What a player sees. Other players' names leave the server masked. */
export async function playerReferralOverview(casinoId: string, playerId: string): Promise<ReferralOverview | null> {
  const overview = await supabaseRequest<ReferralOverview | null>("/rest/v1/rpc/player_referral_overview", "service", {
    target_casino: casinoId, target_player: playerId,
  });
  if (!overview) return null;
  return {
    ...overview,
    referred_by: overview.referred_by && { ...overview.referred_by, name: maskPlayerName(overview.referred_by.name) },
    referrals: overview.referrals.map((referral) => ({ ...referral, name: maskPlayerName(referral.name) })),
  };
}

export async function houseReferralRules(casinoId: string, auth: { token: string }) {
  const [rules] = await supabaseRequest<ReferralRules[]>(
    `/rest/v1/referral_rules?select=enabled,min_deposit_cents,expiry_days,monthly_limit,referrer_mode,referrer_value,referrer_cap_cents,referred_mode,referred_value,referred_cap_cents&casino_id=eq.${casinoId}`,
    auth,
  );
  return rules ?? null;
}

export type HouseReferral = {
  id: string; status: ReferralStatus; linked_at: string; expires_at: string; paid_at: string | null; note: string;
  referrer_name: string | null; referrer_number: number | null; referred_name: string | null; referred_number: number | null;
  deposit_cents: number | null; referrer_reward_cents: number; referred_reward_cents: number;
};

export function houseReferrals(casinoId: string, auth: { token: string }) {
  return supabaseRequest<HouseReferral[]>("/rest/v1/rpc/house_referrals", auth, { target_casino: casinoId });
}
