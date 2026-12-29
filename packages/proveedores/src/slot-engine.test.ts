import assert from "node:assert/strict";
import { test } from "node:test";
import { BETS, DEFAULT_RTP, FREE_SPINS_AWARD, MULTIPLIERS, PAYLINES, STEP_CELLS, STEP_COLUMNS, STEP_PAYLINES, TICKET_COUNT, WIN_WEIGHTS, classicOddsTable, effectiveRtp, evaluateGrid, evaluateStepGrid, expectedRtp, newSession, settleBonus, spin } from "./slot-engine.ts";
import { baseOdds, validateOdds } from "./slot-odds.ts";

function seeded(seed = 123456789) { return (max: number) => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) % max; }; }
function firstTicket(ticket: number, seed = 8451) { const rng = seeded(seed); let first = true; return (max: number) => { if (first) { first = false; assert.equal(max, TICKET_COUNT); return ticket; } return rng(max); }; }
const normalTickets = (9600 - 800) * 100;

test("RTP teórico exacto, incluyendo giros gratis y cofres, y herencia por proveedor", () => {
  for (const bps of [8000, 8500, 9234, 9600, 9800]) assert.ok(Math.abs(expectedRtp(bps) - bps / 10000) < 1e-12);
  assert.equal(effectiveRtp(DEFAULT_RTP, "juego"), 9600);
  assert.equal(effectiveRtp({ providerBps: 9200, gameOverrides: { uno: 9700 } }, "uno"), 9700);
  assert.equal(effectiveRtp({ providerBps: 9200, gameOverrides: { uno: 9700 } }, "dos"), 9200);
  for (const value of [0, 7999, 9801, 96.5, NaN]) assert.throws(() => effectiveRtp({ providerBps: value, gameOverrides: {} }, "juego"));
});
test("cada tramo de premios produce una grilla 3x3 coherente y exactamente una línea ganadora", () => {
  let ticket = 0;
  for (let symbol = 0; symbol < MULTIPLIERS.length; symbol++) {
    const next = spin(newSession(), BETS[0], 9600, firstTicket(ticket, 1000 + symbol));
    assert.equal(next.lastRound!.payoutCents, BETS[0] * MULTIPLIERS[symbol]);
    assert.equal(next.lastRound!.wins.length, 1);
    assert.deepEqual(evaluateGrid(next.lastRound!.grid), next.lastRound!.wins);
    assert.equal(next.balanceCents, 1000000 - BETS[0] + BETS[0] * MULTIPLIERS[symbol]);
    ticket += (9600 - 800) * WIN_WEIGHTS[symbol];
  }
});
test("pérdidas no muestran líneas ganadoras; no se cobra una ronda con RNG inválido", () => {
  const session = newSession();
  const next = spin(session, BETS[0], 9600, firstTicket(TICKET_COUNT - 1));
  assert.equal(next.lastRound!.kind, "loss");
  assert.equal(evaluateGrid(next.lastRound!.grid).length, 0);
  assert.equal(next.balanceCents, session.balanceCents - BETS[0]);
  assert.throws(() => spin(session, BETS[0], 9600, () => -1));
  assert.equal(session.balanceCents, 1000000);
});
test("cinco giros gratis no debitan, no reactivan features y conservan apuesta y RTP", () => {
  let session = spin(newSession(), BETS[1], 9600, firstTicket(normalTickets));
  assert.equal(session.lastRound!.kind, "free-spins");
  assert.equal(session.freeSpins, FREE_SPINS_AWARD);
  assert.equal(session.lastRound!.grid.filter(symbol => symbol === 7).length, 3);
  const before = session.balanceCents;
  for (let i = 0; i < FREE_SPINS_AWARD; i++) {
    session = spin(session, BETS[5], 8000, firstTicket(0, 855 + i));
    assert.equal(session.lastRound!.betCents, BETS[1]);
    assert.equal(session.lastRound!.rtpBps, 9600);
    assert.equal(session.lastRound!.isFree, true);
    assert.equal(session.lastRound!.kind, "win");
  }
  assert.equal(session.freeSpins, 0);
  assert.equal(session.balanceCents, before + FREE_SPINS_AWARD * BETS[1]);
  assert.equal(session.totalBetCents, BETS[1]);
});
test("bono se acredita una sola vez al elegir y bloquea otros giros", () => {
  const pending = spin(newSession(), BETS[2], 9600, firstTicket(normalTickets + 34500));
  assert.equal(pending.lastRound!.kind, "bonus");
  assert.equal(pending.lastRound!.payoutCents, 0);
  assert.ok(pending.pendingBonus!.rewardCents >= BETS[2] && pending.pendingBonus!.rewardCents <= BETS[2] * 5);
  assert.throws(() => spin(pending, BETS[2], 9600));
  const settled = settleBonus(pending);
  assert.equal(settled.balanceCents, pending.balanceCents + pending.pendingBonus!.rewardCents);
  assert.throws(() => settleBonus(settled));
});
test("apuestas válidas, saldo insuficiente y cinco líneas con wild", () => {
  assert.throws(() => spin(newSession(0), BETS[0], 9600));
  assert.throws(() => spin(newSession(), 1, 9600));
  assert.throws(() => newSession(-1));
  assert.equal(PAYLINES.length, 5);
  assert.equal(evaluateGrid([0, 6, 0, 1, 2, 3, 4, 5, 1])[0].multiplier, 1);
  assert.throws(() => evaluateGrid([1, 2]));
});
test("el motor 3x3 admite las fichas de Fest y conserva la apuesta en giros gratis", () => {
  const allowedBets = [50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000, 5_000_000, 7_500_000, 10_000_000];
  const initial = newSession(10_000_000);
  for (const bet of allowedBets) {
    const next = spin(initial, bet, 9600, firstTicket(TICKET_COUNT - 1), undefined, 0, allowedBets);
    assert.equal(next.balanceCents, initial.balanceCents - bet);
  }
  assert.throws(() => spin(initial, BETS[0], 9600, seeded(), undefined, 0, allowedBets));
  assert.throws(() => spin(initial, allowedBets[1], 9600, seeded()));
  const free = spin(initial, allowedBets[1], 9600, firstTicket(normalTickets), undefined, 0, allowedBets);
  const next = spin(free, allowedBets[0], 9600, firstTicket(0), undefined, 0, allowedBets);
  assert.equal(next.lastRound!.betCents, allowedBets[1]);
  assert.equal(next.totalBetCents, free.totalBetCents);
});
test("100.000 rondas pagadas: contabilidad e independencia de los giros de animación", () => {
  let session = newSession(1000000000000);
  const initial = session.balanceCents;
  const rng = seeded(20261114);
  let paid = 0;
  while (paid < 100000 || session.freeSpins || session.pendingBonus) {
    if (session.pendingBonus) session = settleBonus(session);
    else { const free = session.freeSpins > 0; session = spin(session, BETS[0], 9600, rng); if (!free) paid++; }
    assert.equal(session.balanceCents, initial - session.totalBetCents + session.totalPaidCents);
    assert.ok(session.balanceCents >= 0);
  }
  const realized = session.totalPaidCents / session.totalBetCents;
  assert.ok(Math.abs(realized - 0.96) < 0.08, `RTP de muestra: ${realized}`);
});


