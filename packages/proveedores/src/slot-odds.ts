/**
 * Per-combination odds for the slot engines, set from the Home workshop.
 *
 * A table says how often each paying combination comes up ("1 in N spins").
 * It is the same for every bet, and the RTP shown to the player is computed
 * from it. Features outside the table (random free spins, random bonus,
 * scattered jackpots) keep the engine's own chance.
 */
export const ODDS_SCALE = 1_000_000_000;
export const MAX_ONE_IN = 100_000_000;
export const MIN_RTP_BPS = 8000;
export const MAX_RTP_BPS = 9800;

export type SlotCombo = {
  /** Stable key: "<symbol>x<count>". */
  id: string;
  symbol: number;
  count: number;
  /** The paytable multiplier, as the player reads it. */
  pays: number;
  /** Average multiplier actually paid when it comes up (several lines can share a prefix). */
  lineValue: number;
  /** Average value of the feature it also awards (bonus, free spins, jackpot). */
  featureValue: number;
  /** How often it comes up with the engine's built-in weights at 96%. */
  baseOneIn: number;
};
export type SlotOddsFixed = {
  scatterTickets: number; scatterValue: number;
  freeSpinTickets: number; freeSpinsValue: number;
  bonusTickets: number; bonusValue: number;
};
export type SlotOddsTable = { combos: readonly SlotCombo[]; fixed: SlotOddsFixed };
export type SlotOdds = Readonly<Record<string, number>>;
export type SlotOddsPlan = { normal: readonly number[]; free: readonly number[]; fixed: SlotOddsFixed; rtpBps: number };

export const comboId = (symbol: number, count: number) => `${symbol}x${count}`;
export const oddsTickets = (oneIn: number) => Math.round(ODDS_SCALE / oneIn);
const round2 = (value: number) => Math.round(value * 100) / 100;

export function baseOdds(table: SlotOddsTable): Record<string, number> {
  return Object.fromEntries(table.combos.map(combo => [combo.id, combo.baseOneIn]));
}

export function fixedRtp(fixed: SlotOddsFixed) {
  return (fixed.scatterTickets * fixed.scatterValue + fixed.freeSpinTickets * fixed.freeSpinsValue
    + fixed.bonusTickets * fixed.bonusValue) / ODDS_SCALE;
}

/** Share of the RTP each combination brings, as a fraction of the stake. */
export function comboShare(combo: SlotCombo, oneIn: number) {
  return oddsTickets(oneIn) * (combo.lineValue + combo.featureValue) / ODDS_SCALE;
}

export function oddsRtp(table: SlotOddsTable, odds: SlotOdds) {
  return table.combos.reduce((sum, combo) => sum + comboShare(combo, odds[combo.id]), fixedRtp(table.fixed));
}

/** Throws a message for the workshop when the table cannot be published. */
export function validateOdds(table: SlotOddsTable, odds: unknown): SlotOddsPlan {
  if (!odds || typeof odds !== "object" || Array.isArray(odds)) throw new Error("La tabla de probabilidades no es válida.");
  const values = odds as Record<string, unknown>;
  const ids = new Set(table.combos.map(combo => combo.id));
  if (Object.keys(values).some(key => !ids.has(key))) throw new Error("La tabla tiene combinaciones que este juego no tiene.");
  for (const combo of table.combos) {
    const value = values[combo.id];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 1 || value > MAX_ONE_IN || round2(value) !== value) {
      throw new Error(`Revisá ${combo.id}: tiene que salir entre 1 de cada 1 y 1 de cada ${MAX_ONE_IN.toLocaleString("es-PY")} giros, con hasta dos decimales.`);
    }
  }
  const normal = table.combos.map(combo => oddsTickets(values[combo.id] as number));
  const { fixed } = table;
  if (normal.reduce((sum, tickets) => sum + tickets, 0) + fixed.scatterTickets + fixed.freeSpinTickets + fixed.bonusTickets > ODDS_SCALE) {
    throw new Error("Las combinaciones salen más seguido de lo posible: la suma pasa del 100% de los giros.");
  }
  const rtpBps = Math.round(oddsRtp(table, values as SlotOdds) * 10000);
  if (rtpBps < MIN_RTP_BPS || rtpBps > MAX_RTP_BPS) throw new Error("El RTP tiene que quedar entre 80% y 98%.");
  // Free spins pay their lines at 100%, without features, as the engines always did.
  const freeValue = table.combos.reduce((sum, combo, index) => sum + normal[index] * combo.lineValue, 0);
  const free = normal.map(tickets => Math.floor(ODDS_SCALE * tickets / freeValue));
  if (free.reduce((sum, tickets) => sum + tickets, 0) > ODDS_SCALE) throw new Error("La tabla de los giros gratis no es válida.");
  return { normal, free, fixed, rtpBps };
}

/** Index of the combination a ticket in [0, ODDS_SCALE) lands on, or -1, with the end of the table. */
export function pickCombo(tickets: readonly number[], ticket: number) {
  let threshold = 0;
  for (let index = 0; index < tickets.length; index++) {
    threshold += tickets[index];
    if (ticket < threshold) return { index, threshold };
  }
  return { index: -1, threshold };
}

/** Base "1 in N" from an engine's built-in weight, rounded for the workshop. */
export function baseOneIn(probability: number) {
  return Math.max(1, round2(1 / probability));
}
