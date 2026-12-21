import assert from "node:assert/strict";
import { test } from "node:test";
import { BETS, FREE_SPINS_AWARD, OUTCOMES, PAYLINES, PAYTABLE, TICKET_COUNT, FEATURE_TICKETS, evaluateGrid, expectedRtp, jokersCashEngine, jokersEngine, newSession, settleBonus, spin } from "./slot-engine-5x3.ts";
import { cashJackpotAverageMultiplier, cashJackpotTiers, createCashJackpotDemoBoard, firstCashJackpotMatch, isCashJackpotTrigger } from "./jokers-cash-jackpot.ts";
function seeded(seed = 73512) { return (max: number) => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) % max; }; }
function first(ticket: number, seed = 8484) { const rng = seeded(seed); let initial = true; return (max: number) => { if (initial) { initial = false; assert.equal(max, TICKET_COUNT); return ticket; } return rng(max); }; }
const normalEnd = (rtp = 9600) => OUTCOMES.reduce((sum, outcome) => sum + (rtp - 800) * outcome.weight, 0);

test("Cash Jackpot se activa con tres Coronas Bonus en cualquier posición", () => {
  for (const count of [3, 4, 5]) {
    const grid = [7, 7, 7, 7, 7, ...Array.from({ length: 10 }, (_, index) => index % 6)];
    grid.fill(1, count, 5);
    assert.ok(isCashJackpotTrigger({ grid }));
  }
  const scattered = Array.from({ length: 15 }, (_, index) => [2, 9, 12].includes(index) ? 7 : 1 + index % 5);
  assert.equal(jokersCashEngine.evaluateGrid(scattered).length, 0);
  assert.equal(isCashJackpotTrigger({ grid: scattered }), true);
  assert.equal(isCashJackpotTrigger({ grid: scattered.map((symbol, index) => index === 2 ? 6 : symbol) }), false);
});

test("los tickets dispersos generan tres Coronas Bonus sin pagar una línea", () => {
  const rtp = 9600;
  const normalTicketEnd = jokersCashEngine.OUTCOMES.reduce((sum, outcome) => sum + outcome.weight * (rtp - 300), 0);
  for (const seed of [1, 17, 235, 8325]) {
    const rng = seeded(seed);
    const round = jokersCashEngine.spin(newSession(), BETS[2], rtp,
      max => max === jokersCashEngine.TICKET_COUNT ? normalTicketEnd : rng(max)).lastRound!;
    assert.equal(round.grid.filter(symbol => symbol === 7).length, 3);
    assert.equal(isCashJackpotTrigger(round), true);
    assert.equal(round.payoutCents, 0);
    assert.deepEqual(round.wins, []);
  }
});

test("el tablero de Cash Jackpot tiene 15 casillas y solo cuenta el primer trío revelado", () => {
  assert.deepEqual(cashJackpotTiers.map(({ multiplier }) => multiplier), [150, 100, 50, 25, 15, 8]);
  for (const seed of [1, 17, 235, 8325]) {
    const board = createCashJackpotDemoBoard(seeded(seed));
    assert.equal(board.length, 15);
    const occurrences = cashJackpotTiers.map(tier => board.filter(cell => cell === tier).length);
    assert.deepEqual(occurrences.sort(), [2, 2, 2, 3, 3, 3]);
    assert.ok(firstCashJackpotMatch(board.slice(0, 13)));
  }
  const [grand, mega] = cashJackpotTiers;
  assert.equal(firstCashJackpotMatch([grand, mega, grand, mega]), undefined);
  assert.equal(firstCashJackpotMatch([grand, mega, grand, mega, mega, grand]), mega);
});

test("el RTP de Cash incluye el Jackpot además del premio de línea", () => {
  const linePayout = jokersCashEngine.OUTCOMES.reduce((sum, outcome) => sum + outcome.weight * outcome.multiplier, 0);
  const jackpotWeight = jokersCashEngine.OUTCOMES.filter(outcome => outcome.symbol === 7 && outcome.count >= 3)
    .reduce((sum, outcome) => sum + outcome.weight, 0);
  const jokerWeight = jokersCashEngine.OUTCOMES.filter(outcome => outcome.symbol === 6 && outcome.count >= 3)
    .reduce((sum, outcome) => sum + outcome.weight, 0);
  const originalJackpotWeight = jokersEngine.OUTCOMES.filter(outcome => outcome.symbol === 7 && outcome.count >= 3)
    .reduce((sum, outcome) => sum + outcome.weight, 0);
  const totalJackpotWeight = jackpotWeight + jokersCashEngine.jackpotScatterWeight;
  assert.equal(totalJackpotWeight, originalJackpotWeight, "se redistribuyen los tickets Bonus existentes");
  const pricing = linePayout + totalJackpotWeight * cashJackpotAverageMultiplier + jokerWeight * 3;
  assert.equal(jokersCashEngine.TICKET_COUNT, pricing * 10000);
  assert.ok(Math.abs(jokersCashEngine.expectedRtp(9600) - 0.96) < 1e-12);
});

