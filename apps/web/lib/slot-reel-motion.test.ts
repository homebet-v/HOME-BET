import assert from "node:assert/strict";
import { test } from "node:test";
import { chilliReelLanding, downwardReelStrip, fastReelStepMs, mobileCruiseStepMs, mobileLiveLanding, reelLandingMs, reelOffsetPercent, reelTravel, staggeredReelStopMs, usesFastReelSpin } from "./slot-reel-motion.ts";

const rows = 3;
const cycleRows = 8;

test("el escritorio conserva el recorrido de siempre", () => {
  assert.equal(reelTravel({ live: false, compact: false, rows, column: 0, cycleRows }), 18);
  assert.equal(reelTravel({ live: false, compact: false, rows, column: 4, cycleRows }), 42);
  assert.equal(reelTravel({ live: true, compact: false, rows, column: 2, cycleRows }), cycleRows + rows + 2);
});

test("en móvil el resultado queda fuera del área visible mientras gira el rodillo", () => {
  for (const visibleRows of [3, 5]) {
    for (let column = 0; column < 5; column++) {
      const travel = reelTravel({ live: true, compact: true, rows: visibleRows, column, cycleRows });
      assert.ok(travel > cycleRows + visibleRows);
    }
  }
});

test("la llegada conserva la velocidad del giro en cualquier fase y frena hasta cero", () => {
  for (const speed of [1, 2, 3] as const) {
    for (const elapsed of [0, 150, 1400]) {
      for (const start of [0, 0.01, 4, 7.99]) {
        let previousDuration = 0;
        for (let column = 0; column < 5; column++) {
          const travel = reelTravel({ live: true, compact: true, rows: 5, column, cycleRows });
          const target = reelLandingMs(speed, elapsed, column, 5, true);
          const { duration, easing } = mobileLiveLanding(speed, target, start, travel);
          const [x1, y1, , y2] = easing.slice(13, -1).split(", ").map(Number);
          assert.ok(y1 >= 0.5 && y1 <= 1 && y2 === 1, "la curva desacelera sin volver a acelerar");
          const entryVelocity = (y1 / x1) * (travel - start) / duration;
          assert.ok(Math.abs(entryVelocity - 1 / mobileCruiseStepMs[speed]) < 1e-9);
          assert.ok(duration >= previousDuration, "se conserva el orden de frenado");
          previousDuration = duration;
        }
      }
    }
  }
});

test("un resultado tardío en el móvil no aplasta el aterrizaje", () => {
  assert.equal(reelLandingMs(1, 0, 4, 5, false), 1200);
  assert.ok(reelLandingMs(1, 1100, 4, 5, false) < 250);
  assert.ok(reelLandingMs(1, 1100, 4, 5, true) >= 980);
  assert.ok(reelLandingMs(1, 0, 0, 5, true) >= 1200 * 0.7);
  assert.ok(reelLandingMs(1, 0, 0, 5, true) < reelLandingMs(1, 0, 4, 5, true));
});

test("el giro hacia abajo muestra los símbolos finales al parar de golpe", () => {
  const from = [2, 5, 4], to = [7, 1, 6];
  const cycle = [...from, 0, 3, 1, 4, 2];
  for (const live of [false, true]) {
    for (const compact of [false, true]) {
      for (let column = 0; column < 5; column++) {
        const travel = reelTravel({ live, compact, rows, column, cycleRows });
        const strip = downwardReelStrip(rows, to, cycle, travel);
        assert.equal(strip.length, travel + rows);
        assert.deepEqual(strip.slice(travel), from);
        assert.deepEqual(strip.slice(0, rows), to);
        assert.ok(reelOffsetPercent(1, travel, strip.length, true) > reelOffsetPercent(0, travel, strip.length, true));
        const waiting = downwardReelStrip(rows, null, cycle, travel);
        assert.ok(travel - cycleRows >= rows, "el resultado queda fuera del recorrido continuo");
        assert.deepEqual(strip.slice(travel - cycleRows, travel - cycleRows + rows), from);
        assert.deepEqual(waiting.slice(rows), strip.slice(rows));
        assert.equal(Math.abs(reelOffsetPercent(travel, travel, strip.length, true)), 0);
      }
    }
  }
});

test("la parada escalonada conserva los intervalos de los cinco rodillos", () => {
  const expectedIntervals = { 1: 260, 2: 215, 3: 180 };
  for (const speed of [1, 2, 3] as const) {
    const stops = Array.from({ length: 5 }, (_, column) => staggeredReelStopMs(speed, column));
    assert.ok(fastReelStepMs[speed] < mobileCruiseStepMs[speed]);
    assert.ok(stops[0] >= 200);
    const intervals = stops.slice(1).map((stop, index) => stop - stops[index]);
    assert.ok(intervals.every(interval => interval === expectedIntervals[speed]));
  }
});

test("Jokers Dice conserva el giro rápido y distingue la pausa entre paradas", () => {
  const intervals = { 1: 420, 2: 300, 3: 180 };
  assert.deepEqual(fastReelStepMs, { 1: 7, 2: 5, 3: 4 });
  for (const speed of [1, 2, 3] as const) {
    const stops = Array.from({ length: 5 }, (_, column) => staggeredReelStopMs(speed, column, "jokers-2"));
    assert.equal(stops[0], staggeredReelStopMs(speed, 0));
    assert.deepEqual(stops.slice(1).map((stop, index) => stop - stops[index]), Array(4).fill(intervals[speed]));
  }
});

test("Clover Fest usa la misma animación rápida de Jokers en sus tres rodillos", () => {
  assert.equal(usesFastReelSpin("clover-fest"), true);
  assert.equal(usesFastReelSpin("jokers-2", "bufon-de-onix"), true);
  assert.equal(usesFastReelSpin("emerald-fortune"), false);
  for (const speed of [1, 2, 3] as const) {
    for (let column = 0; column < 3; column++) {
      assert.equal(staggeredReelStopMs(speed, column, "clover-fest"), staggeredReelStopMs(speed, column, "bufon-de-onix"));
    }
  }
});

test("Chilli Heat frena de izquierda a derecha y mantiene el resultado al rebotar", () => {
  const cycle = [3, 0, 5, 4, 1, 0, 2, 1];
  const result = [7, 5, 6];
  for (const speed of [1, 2, 3] as const) {
    let previousStop = 0;
    for (let column = 0; column < 5; column++) {
      const { travel, duration, cruiseMs, reboundMs } = chilliReelLanding(speed, column);
      assert.ok(cruiseMs > 0 && cruiseMs < duration - reboundMs);
      assert.ok(duration - reboundMs > previousStop, "la columna anterior ya debe estar quieta");
      const strip = downwardReelStrip(rows, result, cycle, travel);
      assert.deepEqual(strip.slice(travel), cycle.slice(0, rows));
      assert.deepEqual(strip.slice(0, rows), result);
      assert.ok(travel - cycle.length >= rows);
      previousStop = duration;
    }
  }
});
