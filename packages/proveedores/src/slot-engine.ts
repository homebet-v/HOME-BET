/** Motor demo 3x3. Importes enteros en centésimos. No tiene acceso a dinero real. */
import { baseOneIn, comboId, ODDS_SCALE, pickCombo, type SlotOddsPlan, type SlotOddsTable } from "@homebet/proveedores/odds";
export type RandomInt = (exclusiveMax: number) => number;
export const BETS = [1000, 2500, 5000, 10000, 25000, 50000] as const;
export const PAYLINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 4, 8], [6, 4, 2]] as const;
export const MULTIPLIERS = [1, 2, 5, 10, 20, 50] as const;
export const WIN_WEIGHTS = [50, 25, 15, 6, 3, 1] as const;
export const TICKET_COUNT = 3450000;
export const FEATURE_TICKETS = 34500;
export const FREE_SPINS_AWARD = 5;
export type SlotMechanic = "center" | "cluster" | "gear" | "ice" | "forge" | "step";
export type Grid = readonly number[];
export type LineWin = { line: number; symbol: number; multiplier: number; count?: number; cells?: readonly number[] };
export type SlotCascade = { initialGrid: Grid; removedCells: readonly number[]; fallRows: readonly number[]; payoutCents: number };
export type SlotWheel = { line: number; multiplier: number; extraCents: number };
export type SlotRound = { wheel?: SlotWheel; cascade?: SlotCascade; gearStart?: Grid; frozenColumn?: number; id: number; kind: "loss" | "win" | "free-spins" | "bonus"; grid: Grid; betCents: number; payoutCents: number; wins: readonly LineWin[]; isFree: boolean; rtpBps: number };
export type SlotSession = { balanceCents: number; freeSpins: number; featureBetCents: number; featureRtpBps: number; pendingBonus: { rewardCents: number; roundId: number } | null; lastRound: SlotRound | null; rounds: number; totalBetCents: number; totalPaidCents: number };
export type ProviderRtp = { providerBps: number; gameOverrides: Readonly<Record<string, number>> };
export const DEFAULT_RTP: ProviderRtp = { providerBps: 9600, gameOverrides: {} };
const safe = (value: number) => Number.isSafeInteger(value) && value >= 0;
export function validateRtp(rtpBps: number) {
  if (!Number.isInteger(rtpBps) || rtpBps < 8000 || rtpBps > 9800) throw new Error("El RTP debe estar entre 80% y 98%, con hasta dos decimales.");
}
export function effectiveRtp(config: ProviderRtp, slug: string): number {
  const value = config.gameOverrides[slug] ?? config.providerBps;
  validateRtp(value);
  return value;
}
/** RNG uniforme sin sesgo de módulo; solo adecuado para esta demo de navegador. */
export function secureRandomInt(exclusiveMax: number): number {
  if (!Number.isSafeInteger(exclusiveMax) || exclusiveMax < 1 || exclusiveMax > 0x100000000) throw new Error("Rango aleatorio inválido.");
  const limit = Math.floor(0x100000000 / exclusiveMax) * exclusiveMax;
  const word = new Uint32Array(1);
  do { globalThis.crypto.getRandomValues(word); } while (word[0] >= limit);
  return word[0] % exclusiveMax;
}
function draw(rng: RandomInt, max: number) {
  const value = rng(max);
  if (!Number.isInteger(value) || value < 0 || value >= max) throw new Error("El generador aleatorio devolvió un valor inválido.");
  return value;
}
export function evaluateGrid(grid: Grid): LineWin[] {
  if (grid.length !== 9 || grid.some((symbol) => !Number.isInteger(symbol) || symbol < 0 || symbol > 7)) throw new Error("Grilla inválida.");
  const wins: LineWin[] = [];
  PAYLINES.forEach((cells, line) => {
    const symbols = cells.map((cell) => grid[cell]);
    if (symbols.includes(7)) return;
    const symbol = symbols.find((item) => item !== 6);
    // Tres wild pagan como el símbolo mayor; wild sustituye cualquier símbolo normal.
    const resolved = symbol ?? 5;
    if (symbols.every((item) => item === resolved || item === 6)) wins.push({ line, symbol: resolved, multiplier: MULTIPLIERS[resolved] });
  });
  return wins;
}
export function expectedRtp(rtpBps: number): number {
  validateRtp(rtpBps);
  const normal = WIN_WEIGHTS.reduce((sum, weight, i) => sum + (rtpBps - 800) * weight * MULTIPLIERS[i] / TICKET_COUNT, 0);
  return normal + FEATURE_TICKETS / TICKET_COUNT * FREE_SPINS_AWARD + FEATURE_TICKETS / TICKET_COUNT * 3;
}
function makeGrid(rng: RandomInt, kind: SlotRound["kind"], symbol = 0): { grid: number[]; wins: LineWin[] } {
  const line = draw(rng, PAYLINES.length);
  for (let attempt = 0; attempt < 5000; attempt++) {
    const grid = Array.from({ length: 9 }, () => draw(rng, 6));
    if (kind === "win") {
      PAYLINES[line].forEach((cell) => { grid[cell] = symbol; });
      if (draw(rng, 5) === 0) grid[PAYLINES[line][draw(rng, 3)]] = 6;
    }
    if (kind === "free-spins") [0, 4, 8].forEach((cell) => { grid[cell] = 7; });
    if (kind === "bonus") [0, 5, 7].forEach((cell) => { grid[cell] = 6; });
    const wins = evaluateGrid(grid);
    if (kind === "win" ? wins.length === 1 && wins[0].line === line && wins[0].symbol === symbol : wins.length === 0) return { grid, wins };
  }
  throw new Error("No se pudo crear una grilla coherente. La ronda no se cobró.");
}
// 3-4-3 grid: the middle reel has four cells, the side ones three, all the same size.
// Cells are numbered reel by reel, top to bottom: left 0-2, middle 3-6, right 7-9.
export const STEP_COLUMNS = [[0, 1, 2], [3, 4, 5, 6], [7, 8, 9]] as const;
export const STEP_CELLS = 10;
/** Ten fixed lines, left to right; each one only moves to a neighbouring cell. */
export const STEP_PAYLINES = [[0, 3, 7], [0, 4, 7], [0, 4, 8], [1, 4, 7], [1, 4, 8], [1, 5, 8], [1, 5, 9], [2, 5, 8], [2, 5, 9], [2, 6, 9]] as const;