test("25 líneas únicas de cinco rodillos y pagos desde el primero por 3, 4 y 5", () => {
  assert.equal(PAYLINES.length, 25); assert.equal(new Set(PAYLINES.map(line => line.join(","))).size, 25);
  assert(TICKET_COUNT <= 2 ** 32);
  for (const [index, line] of PAYLINES.entries()) {
    assert.equal(line.length,5);line.forEach((cell,column)=>{assert.equal(cell % 5,column);if(column>0)assert(Math.abs(Math.floor(cell/5)-Math.floor(line[column-1]/5))<=1,"no saltar la fila central");});
    for(const count of [3,4,5]) {const grid=Array<number>(15).fill(7);line.slice(0,count).forEach(cell=>{grid[cell]=2;});const wins=evaluateGrid(grid);const win=wins.find(item=>item.line===index)!;assert(win);assert.equal(win.count,count);assert.deepEqual(win.cells,line.slice(0,count));assert.equal(win.multiplier,PAYTABLE[2][count-3]);}
  }
  const shifted=Array<number>(15).fill(7);PAYLINES[0].slice(1).forEach(cell=>{shifted[cell]=5;});assert.equal(evaluateGrid(shifted).length,0);
});
test("WILD elige el mayor pago por línea, scatter interrumpe y se suman líneas simultáneas", () => {
  const grid=Array<number>(15).fill(7);[6,6,6,0,7].forEach((symbol,i)=>{grid[PAYLINES[0][i]]=symbol;});
  const [win]=evaluateGrid(grid);assert.equal(win.symbol,5);assert.equal(win.count,3);assert.equal(win.multiplier,50);
  grid[PAYLINES[0][1]]=7;assert.equal(evaluateGrid(grid).length,0);
  for(const line of PAYLINES.slice(0,3))line.forEach(cell=>{grid[cell]=1;});assert.equal(evaluateGrid(grid).length,25);
  assert.throws(()=>evaluateGrid([0,0,0]));assert.throws(()=>evaluateGrid(Array(15).fill(8)));
});
test("cada tramo de resultado genera una grilla y un pago coherentes; RTP exacto", () => {
  for(const rtp of [8000,9234,9600,9800]){
    assert.ok(Math.abs(expectedRtp(rtp)-rtp/10000)<1e-12);
    assert(normalEnd(rtp)+2*FEATURE_TICKETS<TICKET_COUNT);
    let ticket=0;
    for(const [index,outcome]of OUTCOMES.entries()){
      const session=spin(newSession(),BETS[2],rtp,first(ticket,1000+index));const round=session.lastRound!;
      assert.equal(round.grid.length,15);assert.equal(round.kind,"win");assert.deepEqual(round.wins,evaluateGrid(round.grid));assert.deepEqual(round.wins,outcome.wins);assert.equal(round.wins.find(win=>win.line===outcome.line)!.count,outcome.count);assert.equal(round.payoutCents,BETS[2]*outcome.multiplier);
      ticket+=(rtp-800)*outcome.weight;
    }
  }
});
test("features no duplican cobros ni apuestas; gratuitos conservan apuesta y RTP", () => {
  let session=spin(newSession(),BETS[1],9600,first(normalEnd()));assert.equal(session.lastRound!.kind,"free-spins");assert.equal(session.lastRound!.grid.filter(s=>s===7).length,3);assert.equal(session.freeSpins,FREE_SPINS_AWARD);
  const start=session.balanceCents;
  for(let i=0;i<FREE_SPINS_AWARD;i++){session=spin(session,BETS[5],8000,first(0,10+i));assert.equal(session.lastRound!.betCents,BETS[1]);assert.equal(session.lastRound!.rtpBps,9600);assert.equal(session.lastRound!.isFree,true);assert.equal(session.totalBetCents,BETS[1]);assert.equal(session.pendingBonus,null);}
  assert.equal(session.freeSpins,0);assert(session.balanceCents>=start);
  const pending=spin(newSession(),BETS[2],9600,first(normalEnd()+FEATURE_TICKETS));assert.equal(pending.lastRound!.kind,"bonus");assert.equal(pending.lastRound!.grid.filter(s=>s===6).length,3);assert.throws(()=>spin(pending,BETS[2],9600));
  const settled=settleBonus(pending);assert.equal(settled.balanceCents,pending.balanceCents+pending.pendingBonus!.rewardCents);assert.throws(()=>settleBonus(settled));
});
test("Buffalo admite las apuestas de Jokers y conserva los giros gratis iniciados con apuestas anteriores", () => {
  const stakes = [50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000, 5_000_000, 7_500_000, 10_000_000];
  const initial = newSession(10_000_000);
  for (const stake of stakes) {
    const next = spin(initial, stake, 9600, first(TICKET_COUNT - 1), stakes);
    assert.equal(next.balanceCents, initial.balanceCents - stake);
  }
  assert.throws(() => spin(initial, BETS[0], 9600, seeded(), stakes));
  const oldFreeSpins = spin(initial, BETS[1], 9600, first(normalEnd()));
  const next = spin(oldFreeSpins, stakes[0], 9600, first(0), stakes);
  assert.equal(next.lastRound!.betCents, BETS[1]);
  assert.equal(next.totalBetCents, oldFreeSpins.totalBetCents);
});
test("20.000 rondas: balance entero, pérdidas sin líneas y errores sin débito", () => {
  let session=newSession(100000000000);const start=session.balanceCents,rng=seeded(16864);
  for(let i=0;i<20000;i++){
    session=session.pendingBonus?settleBonus(session):spin(session,BETS[0],9600,rng);
    assert.equal(session.balanceCents,start-session.totalBetCents+session.totalPaidCents);assert(Number.isSafeInteger(session.balanceCents));
    assert.deepEqual(session.lastRound!.wins,evaluateGrid(session.lastRound!.grid));if(session.lastRound!.kind==="loss")assert.equal(session.lastRound!.wins.length,0);
  }
  const fresh=newSession();assert.throws(()=>spin(fresh,1,9600));assert.throws(()=>spin(fresh,BETS[0],7999));assert.throws(()=>spin(fresh,BETS[0],9600,()=>-1));assert.throws(()=>spin(newSession(0),BETS[0],9600));assert.throws(()=>spin({...fresh,rounds:Number.MAX_SAFE_INTEGER},BETS[0],9600));assert.equal(fresh.balanceCents,1000000);
});

