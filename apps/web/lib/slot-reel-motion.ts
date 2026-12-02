/** Reel travel and stop curve. The payout grid is unchanged; only the scroll is. */

export const spinTargetMs = { 1: 1200, 2: 700, 3: 350 } as const;
const desktopLandingFloorMs = { 1: 200, 2: 160, 3: 120 } as const;
// A touch spin often hears the result after the time budget. The real symbols still
// need a full deceleration into the window; the short desktop floor paints them at once.
const mobileLandingFloorMs = { 1: 980, 2: 640, 3: 280 } as const;

export type ReelSpeed = keyof typeof spinTargetMs;

export function reelTravel(input: { live: boolean; compact: boolean; rows: number; column: number; cycleRows: number }) {
  if (!input.compact) return input.live ? input.cycleRows + input.rows + input.column : 18 + input.column * 6;
  // Keep at least eight filler cells under the window so the result cannot already be on screen.
  const approach = input.rows + 8 + input.column * 2;
  return input.live ? input.cycleRows + approach : approach;
}

export function reelLandingMs(speed: ReelSpeed, elapsedMs: number, column: number, columns: number, compact: boolean) {
  const floor = (compact ? mobileLandingFloorMs : desktopLandingFloorMs)[speed];
  const landing = Math.max(floor, spinTargetMs[speed] - elapsedMs);
  return landing * (0.7 + 0.3 * column / Math.max(1, columns - 1));
}

export type ReelStopFrame = { steps: number; offset: number; easing?: string };

/** Linear spin, then one deceleration that carries the result into the window. */
export function mobileStopFrames(start: number, travel: number, rows: number): ReelStopFrame[] {
  const span = Math.max(travel - start, 1);
  const brakeAt = Math.min(travel - 0.35, Math.max(start + 1, travel - rows - 1));
  const spinPortion = Math.min(0.6, Math.max(0.42, ((brakeAt - start) / span) * 0.75));
  return [
    { steps: start, offset: 0, easing: "linear" },
    { steps: brakeAt, offset: spinPortion, easing: "cubic-bezier(0.15, 0.45, 0.2, 1)" },
    { steps: travel, offset: 1 },
  ];
}