export function evaluateStepGrid(grid: Grid): LineWin[] {
  if (grid.length !== STEP_CELLS || grid.some((symbol) => !Number.isInteger(symbol) || symbol < 0 || symbol > 7)) throw new Error("Grilla inválida.");
  const wins: LineWin[] = [];
  STEP_PAYLINES.forEach((cells, line) => {
    const symbols = cells.map((cell) => grid[cell]);
    if (symbols.includes(7)) return;
    const resolved = symbols.find((item) => item !== 6) ?? 5;
    if (symbols.every((item) => item === resolved || item === 6)) wins.push({ line, symbol: resolved, multiplier: MULTIPLIERS[resolved] });
  });
  return wins;
}

/** The outcome is drawn first; the grid only shows it: one winning line, or none. */
function stepGrid(rng: RandomInt, kind: SlotRound["kind"], symbol: number) {
  const line = draw(rng, STEP_PAYLINES.length);
  for (let attempt = 0; attempt < 5000; attempt++) {
    const grid = Array.from({ length: STEP_CELLS }, () => draw(rng, 6));
    if (kind === "win") {
      STEP_PAYLINES[line].forEach((cell) => { grid[cell] = symbol; });
      if (draw(rng, 5) === 0) grid[STEP_PAYLINES[line][draw(rng, 3)]] = 6;
    }
    // One free-spin symbol per reel; three WILD in the middle reel, where no line holds two of them.
    if (kind === "free-spins") STEP_COLUMNS.forEach((cells) => { grid[cells[draw(rng, cells.length)]] = 7; });
    if (kind === "bonus") { const skip = draw(rng, 4); STEP_COLUMNS[1].forEach((cell, i) => { if (i !== skip) grid[cell] = 6; }); }
    const wins = evaluateStepGrid(grid);
    if (kind === "win" ? wins.length === 1 && wins[0].line === line && wins[0].symbol === symbol : wins.length === 0) return { grid, wins };
  }
  throw new Error("No se pudo crear una grilla coherente. La ronda no se cobró.");
}

export const ICE_COLUMNS = [[0, 6, 4], [3, 6, 5]] as const;
const centerLine = [3, 4, 5];
const gearCells = [0, 1, 4, 3];

function groups(grid: Grid): LineWin[] {
  const seen = new Set<number>();
  const wins: LineWin[] = [];
  for (let start = 0; start < 9; start++) {
    if (seen.has(start) || grid[start] >= 6) continue;
    const cells = [start];
    seen.add(start);
    for (const cell of cells) {
      for (const next of [cell - 3, cell + 3, cell - 1, cell + 1]) {
        if (next < 0 || next >= 9 || seen.has(next) || grid[next] !== grid[start]) continue;
        if (Math.abs(next - cell) === 1 && Math.floor(next / 3) !== Math.floor(cell / 3)) continue;
        cells.push(next);
        seen.add(next);
      }
    }
    if (cells.length >= 3) wins.push({ line: wins.length, symbol: grid[start], multiplier: MULTIPLIERS[grid[start]], count: cells.length, cells });
  }
  return wins;
}

