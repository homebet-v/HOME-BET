export type WelcomeBonusRules = {
  enabled: boolean;
  amount_cents: number;
  rollover_multiplier: number;
  max_credit_multiplier: number;
  expiry_days: number;
  max_wager_cents: number;
};

export type WelcomeBonus = {
  status: "active" | "ready" | "completed" | "expired" | "exhausted";
  amount_cents: number;
  target_cents: number;
  max_wager_cents: number | null;
  max_credit_cents: number;
  played_cents: number;
  balance_cents: number;
  credited_cents: number;
  expires_at: string;
};

export type WelcomeWallet = {
  total_cents: number;
  withdrawable_cents: number;
  welcome_bonus: WelcomeBonus | null;
};

export const welcomeBonusDefaults: WelcomeBonusRules = {
  enabled: false, amount_cents: 5000000, rollover_multiplier: 25, max_credit_multiplier: 2, expiry_days: 7, max_wager_cents: 2000000,
};
