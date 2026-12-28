/** Shared accounting and fixed-line evaluation for five-reel demo engines. */
import { BETS, FREE_SPINS_AWARD, newSession, settleBonus, validateRtp, type LineWin, type RandomInt, type SlotRound, type SlotSession } from "@homebet/proveedores/engine";
import { baseOneIn, comboId, ODDS_SCALE, pickCombo, type SlotCombo, type SlotOddsPlan, type SlotOddsTable } from "@homebet/proveedores/odds";
export { BETS, FREE_SPINS_AWARD, newSession, settleBonus };

/** Uniform rejection sampling; supports ticket pools above the 32-bit range. */
export function secureRandomInt(exclusiveMax: number, fill: (words: Uint32Array) => void = words => { globalThis.crypto.getRandomValues(words); }): number {
  if (!Number.isSafeInteger(exclusiveMax) || exclusiveMax < 1) throw new Error("Rango aleatorio inválido.");
  const wide = exclusiveMax > 0x100000000;
  const range = wide ? 2 ** 53 : 2 ** 32;
  const limit = Math.floor(range / exclusiveMax) * exclusiveMax;
  const words = new Uint32Array(wide ? 2 : 1);
  let value: number;
  do { fill(words); value = wide ? (words[0] & 0x1fffff) * 0x100000000 + words[1] : words[0]; } while (value >= limit);
  return value % exclusiveMax;
}

