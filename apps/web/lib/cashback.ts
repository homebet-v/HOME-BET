export type CashbackRules = {
  id: string;
  enabled: boolean;
  cadence: "weekly" | "monthly";
  rate_bps: number;
  minimum_stake_cents: number | null;
  starts_at: string;
  ends_at: string | null;
  release_time: string;
  effective_from: string;
};

export type AvailableCashback = {
  rule_id: string;
  period_start: string;
  period_end: string;
  amount_cents: string;
};

export type PlayerCashbackStatus = "active" | "disabled" | "no_play" | "below_minimum" | "no_loss"
  | "below_unit" | "scheduled" | "unverified" | "house_suspended" | "available" | "claimed";

export type PlayerCashbackPeriod = AvailableCashback & {
  cadence: CashbackRules["cadence"];
  release_at: string;
  rate_bps: number;
  minimum_stake_cents: string | null;
  stakes_cents: string;
  prizes_cents: string;
  loss_cents: string;
  claimed_at: string | null;
  status: PlayerCashbackStatus;
  is_current: boolean;
};

const localDate = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeStyle: "short", timeZone: "UTC" });

export function formatCashbackLocalDate(value: string) {
  return localDate.format(new Date(`${value}Z`));
}