test("la captura del usuario no paga: el limón debe pasar por el centro del segundo rodillo", () => {
  const screenshot = [2,1,2,1,4, 1,0,3,1,1, 2,2,5,2,4];
  assert.equal(evaluateGrid(screenshot).length,0);
  const corrected = [...screenshot]; corrected[6]=2;
  const wins=evaluateGrid(corrected);
  assert(wins.some(win=>win.cells?.join(",")==="10,6,2"));
  assert(wins.every(win=>win.symbol===2 && win.cells?.includes(6)));
});
test("los premios con líneas compartidas se cobran sumando cada línea una sola vez", () => {
  let ticket=0;
  for (const outcome of OUTCOMES) {
    if(outcome.wins.length>1){
      const session=spin(newSession(),BETS[2],9600,first(ticket,31997));
      assert(session.lastRound!.wins.length>1);
      assert.equal(new Set(session.lastRound!.wins.map(win=>win.line)).size,session.lastRound!.wins.length);
      assert.equal(session.lastRound!.payoutCents,session.lastRound!.wins.reduce((sum,win)=>sum+BETS[2]*win.multiplier,0));
      assert.equal(session.balanceCents,1000000-BETS[2]+session.lastRound!.payoutCents);
      return;
    }
    ticket+=(9600-800)*outcome.weight;
  }
  assert.fail("debe existir un tramo con varias líneas válidas");
});

test("Jokers paga únicamente las tres filas, la V y la V invertida", () => {
  const lines = [[5, 6, 7, 8, 9], [0, 1, 2, 3, 4], [10, 11, 12, 13, 14], [0, 6, 12, 8, 4], [10, 6, 2, 8, 14]];
  assert.deepEqual(jokersEngine.PAYLINES, lines);

  const gridFor = (line: readonly number[]) => {
    const grid = Array.from({ length: 15 }, (_, cell) => [1, 3, 4, 5, 0][cell % 5]);
    line.forEach(cell => { grid[cell] = 2; });
    return grid;
  };
  for (const [index, line] of lines.entries()) {
    assert.deepEqual(jokersEngine.evaluateGrid(gridFor(line)), [{ line: index, symbol: 2, count: 5, multiplier: 40, cells: line }]);
  }
  const formerLine = gridFor([0, 1, 7, 3, 4]);
  assert.deepEqual(jokersEngine.evaluateGrid(formerLine), []);
  assert.ok(evaluateGrid(formerLine).length > 0);
});

