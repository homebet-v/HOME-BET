import { HOUSE_BETS as ROAD_BETS } from "@homebet/proveedores/house-bets";
import { randomUint32, uniformIndex, type NextUint32 } from "@homebet/proveedores/game-random";

export { ROAD_BETS };
export const ROAD_STEPS = 12;
export const ROAD_RTP_BPS = 9700;

export const ROAD_RISKS = { easy: 85, medium: 72, hard: 55 } as const;
export type RoadRisk = keyof typeof ROAD_RISKS;
export type RoadRound = {
  id: string;
  wagerCents: number;
  risk: RoadRisk;
  rtpBps?: number;
  safePercent?: number;
  step: number;
  phase: "playing" | "lost" | "cashed";
  payoutCents: number;
};
export type RoadSession = { balance: number; round: RoadRound | null };

export function roadRtpBps(risk: RoadRisk): number {
  return risk === "hard" ? 9600 : ROAD_RTP_BPS;
}

export function roadRoundSafePercent(round: RoadRound): number {
  return round.safePercent ?? (round.risk === "hard" ? 60 : ROAD_RISKS[round.risk]);
}

export function roadMultiplierBps(risk: RoadRisk, step: number, rtpBps = roadRtpBps(risk), safePercent: number = ROAD_RISKS[risk]): number {
  if (!Object.hasOwn(ROAD_RISKS, risk) || !Number.isInteger(step) || step < 0 || step > ROAD_STEPS) throw new Error("Etapa inválida");
  if (step === 0) return 0;
  return Number(BigInt(rtpBps) * BigInt(100) ** BigInt(step) / BigInt(safePercent) ** BigInt(step));
}

export function roadPayoutCents(wagerCents: number, risk: RoadRisk, step: number, rtpBps = roadRtpBps(risk), safePercent: number = ROAD_RISKS[risk]): number {
  // Las rondas abiertas con la escala anterior conservan su importe hasta el cobro.
  if (!ROAD_BETS.includes(wagerCents) && wagerCents !== 250_000 && wagerCents !== 750_000) throw new Error("Apuesta inválida");
  return Number(BigInt(wagerCents) * BigInt(roadMultiplierBps(risk, step, rtpBps, safePercent)) / BigInt(10000));
}

export function roadRoll(nextUint32: NextUint32 = randomUint32): number {
  return uniformIndex(100, nextUint32);
}
