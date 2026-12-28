import assert from "node:assert/strict";
import { test } from "node:test";
import * as classic from "./slot-engine.ts";
import * as editionII from "./slot-engine-5x3.ts";
import * as editionIII from "./slot-engine-5x5.ts";
import { baseOdds, comboId, ODDS_SCALE, oddsRtp, validateOdds, type SlotOddsPlan, type SlotOddsTable } from "./slot-odds.ts";

// mulberry32, scaled rather than taken modulo, so large ranges stay uniform.
function seeded(seed = 91237) {
  return (max: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor(((t ^ (t >>> 14)) >>> 0) / 0x100000000 * max);
  };
}

const engines: { name: string; table: SlotOddsTable; expected: number }[] = [
  { name: "3x3", table: classic.classicOddsTable(), expected: classic.expectedRtp(9600) },
  { name: "3x3 centro", table: classic.classicOddsTable("center"), expected: 0.96 },
  { name: "5x3", table: editionII.ODDS, expected: editionII.expectedRtp(9600) },
  { name: "5x5", table: editionIII.ODDS, expected: editionIII.expectedRtp(9600) },
  { name: "Jokers", table: editionII.jokersEngine.ODDS, expected: editionII.jokersEngine.expectedRtp(9600) },
  { name: "Jokers Cash", table: editionII.jokersCashEngine.ODDS, expected: editionII.jokersCashEngine.expectedRtp(9600) },
];

test("la tabla base de cada motor da el mismo RTP que el motor a 96%", () => {
  for (const { name, table, expected } of engines) {
    const rtp = oddsRtp(table, baseOdds(table));
    assert.ok(Math.abs(rtp - expected) < 0.0005, `${name}: ${rtp} contra ${expected}`);
    assert.ok(Math.abs(validateOdds(table, baseOdds(table)).rtpBps - 9600) <= 1, name);
  }
});

test("los giros gratis siguen pagando el 100% con cualquier tabla", () => {
  for (const { name, table } of engines) {
    const odds = { ...baseOdds(table), [table.combos.at(-1)!.id]: 50_000 };
    let plan: SlotOddsPlan;
    try { plan = validateOdds(table, odds); } catch { continue; }
    const free = table.combos.reduce((sum, combo, index) => sum + plan.free[index] * combo.lineValue, 0) / ODDS_SCALE;
    assert.ok(Math.abs(free - 1) < 0.0001, `${name}: ${free}`);
  }
});

test("una tabla mal armada no se puede publicar", () => {
  const table = editionII.jokersEngine.ODDS;
  const base = baseOdds(table);
  const top = comboId(6, 5);
  assert.throws(() => validateOdds(table, { ...base, [top]: 0 }), /entre 1 de cada 1/);
  assert.throws(() => validateOdds(table, { ...base, [top]: 12.345 }), /dos decimales/);
  const missing: Record<string, number> = { ...base };
  delete missing[top];
  assert.throws(() => validateOdds(table, missing), /Revisá/);
  assert.throws(() => validateOdds(table, { ...base, "9x9": 10 }), /no tiene/);
  assert.throws(() => validateOdds(table, Object.fromEntries(Object.keys(base).map(key => [key, 1]))), /100%/);
  assert.throws(() => validateOdds(table, { ...base, [comboId(0, 2)]: 3 }), /80% y 98%/);
});

test("el ticket elegido arma la combinación de su fila", () => {
  const table = editionII.jokersEngine.ODDS;
  const plan = validateOdds(table, baseOdds(table));
  let start = 0;
  table.combos.forEach((combo, index) => {
    const rng = seeded(index + 7);
    let first = true;
    const forced = (max: number) => { if (first) { first = false; assert.equal(max, ODDS_SCALE); return start; } return rng(max); };
    const round = editionII.jokersEngine.spin(classic.newSession(10_000_000), 50_000, 9600, forced, [50_000], plan).lastRound!;
    assert.ok(round.wins.some(win => win.symbol === combo.symbol && win.count === combo.count), `${combo.id}`);
    start += plan.normal[index];
  });
});

function simulate(spin: (session: classic.SlotSession, plan: SlotOddsPlan) => classic.SlotSession, plan: SlotOddsPlan, spins: number) {
  let session = classic.newSession(2 ** 50);
  const start = session.balanceCents;
  let bets = 0;
  for (let index = 0; index < spins; index++) {
    if (session.pendingBonus) session = classic.settleBonus(session);
    const before = session.freeSpins;
    session = spin(session, plan);
    if (before === 0) bets += 1000;
  }
  if (session.pendingBonus) session = classic.settleBonus(session);
  return (session.balanceCents - start + bets) / bets;
}

test("simulado, el motor paga lo que dice la tabla editada", () => {
  const table = editionII.ODDS;
  const odds = { ...baseOdds(table), [comboId(5, 5)]: 40_000, [comboId(0, 3)]: 30 };
  const plan = validateOdds(table, odds);
  const rng = seeded(5);
  const rtp = simulate((session, current) => editionII.spin(session, 1000, 9600, rng, classic.BETS, current), plan, 400_000);
  assert.ok(Math.abs(rtp - plan.rtpBps / 10000) < 0.02, `${rtp} contra ${plan.rtpBps}`);

  const classicTable = classic.classicOddsTable();
  const classicPlan = validateOdds(classicTable, { ...baseOdds(classicTable), [comboId(5, 3)]: 1000 });
  const classicRng = seeded(11);
  const classicRtp = simulate((session, current) => classic.spin(session, 1000, 9600, classicRng, undefined, 0, classic.BETS, current), classicPlan, 400_000);
  assert.ok(Math.abs(classicRtp - classicPlan.rtpBps / 10000) < 0.02, `${classicRtp} contra ${classicPlan.rtpBps}`);
});