test("Jokers aplica los ocho pagos y el Joker solo sustituye símbolos normales", () => {
  const centerWin = (symbols: number[]) => jokersEngine.evaluateGrid([
    5, 4, 3, 2, 1, ...symbols, 1, 2, 3, 4, 5,
  ]).find((win) => win.line === 0);
  const payouts = [
    [1, 4, 8, 40], [0, 4, 8, 40], [0, 4, 10, 40], [0, 4, 10, 40],
    [0, 10, 40, 200], [0, 10, 40, 200], [0, 20, 200, 1000], [0, 10, 50, 250],
  ];
  for (const [symbol, row] of payouts.entries()) {
    for (const [index, multiplier] of row.entries()) {
      const count = index + 2;
      const filler = symbol === 6 ? 7 : (symbol + 1) % 6;
      const win = centerWin(Array.from({ length: 5 }, (_, column) => column < count ? symbol : filler));
      if (!multiplier) assert.equal(win?.symbol, symbol === 6 ? 0 : undefined);
      else {
        assert.equal(win?.symbol, symbol);
        assert.equal(win?.count, count);
        assert.equal(win?.multiplier, multiplier);
      }
    }
  }
  assert.equal(centerWin([5, 6, 5, 2, 0])?.multiplier, 10);
  assert.equal(centerWin([7, 6, 7, 2, 0]), undefined);
});

test("Jokers liquida todos los tramos, incluidos los que pagan y activan una función", () => {
  const engine = jokersEngine;
  const rtp = 9600;
  const bet = BETS[0];
  assert.ok(Math.abs(engine.expectedRtp(rtp) - rtp / 10000) < 1e-12);
  let ticket = 0;
  for (const [index, outcome] of engine.OUTCOMES.entries()) {
    const random = seeded(23001 + index);
    let initial = true;
    const spinTicket = () => engine.spin(newSession(), bet, rtp, (max) => {
      if (!initial) return random(max);
      initial = false;
      assert.equal(max, engine.TICKET_COUNT);
      return ticket;
    });
    let next: ReturnType<typeof spinTicket>;
    try {
      next = spinTicket();
    } catch (error) {
      throw new Error(`Tramo ${index}, símbolo ${outcome.symbol}, cantidad ${outcome.count}, línea ${outcome.line}`, { cause: error });
    }
    const round = next.lastRound!;
    assert.deepEqual(round.wins, engine.evaluateGrid(round.grid));
    const paidLine = round.wins.find((win) => win.line === outcome.line);
    assert.equal(paidLine?.multiplier, engine.PAYTABLE[outcome.symbol][outcome.count - 2]);
    assert.equal(round.payoutCents, bet * outcome.multiplier);
    assert.equal(next.balanceCents, newSession().balanceCents - bet + round.payoutCents);
    assert.equal(next.freeSpins, 0);
    assert.equal(Boolean(next.pendingBonus), outcome.symbol === 6);
    assert.equal(round.kind, outcome.symbol === 6 ? "bonus" : "win");
    ticket += (rtp - 300) * outcome.weight;
  }
  for (const [edge, kind] of [[ticket, "bonus"], [ticket + engine.FEATURE_TICKETS, "loss"]] as const) {
    const random = seeded(edge);
    let initial = true;
    const next = engine.spin(newSession(), bet, rtp, (max) => {
      if (!initial) return random(max);
      initial = false;
      return edge;
    });
    assert.equal(next.lastRound?.kind, kind);
    assert.equal(next.freeSpins, 0);
    assert.equal(next.lastRound?.payoutCents, 0);
  }
  let freeTicket = 0;
  for (const outcome of engine.OUTCOMES) {
    if (outcome.symbol >= 6) {
      const random = seeded(9343 + freeTicket);
      let initial = true;
      const next = engine.spin({ ...newSession(), freeSpins: 1, featureBetCents: bet, featureRtpBps: rtp }, bet, rtp, (max) => {
        if (!initial) return random(max);
        initial = false;
        return freeTicket;
      });
      assert.equal(next.lastRound?.kind, "win");
      assert.equal(next.lastRound?.payoutCents, bet * outcome.multiplier);
      assert.equal(next.totalBetCents, 0);
      assert.equal(next.pendingBonus, null);
      assert.equal(next.freeSpins, 0);
    }
    freeTicket += 10000 * outcome.weight;
  }
});
