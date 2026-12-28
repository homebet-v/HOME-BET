/** Edition II: 5×3, 25 fixed lines. Demo credits only. */
import type { RandomInt, SlotSession } from "@homebet/proveedores/engine";
import { createFiveReelEngine, secureRandomInt } from "@homebet/proveedores/engine-five-reels";
import { cashJackpotAverageMultiplier } from "@homebet/proveedores/jokers-cash-jackpot";
export { BETS, FREE_SPINS_AWARD, newSession, settleBonus } from "@homebet/proveedores/engine";
const COLUMNS = 5;
const PAYTABLE = [[1,2,5],[2,5,10],[5,10,25],[10,25,50],[20,50,100],[50,100,250]] as const;
// Smooth paths: moving between adjacent reels never skips the middle row.
const startingRows = [[1,1,1], [0,0,0], [2,2,2], [0,1,2], [2,1,0]];
const otherRows = Array.from({ length: 27 }, (_, i) => [Math.floor(i / 9), Math.floor(i / 3) % 3, i % 3])
  .filter(rows => Math.abs(rows[1] - rows[0]) <= 1 && Math.abs(rows[2] - rows[1]) <= 1)
  .filter(rows => !startingRows.some(first => first.every((row, column) => row === rows[column])));
const mirroredRows = [...startingRows, ...otherRows].map(([a,b,c]) => [a,b,c,b,a]);
const additionalRows = [
  [1,1,1,0,0], [0,0,0,0,1], [2,2,2,2,1],
  [0,1,2,2,2], [2,1,0,0,0], [0,0,1,1,1],
  [2,2,1,1,1], [1,0,0,0,0],
];
const PAYLINES: readonly (readonly number[])[] = [...mirroredRows, ...additionalRows].map(rows => rows.map((row, column) => row * COLUMNS + column));

const engine = createFiveReelEngine({ rows: 3, paylines: PAYLINES, paytable: PAYTABLE });
export { COLUMNS, PAYLINES, PAYTABLE };
export const { ROWS, SYMBOL_WEIGHTS, COUNT_WEIGHTS, OUTCOMES, TICKET_COUNT, FEATURE_TICKETS, ODDS, evaluateGrid, expectedRtp, spin } = engine;

const jokersConfig = {
  rows: 3 as const,
  paylines: PAYLINES.slice(0, startingRows.length),
  specialSymbolsPay: true,
  freeSpinsEnabled: false,
  paytable: [
    [1, 4, 8, 40],       // Gema azul
    [0, 4, 8, 40],       // Diamante celeste
    [0, 4, 10, 40],      // Diamante rojo
    [0, 4, 10, 40],      // Botas
    [0, 10, 40, 200],    // Malabares
    [0, 10, 40, 200],    // Laúd
    [0, 20, 200, 1000],  // Joker
    [0, 10, 50, 250],    // Bonus
  ],
};

export const jokersEngine = createFiveReelEngine(jokersConfig);
export const jokersCashEngine = createFiveReelEngine({ ...jokersConfig, jackpotAverageMultiplier: cashJackpotAverageMultiplier });

export const OLYMPUS_WHEEL_MULTIPLIERS = [1, 2, 3, 5] as const;

/** Olympus Gold II workshop trial. Each spin can trigger one wheel or one cascade. */
export function spinOlympus(session: SlotSession, bet: number, rtp: number, bets: readonly number[], rng: RandomInt = secureRandomInt): SlotSession {
  const next = spin(session, bet, rtp, rng, bets);
  const round = next.lastRound!;
  const lyreLine = round.wins.reduce<(typeof round.wins)[number] | undefined>((best, win) =>
    win.symbol === 1 && (win.count ?? 0) >= 4 && (!best || win.multiplier > best.multiplier) ? win : best,
  undefined);
  if (lyreLine) {
    const multiplier = OLYMPUS_WHEEL_MULTIPLIERS[rng(OLYMPUS_WHEEL_MULTIPLIERS.length)];
    if (multiplier === undefined) throw new Error("Multiplicador de la rueda inválido.");
    const extraCents = (multiplier - 1) * lyreLine.multiplier * round.betCents;
    const payoutCents = round.payoutCents + extraCents;
    const balanceCents = next.balanceCents + extraCents;
    const totalPaidCents = next.totalPaidCents + extraCents;
    if (![payoutCents, balanceCents, totalPaidCents].every(Number.isSafeInteger)) throw new Error("El importe supera el rango permitido.");
    return {
      ...next, balanceCents, totalPaidCents,
      lastRound: { ...round, payoutCents, wheel: { line: lyreLine.line, multiplier, extraCents } },
    };
  }

  const removed = new Set(round.wins.filter(win => win.symbol <= 2)
    .flatMap(win => [...(win.cells ?? PAYLINES[win.line].slice(0, win.count))]));
  if (removed.size === 0) return next;

  const grid = [...round.grid];
  const fallRows = Array<number>(grid.length).fill(0);
  for (let column = 0; column < COLUMNS; column++) {
    let destinationRow = ROWS - 1;
    for (let row = ROWS - 1; row >= 0; row--) {
      const source = row * COLUMNS + column;
      if (removed.has(source)) continue;
      const destination = destinationRow * COLUMNS + column;
      grid[destination] = round.grid[source];
      fallRows[destination] = destinationRow - row;
      destinationRow--;
    }
    const incoming = destinationRow + 1;
    for (; destinationRow >= 0; destinationRow--) {
      const cell = destinationRow * COLUMNS + column;
      const symbol = rng(6);
      if (!Number.isInteger(symbol) || symbol < 0 || symbol > 5) throw new Error("Símbolo de caída inválido.");
      grid[cell] = symbol;
      fallRows[cell] = incoming;
    }
  }
  const wins = evaluateGrid(grid);
  const payout = wins.reduce((sum, win) => sum + win.multiplier * round.betCents, 0);
  const balanceCents = next.balanceCents + payout;
  const totalPaidCents = next.totalPaidCents + payout;
  if (![balanceCents, totalPaidCents].every(Number.isSafeInteger)) throw new Error("El importe supera el rango permitido.");
  return {
    ...next,
    balanceCents,
    totalPaidCents,
    lastRound: {
      ...round, grid, wins, payoutCents: round.payoutCents + payout,
      cascade: { initialGrid: round.grid, removedCells: [...removed], fallRows, payoutCents: payout },
    },
  };
}
