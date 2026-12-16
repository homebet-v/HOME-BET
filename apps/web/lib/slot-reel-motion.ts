/** Reel travel and stop curve. The payout grid is unchanged; only the scroll is. */

export const spinTargetMs = { 1: 1200, 2: 700, 3: 350 } as const;
const desktopLandingFloorMs = { 1: 200, 2: 160, 3: 120 } as const;
// A touch spin often hears the result after the time budget. The real symbols still
// need a full deceleration into the window; the short desktop floor paints them at once.
const mobileLandingFloorMs = { 1: 980, 2: 640, 3: 280 } as const;
export const mobileCruiseStepMs = { 1: 42, 2: 29, 3: 18 } as const;

export type ReelSpeed = keyof typeof spinTargetMs;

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
export const fastReelStepMs = { 1: 7, 2: 5, 3: 4 } as const;
export const downwardBrakeCycles = 2;

export function staggeredReelStopMs(speed: ReelSpeed, column: number) {
  return staggeredFirstStopMs[speed] + staggeredStopIntervalMs[speed] * column;
}

const downwardBrakeFactor = 1.6;
export const downwardBrakeEasing = `cubic-bezier(${1 / 3}, ${downwardBrakeFactor / 3}, ${2 / 3}, 1)`;

export function downwardReelBrake(speed: ReelSpeed, elapsedMs: number, travel: number, rows: number, cycleRows: number) {
  const phase = elapsedMs / fastReelStepMs[speed] % cycleRows;
  // Jump over whole, identical cycles so the visible symbols stay in place.
  const minimum = rows + downwardBrakeCycles * cycleRows;
  const remaining = minimum + (travel - phase - minimum) % cycleRows;
  return { start: travel - remaining, duration: remaining * fastReelStepMs[speed] * downwardBrakeFactor };
}

export function downwardReelBrakeLimitMs(speed: ReelSpeed, rows: number, cycleRows: number) {
  return (rows + (downwardBrakeCycles + 1) * cycleRows) * fastReelStepMs[speed] * downwardBrakeFactor;
}

/** Join the waiting loop at its current speed and brake continuously to zero. */
export function mobileLiveLanding(speed: ReelSpeed, targetMs: number, start: number, travel: number) {
  const cruiseMs = (travel - start) * mobileCruiseStepMs[speed];
  const duration = Math.max(cruiseMs * 1.5, Math.min(targetMs, cruiseMs * 3));
  const firstControlPoint = duration / (3 * cruiseMs);
  return { duration, easing: `cubic-bezier(${1 / 3}, ${firstControlPoint}, ${2 / 3}, 1)` };
}
