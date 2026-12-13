import assert from "node:assert/strict";
import { test } from "node:test";
import { mobileCruiseStepMs, mobileLiveLanding, reelLandingMs, reelTravel } from "./slot-reel-motion.ts";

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