test("los pilotos liquidan los símbolos mostrados y conservan el saldo en giros gratis", () => {
  for (const kind of ["center", "cluster", "gear", "ice"] as const) {
    for (const ticket of [0, 600000, 850000, normalTickets, normalTickets + 34500, TICKET_COUNT - 1]) {
      const session = newSession();
      const next = spin(session, BETS[0], 9600, firstTicket(ticket), kind);
      const round = next.lastRound!;
      assert.equal(next.balanceCents, session.balanceCents - BETS[0] + round.payoutCents);
      assert.equal(round.payoutCents, round.wins.reduce((sum, win) => sum + win.multiplier * BETS[0], 0));
      if (kind === "center") assert.ok(round.wins.every(win => win.line === 1));
      if (kind === "cluster") for (const win of round.wins) {
        assert.ok(win.cells && win.cells.length >= 3 && win.cells.every(cell => round.grid[cell] === win.symbol));
      }
      if (round.gearStart) {
        const corners = [0, 1, 4, 3];
        corners.forEach((cell, index) => assert.equal(round.gearStart![cell], round.grid[corners[(index + 1) % 4]]));
      }
    }
  }
  for (const column of [0, 2]) {
    const before = { ...newSession(), freeSpins: 1, featureBetCents: BETS[0] };
    const next = spin(before, BETS[1], 9600, firstTicket(0), "ice", column);
    const round = next.lastRound!;
    assert.deepEqual([0,1,2].map(row => round.grid[row * 3 + column]), column === 0 ? [0,6,4] : [3,6,5]);
    assert.equal(next.balanceCents, before.balanceCents + round.payoutCents);
  }
});

