import assert from "node:assert/strict";
import { test } from "node:test";
import { mobileStopFrames, reelLandingMs, reelTravel } from "./slot-reel-motion.ts";

const rows = 3;
const cycleRows = 8;

test("el escritorio conserva el recorrido de siempre", () => {
  assert.equal(reelTravel({ live: false, compact: false, rows, column: 0, cycleRows }), 18);
  assert.equal(reelTravel({ live: false, compact: false, rows, column: 4, cycleRows }), 42);
  assert.equal(reelTravel({ live: true, compact: false, rows, column: 2, cycleRows }), cycleRows + rows + 2);
});

test("en el móvil el resultado entra después del frenado, en cualquier fase del giro", () => {
  for (const column of [0, 1, 2, 3, 4]) {
    for (const live of [false, true]) {
      const travel = reelTravel({ live, compact: true, rows, column, cycleRows });
      const starts = live ? [0, cycleRows / 2, cycleRows - 0.01] : [0];
      for (const start of starts) {
        const frames = mobileStopFrames(start, travel, rows);
        const brake = frames[1]!;
        assert.ok(brake.steps <= travel - rows, `el frenado ya muestra el resultado en columna ${column}`);
        assert.ok(travel - start >= rows + 8, `el recorrido móvil es corto en columna ${column}`);
        assert.equal(frames.at(-1)?.steps, travel);
        assert.ok(brake.offset <= 0.6);
        assert.ok(frames[0]?.steps === start);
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
