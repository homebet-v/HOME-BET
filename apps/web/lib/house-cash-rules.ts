import "server-only";
import { supabaseRequest } from "./supabase";

export type PlayerCashRules = { min_deposit_cents: number; first_withdrawal_deposit_cents: number; deposited_cents: number };
export type HouseCashRules = { min_deposit_cents: number; first_withdrawal_deposit_cents: number };

const none: PlayerCashRules = { min_deposit_cents: 0, first_withdrawal_deposit_cents: 0, deposited_cents: 0 };

/** The house minimum and how much this player has deposited. */
export async function playerCashRules(casinoId: string, playerId: string): Promise<PlayerCashRules> {
  const [rules] = await supabaseRequest<PlayerCashRules[]>("/rest/v1/rpc/player_cash_rules", "service", {
    target_casino: casinoId, target_player: playerId,
  });
  return rules ?? none;
}

/** Chips still missing before the first withdrawal; 0 when the player can withdraw. */
export function missingWithdrawalDeposit(rules: PlayerCashRules): number {
  return Math.max(0, rules.first_withdrawal_deposit_cents - rules.deposited_cents);
}

export async function houseCashRules(casinoId: string, auth: { token: string }): Promise<HouseCashRules> {
  const [rules] = await supabaseRequest<HouseCashRules[]>(
    `/rest/v1/house_cash_rules?select=min_deposit_cents,first_withdrawal_deposit_cents&casino_id=eq.${casinoId}`, auth,
  );
  return rules ?? { min_deposit_cents: 0, first_withdrawal_deposit_cents: 0 };
}