test("Comet Forge solo paga pares opuestos a través del núcleo y conserva sus bonos", () => {
  const axes = [[3,5], [1,7], [0,8], [6,2]];
  const visited = new Set<number>();
  for (const ticket of [0, normalTickets, normalTickets + 34500, TICKET_COUNT - 1]) {
    for (let seed = 1; seed <= 64; seed++) {
      const next = spin(newSession(), BETS[0], 9600, firstTicket(ticket, seed * 4927), "forge");
      const round = next.lastRound!;
      assert.equal(round.grid[4], 6);
      const matches = axes.flatMap(([a,b], line) => round.grid[a] < 6 && round.grid[a] === round.grid[b] ? [line] : []);
      assert.deepEqual(matches, round.wins.map(win => win.line));
      assert.equal(matches.length, ticket === 0 ? 1 : 0);
      assert.equal(round.payoutCents, ticket === 0 ? BETS[0] : 0);
      matches.forEach(line => visited.add(line));
      if (ticket === normalTickets) assert.equal(round.grid.filter(value => value === 7).length, 3);
      if (ticket === normalTickets + 34500) assert.equal(round.grid.filter(value => value === 6).length, 3);
    }
  }
  assert.equal(visited.size, 4);
});

test("3-4-3: ten lines over 3, 4 and 3 cells, each moving only to a neighbouring cell", () => {
  const reelOf = (cell: number) => STEP_COLUMNS.findIndex((cells) => (cells as readonly number[]).includes(cell));
  const rowOf = (cell: number) => (STEP_COLUMNS[reelOf(cell)] as readonly number[]).indexOf(cell);
  assert.deepEqual(STEP_COLUMNS.map((cells) => cells.length), [3, 4, 3]);
  assert.equal(new Set(STEP_PAYLINES.map((line) => line.join())).size, 10);
  for (const [left, middle, right] of STEP_PAYLINES) {
    assert.deepEqual([reelOf(left), reelOf(middle), reelOf(right)], [0, 1, 2]);
    // The middle cells sit half a step off the side ones: row r of a side reel touches middle rows r and r + 1.
    assert.ok(rowOf(middle) - rowOf(left) === 0 || rowOf(middle) - rowOf(left) === 1);
    assert.ok(rowOf(middle) - rowOf(right) === 0 || rowOf(middle) - rowOf(right) === 1);
  }
});

test("3-4-3: every outcome draws a grid that shows exactly that outcome", () => {
  let seed = 7;
  const rng = (max: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % max; };
  const table = classicOddsTable();
  const plan = validateOdds(table, baseOdds(table));
  const kinds = new Set<string>();
  let session = newSession(1_000_000_000);
  for (let i = 0; i < 4000; i++) {
    if (session.pendingBonus) session = settleBonus(session);
    session = spin(session, 1000, 9600, rng, "step", 0, BETS, plan);
    const round = session.lastRound!;
    kinds.add(round.kind);
    assert.equal(round.grid.length, STEP_CELLS);
    const wins = evaluateStepGrid(round.grid);
    assert.deepEqual(wins, round.wins);
    if (round.kind === "win") { assert.equal(wins.length, 1); assert.equal(round.payoutCents, round.betCents * wins[0].multiplier); }
    else assert.equal(wins.length, 0);
    if (round.kind === "free-spins") STEP_COLUMNS.forEach((cells) => assert.equal(cells.filter((cell) => round.grid[cell] === 7).length, 1));
    if (round.kind === "bonus") assert.equal(STEP_COLUMNS[1].filter((cell) => round.grid[cell] === 6).length, 3);
  }
  assert.deepEqual([...kinds].sort(), ["bonus", "free-spins", "loss", "win"]);
});
