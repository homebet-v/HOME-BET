export const HOUSE_CHIPS = [500, 1_000, 2_000, 5_000, 10_000, 20_000, 50_000, 75_000, 100_000] as const;
export const HOUSE_BETS = HOUSE_CHIPS.map(chips => chips * 100);