// Each pair of opposite edge cells feeds the same central forge.
export const FORGE_AXES = [[3, 4, 5], [1, 4, 7], [0, 4, 8], [6, 4, 2]] as const;

function forgeGrid(rng: RandomInt, kind: SlotRound["kind"], symbol: number) {
  const grid = Array<number>(9).fill(6);
  const wins: LineWin[] = [];
  const activeAxis = kind === "win" ? draw(rng, FORGE_AXES.length) : -1;
  FORGE_AXES.forEach((cells, line) => {
    const [first, , last] = cells;
    if (line === activeAxis) {
      grid[first] = grid[last] = symbol;
      wins.push({ line, symbol, multiplier: MULTIPLIERS[symbol], cells });
    } else {
      grid[first] = draw(rng, 6);
      grid[last] = (grid[first] + 1 + draw(rng, 5)) % 6;
    }
  });
  const specials = kind === "bonus" ? 2 : kind === "free-spins" ? 3 : 0;
  if (specials) {
    const offset = draw(rng, FORGE_AXES.length);
    for (let i = 0; i < specials; i++) {
      const axis = FORGE_AXES[(offset + i) % FORGE_AXES.length];
      grid[axis[draw(rng, 2) * 2]] = kind === "bonus" ? 6 : 7;
    }
  }
  return { grid, wins };
}

