import { parseDepositAmount } from "./deposits.ts";
import { formatChips } from "./house-chips.ts";

/** fixed: value in cents. percentage: value in hundredths of a percent (20% = 2000), with a cap in cents. */
export type RewardMode = "fixed" | "percentage";
export type Reward = { mode: RewardMode; value: number; capCents: number | null };

export type ReferralRules = {
  enabled: boolean;
  min_deposit_cents: number;
  expiry_days: number;
  monthly_limit: number | null;
  referrer_mode: RewardMode;
  referrer_value: number;
  referrer_cap_cents: number | null;
  referred_mode: RewardMode;
  referred_value: number;
  referred_cap_cents: number | null;
};

export const referralRulesDefaults: ReferralRules = {
  enabled: false, min_deposit_cents: 5000000, expiry_days: 30, monthly_limit: 20,
  referrer_mode: "fixed", referrer_value: 1000000, referrer_cap_cents: null,
  referred_mode: "percentage", referred_value: 2000, referred_cap_cents: 2000000,
};

export type ReferralStatus = "pending" | "qualified" | "paid" | "expired";
export const referralStatusLabels: Record<ReferralStatus, string> = {
  pending: "Esperando su primera carga",
  qualified: "Acreditando",
  paid: "Acreditado",
  expired: "Vencido",
};

export type ReferralOverview = {
  enabled: boolean;
  rules: Omit<ReferralRules, "enabled" | "monthly_limit"> | null;
  code: string | null;
  can_enter_code: boolean;
  referred_by: {
    name: string | null; status: ReferralStatus; reward_cents: number; expires_at: string; min_deposit_cents: number;
    referred_mode: RewardMode; referred_value: number; referred_cap_cents: number | null;
  } | null;
  earned_cents: number;
  referrals: { id: string; name: string | null; status: ReferralStatus; reward_cents: number; linked_at: string; paid_at: string | null; note: string }[];
};

export type LinkResult = "linked" | "already_linked" | "closed" | "disabled" | "invalid" | "own" | "mutual" | "denied";
export const linkMessages: Record<LinkResult, string> = {
  linked: "Listo: el código quedó registrado.",
  already_linked: "Tu cuenta ya tiene un código de recomendador.",
  closed: "El código se puede poner solo antes de tu primera carga.",
  disabled: "La casa no tiene recomendados activos en este momento.",
  invalid: "Ese código no existe o no está disponible.",
  own: "No podés usar tu propio código.",
  mutual: "No podés usar el código de alguien que vos recomendaste.",
  denied: "No se pudo registrar el código.",
};

const codePattern = /^[A-HJ-NP-Z2-9]{6}$/;

/** Uppercases and drops spaces or dashes, as the database does. */
export function normalizeReferralCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isReferralCode(value: string): boolean {
  return codePattern.test(normalizeReferralCode(value));
}

/** Shows enough of a name to recognize a friend: "Ma***o". */
export function maskPlayerName(name: string | null): string {
  const letters = Array.from((name ?? "").trim().split(/\s+/)[0] ?? "");
  if (letters.length < 3) return "Jugador";
  return `${letters.slice(0, 2).join("")}***${letters.at(-1)}`;
}

const percent = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2 });

export function describeReward(reward: Reward): string | null {
  if (reward.mode === "fixed") return reward.value > 0 ? `${formatChips(reward.value)} fichas` : null;
  return `${percent.format(reward.value / 100)}% de la primera carga (hasta ${formatChips(reward.capCents ?? 0)} fichas)`;
}

/** Reads one reward from the admin form: chips for a fixed amount, a percentage with a cap otherwise. */
export function parseReward(mode: string, value: string, cap: string): Reward {
  if (mode === "fixed") {
    const text = value.trim();
    return { mode, value: text === "" || /^0+(?:[.,]0{1,2})?$/.test(text) ? 0 : parseDepositAmount(text), capCents: null };
  }
  if (mode !== "percentage") throw new Error("Elegí monto fijo o porcentaje.");
  if (!/^\d{1,3}(?:[.,]\d{1,2})?$/.test(value.trim())) throw new Error("Ingresá el porcentaje, por ejemplo 20 o 12,5.");
  const [whole, fraction = ""] = value.trim().replace(",", ".").split(".");
  const basisPoints = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (basisPoints < 1 || basisPoints > 10000) throw new Error("El porcentaje va de 0,01 a 100.");
  return { mode, value: basisPoints, capCents: parseDepositAmount(cap.trim()) };
}
