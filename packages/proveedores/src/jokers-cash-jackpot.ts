import type { RandomInt, SlotRound } from "@homebet/proveedores/engine";

export const cashJackpotTiers = [
  { name: "Grand", multiplier: 150 },
  { name: "Mega", multiplier: 100 },
  { name: "Maxi", multiplier: 50 },
  { name: "Major", multiplier: 25 },
  { name: "Minor", multiplier: 15 },
  { name: "Mini", multiplier: 8 },
] as const;

export type CashJackpotTier = typeof cashJackpotTiers[number];
export type CashJackpotMultiplier = CashJackpotTier["multiplier"];
export const cashJackpotAverageMultiplier = cashJackpotTiers.reduce((sum, tier) => sum + tier.multiplier, 0) / cashJackpotTiers.length;

export function isCashJackpotTrigger(round: Pick<SlotRound, "grid">) {
  return round.grid.filter(symbol => symbol === 7).length >= 3;
}

export function createCashJackpotDemoBoard(randomInt: RandomInt): CashJackpotTier[] {
  // Two of every tier and a third copy of three different tiers.
  const board = [...cashJackpotTiers, ...cashJackpotTiers];
  const candidates = [...cashJackpotTiers];
  while (board.length < 15) {
    const [tier] = candidates.splice(randomInt(candidates.length), 1);
    board.push(tier);
  }
  for (let index = board.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [board[index], board[other]] = [board[other], board[index]];
  }
  return board;
}

export function firstCashJackpotMatch(revealed: readonly CashJackpotTier[]) {
  const counts = new Map<CashJackpotTier["name"], number>();
  for (const tier of revealed) {
    const count = (counts.get(tier.name) ?? 0) + 1;
    if (count === 3) return tier;
    counts.set(tier.name, count);
  }
  return undefined;
}