function mechanicGrid(rng: RandomInt, kind: SlotRound["kind"], symbol: number, mechanic: SlotMechanic, frozen?: number) {
  if (mechanic === "forge") return forgeGrid(rng, kind, symbol);
  if (mechanic === "step") return stepGrid(rng, kind, symbol);
  if (mechanic === "gear" || (mechanic === "ice" && frozen === undefined)) return makeGrid(rng, kind, symbol);
  for (let attempt = 0; attempt < 5000; attempt++) {
    const grid = Array.from({length: 9}, () => draw(rng, 6));
    if (kind === "bonus") [0,5,7].forEach(i => { grid[i] = 6; });
    if (kind === "free-spins") [0,4,8].forEach(i => { grid[i] = 7; });
    if (kind === "win") {
      const corner = draw(rng, 2) * 3 + draw(rng, 2);
      const square = [corner, corner+1, corner+3, corner+4];
      const omit = draw(rng, 4);
      const cells = mechanic === "cluster" ? square.filter((_, i) => i !== omit) : centerLine;
      cells.forEach(cell => { grid[cell] = symbol; });
    }
    if (frozen !== undefined) ICE_COLUMNS[frozen === 0 ? 0 : 1].forEach((value,row) => { grid[row*3+frozen] = value; });
    const wins = mechanic === "cluster" ? groups(grid) : evaluateGrid(grid).filter(win => mechanic !== "center" || win.line === 1);
    if (kind === "win" ? wins.length === 1 && wins[0].symbol === symbol : !wins.length) return {grid,wins};
  }
  throw new Error("No se pudo completar el tablero.");
}
/** The workshop table: one row per symbol. "center" has no random features. */
export function classicOddsTable(mechanic?: SlotMechanic): SlotOddsTable {
  const lineRtp = mechanic === "center" ? 9600 : 9600 - 800;
  const featureTickets = mechanic === "center" ? 0 : Math.round(FEATURE_TICKETS * ODDS_SCALE / TICKET_COUNT);
  return {
    combos: MULTIPLIERS.map((multiplier, symbol) => ({
      id: comboId(symbol, 3), symbol, count: 3, pays: multiplier, lineValue: multiplier, featureValue: 0,
      baseOneIn: baseOneIn(lineRtp * WIN_WEIGHTS[symbol] / TICKET_COUNT),
    })),
    fixed: { scatterTickets: 0, scatterValue: 0, freeSpinTickets: featureTickets, freeSpinsValue: FREE_SPINS_AWARD, bonusTickets: featureTickets, bonusValue: 3 },
  };
}
export function newSession(balanceCents = 1000000): SlotSession {
  if (!safe(balanceCents)) throw new Error("Saldo demo inválido.");
  return { balanceCents, freeSpins: 0, featureBetCents: 0, featureRtpBps: 9600, pendingBonus: null, lastRound: null, rounds: 0, totalBetCents: 0, totalPaidCents: 0 };
}
export function spin(session: SlotSession, requestedBetCents: number, rtpBps: number, rng: RandomInt = secureRandomInt, mechanic?: SlotMechanic, iceChoice = 0, allowedBets: readonly number[] = BETS, plan?: SlotOddsPlan): SlotSession {
  if (session.pendingBonus) throw new Error("Elegí un cofre para terminar el bono antes de girar.");
  validateRtp(rtpBps);
  if (!safe(requestedBetCents) || requestedBetCents === 0 || !allowedBets.includes(requestedBetCents)) throw new Error("Apuesta no permitida.");
  if (!Number.isInteger(session.freeSpins) || session.freeSpins < 0 || session.freeSpins > FREE_SPINS_AWARD || ![session.balanceCents, session.rounds, session.totalBetCents, session.totalPaidCents].every(safe)) throw new Error("La sesión demo no es válida.");
  const isFree = session.freeSpins > 0;
  if (isFree && (!safe(session.featureBetCents) || session.featureBetCents === 0 || (!allowedBets.includes(session.featureBetCents) && !BETS.some(value => value === session.featureBetCents)))) throw new Error("La apuesta de los giros gratis no es válida.");
  const bet = isFree ? session.featureBetCents : requestedBetCents;
  const rtp = isFree ? session.featureRtpBps : rtpBps;
  validateRtp(rtp);
  if (!safe(session.balanceCents) || (!isFree && session.balanceCents < bet)) throw new Error("No hay suficientes fichas demo.");
  let symbol = -1;
  let kind: SlotRound["kind"];
  if (plan) {
    if (plan.normal.length !== MULTIPLIERS.length || plan.free.length !== MULTIPLIERS.length) throw new Error("La tabla de probabilidades no corresponde a este juego.");
    const ticket = draw(rng, ODDS_SCALE);
    const { index, threshold } = pickCombo(isFree ? plan.free : plan.normal, ticket);
    symbol = index;
    kind = symbol >= 0 ? "win" : "loss";
    if (symbol < 0 && !isFree && mechanic !== "center") {
      if (ticket < threshold + plan.fixed.freeSpinTickets) kind = "free-spins";
      else if (ticket < threshold + plan.fixed.freeSpinTickets + plan.fixed.bonusTickets) kind = "bonus";
    }
  } else {
    const ticket = draw(rng, TICKET_COUNT);
    let threshold = 0;
    for (let i = 0; i < WIN_WEIGHTS.length; i++) {
      threshold += (isFree ? 10000 : mechanic === "center" ? rtp : rtp - 800) * WIN_WEIGHTS[i];
      if (ticket < threshold) { symbol = i; break; }
    }
    kind = symbol >= 0 ? "win" : "loss";
    if (symbol < 0 && !isFree && mechanic !== "center") {
      if (ticket < threshold + FEATURE_TICKETS) kind = "free-spins";
      else if (ticket < threshold + 2 * FEATURE_TICKETS) kind = "bonus";
    }
  }
  const frozen = mechanic === "ice" && isFree ? (iceChoice === 2 ? 2 : 0) : undefined;
  const { grid, wins } = mechanic ? mechanicGrid(rng, kind, Math.max(0,symbol), mechanic, frozen) : makeGrid(rng, kind, Math.max(0,symbol));
  let gearStart: number[] | undefined;
  if (mechanic === "gear" && (kind === "win" || draw(rng, 3) === 0)) {
    gearStart = [...grid];
    gearCells.forEach((cell,i) => { gearStart![cell] = grid[gearCells[(i+1)%4]]; });
  }
  const payoutCents = kind === "win" ? bet * MULTIPLIERS[symbol] : 0;
  const bonusReward = kind === "bonus" ? bet * (draw(rng, 5) + 1) : 0;
  const balanceCents = session.balanceCents - (isFree ? 0 : bet) + payoutCents;
  const totalBetCents = session.totalBetCents + (isFree ? 0 : bet);
  const totalPaidCents = session.totalPaidCents + payoutCents;
  if (![balanceCents, totalBetCents, totalPaidCents, bonusReward].every(safe)) throw new Error("El importe supera el rango permitido.");
  const round: SlotRound = { gearStart, frozenColumn: frozen, id: session.rounds + 1, kind, grid, betCents: bet, payoutCents, wins, isFree, rtpBps: rtp };
  return { balanceCents, totalBetCents, totalPaidCents, lastRound: round, rounds: round.id, freeSpins: kind === "free-spins" ? FREE_SPINS_AWARD : Math.max(0, session.freeSpins - 1), featureBetCents: kind === "free-spins" ? bet : session.featureBetCents, featureRtpBps: kind === "free-spins" ? rtp : session.featureRtpBps, pendingBonus: kind === "bonus" ? { rewardCents: bonusReward, roundId: round.id } : null };
}
export function settleBonus(session: SlotSession): SlotSession {
  if (!session.pendingBonus) throw new Error("No hay un bono pendiente de cobrar.");
  const payoutCents = session.pendingBonus.rewardCents;
  const balanceCents = session.balanceCents + payoutCents;
  const totalPaidCents = session.totalPaidCents + payoutCents;
  if (![balanceCents, totalPaidCents].every(safe)) throw new Error("El importe supera el rango permitido.");
  return { ...session, balanceCents, totalPaidCents, pendingBonus: null, lastRound: session.lastRound ? { ...session.lastRound, payoutCents } : null };
}