export function createFiveReelEngine(config: {
  rows: 3 | 5;
  paylines: readonly (readonly number[])[];
  paytable: readonly (readonly number[])[];
  specialSymbolsPay?: boolean;
  freeSpinsEnabled?: boolean;
  jackpotAverageMultiplier?: number;
}) {
  const COLUMNS = 5, ROWS = config.rows, PAYLINES = config.paylines, PAYTABLE = config.paytable;
  const specialSymbolsPay = config.specialSymbolsPay === true;
  const freeSpinsAward = config.freeSpinsEnabled === false ? 0 : FREE_SPINS_AWARD;
  const averageBonusMultiplier = 3;
  const jackpotAverageMultiplier = config.jackpotAverageMultiplier ?? 0;
  const randomFeatureRtpBps = (freeSpinsAward + averageBonusMultiplier) * 100;
  const minimumCount = specialSymbolsPay ? 2 : 3;
  if (ROWS !== 3 && ROWS !== 5) throw new Error("Cantidad de filas inválida.");
  if (!PAYLINES.length || new Set(PAYLINES.map(line => line.join(","))).size !== PAYLINES.length || PAYLINES.some(line => line.length !== 5 || line.some((cell, column) => !Number.isInteger(cell) || cell < 0 || cell >= COLUMNS * ROWS || cell % COLUMNS !== column || (column > 0 && Math.abs(Math.floor(cell / COLUMNS) - Math.floor(line[column - 1] / COLUMNS)) > 1)))) throw new Error("Líneas fijas inválidas.");
  if (PAYTABLE.length !== (specialSymbolsPay ? 8 : 6) || PAYTABLE.some(row =>
    row.length !== 6 - minimumCount || row.some((value, index) =>
      !Number.isSafeInteger(value) || (index === 0 && specialSymbolsPay ? value < 0 : value <= 0)))) {
    throw new Error("Tabla de pagos inválida.");
  }
  const SYMBOL_WEIGHTS = specialSymbolsPay ? [50, 25, 15, 6, 3, 1, 1, 1] : [50, 25, 15, 6, 3, 1];
  const COUNT_WEIGHTS = specialSymbolsPay ? [18, 10, 3, 1] : [10, 3, 1];
  // Use part of the existing three-Crown ticket weight for scattered Crowns.
  const jackpotScatterWeightPerLine = jackpotAverageMultiplier > 0 && specialSymbolsPay && PAYTABLE[7][3 - minimumCount] > 0
    ? Math.floor(SYMBOL_WEIGHTS[7] * COUNT_WEIGHTS[3 - minimumCount] / 2) : 0;
  const jackpotScatterWeight = jackpotScatterWeightPerLine * PAYLINES.length;
  // Shared line prefixes can pay several lines. Price the complete evaluated result
  // into each ticket rather than hiding additional wins or overpaying the RTP.
  const OUTCOMES = PAYTABLE.flatMap((row, symbol) => row.flatMap((multiplier, index) => {
    if (multiplier === 0) return [];
    const count = index + minimumCount;
    return PAYLINES.map((line, lineIndex) => {
      // Joker prefixes also extend through normal symbols. Price a complete
      // grid for those tickets so all affected lines are included up front.
      const fixedGrid = specialSymbolsPay && symbol === 6
        ? Array.from({ length: COLUMNS * ROWS }, (_, cell) => 1 + (cell % COLUMNS) % 3)
        : undefined;
      const grid = fixedGrid ?? Array<number>(COLUMNS * ROWS).fill(-1);
      const cells = line.slice(0, count);
      cells.forEach(cell => { grid[cell] = symbol; });
      const wins = evaluateLines(grid);
      return { symbol, count, line: lineIndex, cells, wins, fixedGrid, multiplier: wins.reduce((sum, win) => sum + win.multiplier, 0),
        weight: SYMBOL_WEIGHTS[symbol] * COUNT_WEIGHTS[index] - (symbol === 7 && count === 3 ? jackpotScatterWeightPerLine : 0) };
    });
  }));
  const weightedPayout = OUTCOMES.reduce((sum, outcome) => sum + outcome.weight * outcome.multiplier, 0);
  // Paid Joker and Bonus lines can also award a feature. Free spins use a
  // separate pool because they pay their lines without retriggering features.
  const weightedFeaturePayout = specialSymbolsPay ? OUTCOMES.reduce((sum, { symbol, count, weight }) =>
    sum + (count >= 3 ? weight * (symbol === 7 ? freeSpinsAward + jackpotAverageMultiplier : symbol === 6 ? averageBonusMultiplier : 0) : 0),
  jackpotScatterWeight * jackpotAverageMultiplier) : 0;
  const TICKET_COUNT = (weightedPayout + weightedFeaturePayout) * 10000;
  const freeTicketCount = weightedPayout * 10000;
  const FEATURE_TICKETS = TICKET_COUNT / 100;
  const freeSpinTickets = freeSpinsAward > 0 ? FEATURE_TICKETS : 0;
  // The workshop table: one row per symbol and count, its lines drawn evenly.
  const COMBO_OUTCOMES: (typeof OUTCOMES[number])[][] = [];
  const COMBOS: SlotCombo[] = [];
  for (const outcome of OUTCOMES) {
    const id = comboId(outcome.symbol, outcome.count);
    let index = COMBOS.findIndex(combo => combo.id === id);
    if (index < 0) {
      index = COMBOS.push({ id, symbol: outcome.symbol, count: outcome.count, pays: PAYTABLE[outcome.symbol][outcome.count - minimumCount],
        lineValue: 0, featureValue: 0, baseOneIn: 0 }) - 1;
      COMBO_OUTCOMES.push([]);
    }
    COMBO_OUTCOMES[index].push(outcome);
  }
  COMBOS.forEach((combo, index) => {
    const group = COMBO_OUTCOMES[index];
    const weight = group.reduce((sum, outcome) => sum + outcome.weight, 0);
    if (group.some(outcome => outcome.weight !== group[0].weight)) throw new Error("Las líneas de una combinación deben pesar igual.");
    combo.lineValue = group.reduce((sum, outcome) => sum + outcome.multiplier, 0) / group.length;
    combo.featureValue = specialSymbolsPay && combo.count >= 3
      ? combo.symbol === 7 ? freeSpinsAward + jackpotAverageMultiplier : combo.symbol === 6 ? averageBonusMultiplier : 0 : 0;
    combo.baseOneIn = baseOneIn((9600 - randomFeatureRtpBps) * weight / TICKET_COUNT);
  });
  const ODDS: SlotOddsTable = {
    combos: COMBOS,
    fixed: {
      scatterTickets: Math.round((9600 - randomFeatureRtpBps) * jackpotScatterWeight * ODDS_SCALE / TICKET_COUNT), scatterValue: jackpotAverageMultiplier,
      freeSpinTickets: Math.round(freeSpinTickets * ODDS_SCALE / TICKET_COUNT), freeSpinsValue: freeSpinsAward,
      bonusTickets: Math.round(FEATURE_TICKETS * ODDS_SCALE / TICKET_COUNT), bonusValue: averageBonusMultiplier,
    },
  };
  const safe = (value: number) => Number.isSafeInteger(value) && value >= 0;
  function draw(rng: RandomInt, max: number) {
    const value = rng(max);
    if (!Number.isInteger(value) || value < 0 || value >= max) throw new Error("El generador aleatorio devolvió un valor inválido.");
    return value;
  }
  function evaluateGrid(grid: readonly number[]): LineWin[] {
    if (grid.length !== COLUMNS * ROWS || grid.some(symbol => !Number.isInteger(symbol) || symbol < 0 || symbol > 7)) throw new Error(`Grilla 5×${ROWS} inválida.`);
    return evaluateLines(grid);
  }
  function evaluateLines(grid: readonly number[]): LineWin[] {
    const wins: LineWin[] = [];
    PAYLINES.forEach((line, index) => {
      let best: LineWin | undefined;
      for (let symbol = 0; symbol < PAYTABLE.length; symbol++) {
        let count = 0;
        for (const cell of line) { if (grid[cell] !== symbol && !(grid[cell] === 6 && symbol < 6)) break; count++; }
        const multiplier = PAYTABLE[symbol][count - minimumCount];
        if (!multiplier) continue;
        if (!best || multiplier > best.multiplier || (multiplier === best.multiplier && count > best.count!)) best = { line: index, symbol, multiplier, count, cells: line.slice(0, count) };
      }
      if (best) wins.push(best);
    });
    return wins;
  }
  function expectedRtp(rtpBps: number) {
    validateRtp(rtpBps);
    const normal = (rtpBps - randomFeatureRtpBps) * (weightedPayout + weightedFeaturePayout) / TICKET_COUNT;
    return normal + randomFeatureRtpBps / 10000;
  }
  function makeGrid(rng: RandomInt, kind: SlotRound["kind"], outcome: typeof OUTCOMES[number] | undefined, scatterJackpot: boolean) {
    if (outcome?.fixedGrid) return { grid: [...outcome.fixedGrid], wins: outcome.wins };
    for (let attempt = 0; attempt < 5000; attempt++) {
      const normalWin = outcome && outcome.symbol < 6;
      const grid = Array.from({ length: COLUMNS * ROWS }, () => normalWin ? (outcome.symbol + 1 + draw(rng, 5)) % 6 : draw(rng, 6));
      if (outcome) {
        outcome.cells.forEach(cell => { grid[cell] = outcome.symbol; });
        if (normalWin && draw(rng, 5) === 0) grid[outcome.cells[draw(rng, outcome.count)]] = 6;
      } else if (kind === "free-spins" || kind === "bonus" || scatterJackpot) {
        const positions = Array.from({ length: COLUMNS * ROWS }, (_, cell) => cell);
        const symbol = kind === "bonus" ? 6 : 7;
        for (let i = 0; i < 3; i++) { const chosen = positions.splice(draw(rng, positions.length), 1)[0]; grid[chosen] = symbol; }
      }
      const wins = evaluateGrid(grid);
      if (outcome ? wins.length === outcome.wins.length && wins.every((win, index) => win.line === outcome.wins[index].line && win.symbol === outcome.wins[index].symbol && win.count === outcome.wins[index].count) : wins.length === 0) return { grid, wins };
    }
    throw new Error(`No se pudo crear una grilla 5×${ROWS} coherente. La ronda no se cobró.`);
  }
  function spin(session: SlotSession, requestedBetCents: number, rtpBps: number, rng: RandomInt = secureRandomInt, bets: readonly number[] = BETS, plan?: SlotOddsPlan): SlotSession {
    if (session.pendingBonus) throw new Error("Terminá el bono antes de girar.");
    validateRtp(rtpBps);
    if (!bets.includes(requestedBetCents)) throw new Error("Apuesta no permitida.");
    if (!Number.isInteger(session.freeSpins) || session.freeSpins < 0 || session.freeSpins > FREE_SPINS_AWARD || ![session.balanceCents, session.rounds, session.totalBetCents, session.totalPaidCents, session.rounds + 1].every(safe)) throw new Error("La sesión demo no es válida.");
    const isFree = session.freeSpins > 0;
    if (isFree && !bets.includes(session.featureBetCents) && !BETS.some(value => value === session.featureBetCents)) throw new Error("La apuesta de los giros gratis no es válida.");
    const bet = isFree ? session.featureBetCents : requestedBetCents;
    const rtp = isFree ? session.featureRtpBps : rtpBps;
    validateRtp(rtp);
    if (!isFree && session.balanceCents < bet) throw new Error("No hay suficientes fichas demo.");
    if (plan && (plan.normal.length !== COMBOS.length || plan.free.length !== COMBOS.length)) throw new Error("La tabla de probabilidades no corresponde a este juego.");
    let outcome: typeof OUTCOMES[number] | undefined;
    let kind: SlotRound["kind"];
    let scatterJackpot: boolean;
    if (plan) {
      const ticket = draw(rng, ODDS_SCALE);
      const { index, threshold } = pickCombo(isFree ? plan.free : plan.normal, ticket);
      if (index >= 0) { const group = COMBO_OUTCOMES[index]; outcome = group[draw(rng, group.length)]; }
      kind = outcome ? "win" : "loss";
      const { scatterTickets, freeSpinTickets: freeTickets, bonusTickets } = plan.fixed;
      scatterJackpot = !outcome && !isFree && ticket < threshold + scatterTickets;
      if (!outcome && !isFree && !scatterJackpot) {
        if (ticket < threshold + scatterTickets + freeTickets) kind = "free-spins";
        else if (ticket < threshold + scatterTickets + freeTickets + bonusTickets) kind = "bonus";
      }
    } else {
      const ticket = draw(rng, isFree ? freeTicketCount : TICKET_COUNT);
      let threshold = 0;
      for (const candidate of OUTCOMES) { threshold += (isFree ? 10000 : rtp - randomFeatureRtpBps) * candidate.weight; if (ticket < threshold) { outcome = candidate; break; } }
      kind = outcome ? "win" : "loss";
      scatterJackpot = !outcome && !isFree && ticket < threshold + (rtp - randomFeatureRtpBps) * jackpotScatterWeight;
      if (!outcome && !isFree && !scatterJackpot) {
        threshold += (rtp - randomFeatureRtpBps) * jackpotScatterWeight;
        if (ticket < threshold + freeSpinTickets) kind = "free-spins";
        else if (ticket < threshold + freeSpinTickets + FEATURE_TICKETS) kind = "bonus";
      }
    }
    if (specialSymbolsPay && !isFree && outcome && outcome.count >= 3) {
      if (outcome.symbol === 7 && freeSpinsAward > 0) kind = "free-spins";
      if (outcome.symbol === 6) kind = "bonus";
    }
    const { grid, wins } = makeGrid(rng, kind, outcome, scatterJackpot);
    const payoutCents = wins.reduce((sum, win) => sum + bet * win.multiplier, 0);
    const bonusReward = kind === "bonus" ? bet * (draw(rng, 5) + 1) : 0;
    const balanceCents = session.balanceCents - (isFree ? 0 : bet) + payoutCents;
    const totalBetCents = session.totalBetCents + (isFree ? 0 : bet);
    const totalPaidCents = session.totalPaidCents + payoutCents;
    if (![balanceCents, totalBetCents, totalPaidCents, bonusReward].every(safe)) throw new Error("El importe supera el rango permitido.");
    const round: SlotRound = { id: session.rounds + 1, kind, grid, betCents: bet, payoutCents, wins, isFree, rtpBps: rtp };
    return { balanceCents, totalBetCents, totalPaidCents, lastRound: round, rounds: round.id, freeSpins: kind === "free-spins" ? freeSpinsAward : Math.max(0, session.freeSpins - 1), featureBetCents: kind === "free-spins" ? bet : session.featureBetCents, featureRtpBps: kind === "free-spins" ? rtp : session.featureRtpBps, pendingBonus: kind === "bonus" ? { rewardCents: bonusReward, roundId: round.id } : null };
  }

  if (!Number.isSafeInteger(TICKET_COUNT) || TICKET_COUNT <= 0 || !Number.isInteger(FEATURE_TICKETS)) throw new Error("Distribución de premios inválida.");
  const allWeights = OUTCOMES.reduce((sum, outcome) => sum + outcome.weight, 0);
  if (10000 * allWeights > freeTicketCount || (9800 - randomFeatureRtpBps) * (allWeights + jackpotScatterWeight) + freeSpinTickets + FEATURE_TICKETS > TICKET_COUNT) throw new Error("La distribución supera los tickets disponibles.");
  return { COLUMNS, ROWS, PAYLINES, PAYTABLE, SYMBOL_WEIGHTS, COUNT_WEIGHTS, OUTCOMES, TICKET_COUNT, FEATURE_TICKETS, jackpotScatterWeight, ODDS, evaluateGrid, expectedRtp, spin };
}
