/** Reel travel and stop curve. The payout grid is unchanged; only the scroll is. */

import { jokersCashJackpotSlugs, jokersDiceSlugs } from "@homebet/proveedores/catalog";

export const spinTargetMs = { 1: 1200, 2: 700, 3: 350 } as const;
const desktopLandingFloorMs = { 1: 200, 2: 160, 3: 120 } as const;
// A touch spin often hears the result after the time budget. The real symbols still
// need a full deceleration into the window; the short desktop floor paints them at once.
const mobileLandingFloorMs = { 1: 980, 2: 640, 3: 280 } as const;
export const mobileCruiseStepMs = { 1: 42, 2: 29, 3: 18 } as const;

export type ReelSpeed = keyof typeof spinTargetMs;

export function usesFastReelSpin(slug: string, themeSlug?: string) {
  return (themeSlug ?? slug) === "bufon-de-onix" || slug === "clover-fest";
}

export function usesBlockDrop(slug: string) {
  return slug === "buffalo-thunder-ii";
}

// No rodillo: columna por columna, el bloque de abajo cae y se asienta primero, y los de
// arriba van apilándose encima de él hasta llenar la columna.
const blockDropStepMs = { 1: 115, 2: 68, 3: 33 } as const;
export const blockDropRevealMs = 320;
// El último bloque en caer dentro de una columna es siempre el de arriba (fila 0).
export const blockDropLastRow = 0;

export function blockDropDelayMs(speed: ReelSpeed, row: number, column: number, rows: number) {
  return (column * rows + (rows - 1 - row)) * blockDropStepMs[speed];
}

export function reelTravel(input: { live: boolean; compact: boolean; rows: number; column: number; cycleRows: number }) {
  if (!input.compact) return input.live ? input.cycleRows + input.rows + input.column : 18 + input.column * 6;
  // The result starts beyond the last row visible during the waiting loop.
  return input.live ? input.cycleRows + input.rows + 2 + input.column : input.rows + 8 + input.column * 2;
}

export function downwardReelStrip(rows: number, to: readonly number[] | null, cycle: readonly number[], travel: number) {
  const cycleStart = (cycle.length - travel % cycle.length) % cycle.length;
  return Array.from({ length: travel + rows }, (_, index) =>
    to && index < rows ? to[index] : cycle[(cycleStart + index) % cycle.length]);
}

export function reelOffsetPercent(steps: number, travel: number, stripLength: number, down: boolean) {
  return -100 * (down ? travel - steps : steps) / stripLength;
}

export function reelLandingMs(speed: ReelSpeed, elapsedMs: number, column: number, columns: number, compact: boolean) {
  const floor = (compact ? mobileLandingFloorMs : desktopLandingFloorMs)[speed];
  const landing = Math.max(floor, spinTargetMs[speed] - elapsedMs);
  return landing * (0.7 + 0.3 * column / Math.max(1, columns - 1));
}

const staggeredFirstStopMs = { 1: 560, 2: 380, 3: 240 } as const;
const staggeredStopIntervalMs = { 1: 260, 2: 215, 3: 180 } as const;
const diceStopIntervalMs = { 1: 420, 2: 300, 3: 180 } as const;
const cashStopIntervalMs = { 1: 520, 2: 380, 3: 260 } as const;
export const fastReelStepMs = { 1: 7, 2: 5, 3: 4 } as const;

export function staggeredReelStopMs(speed: ReelSpeed, column: number, gameSlug?: string) {
  const intervals = gameSlug && jokersCashJackpotSlugs.has(gameSlug) ? cashStopIntervalMs
    : gameSlug && jokersDiceSlugs.has(gameSlug) ? diceStopIntervalMs : staggeredStopIntervalMs;
  return staggeredFirstStopMs[speed] + intervals[speed] * column;
}

export const chilliStepMs = { 1: 30, 2: 20, 3: 12 } as const;

/** Keep the reels at cruising speed until each column brakes over its last three cells. */
export function chilliReelLanding(speed: ReelSpeed, column: number) {
  const stepMs = chilliStepMs[speed];
  const duration = staggeredReelStopMs(speed, column);
  const reboundMs = { 1: 90, 2: 70, 3: 48 }[speed];
  const brakeMs = 5 * stepMs;
  const cruiseMs = duration - brakeMs - reboundMs;
  const travel = Math.round(cruiseMs / stepMs) + 3;
  return { duration, travel, cruiseMs, reboundMs };
}

/** Join the waiting loop at its current speed and brake continuously to zero. */
export function mobileLiveLanding(speed: ReelSpeed, targetMs: number, start: number, travel: number) {
  const cruiseMs = (travel - start) * mobileCruiseStepMs[speed];
  const duration = Math.max(cruiseMs * 1.5, Math.min(targetMs, cruiseMs * 3));
  const firstControlPoint = duration / (3 * cruiseMs);
  return { duration, easing: `cubic-bezier(${1 / 3}, ${firstControlPoint}, ${2 / 3}, 1)` };
}
