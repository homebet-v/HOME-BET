export type PlayerPlayHour = {
  hour: number;
  rounds: number;
  seconds: number;
};

export type PlayerStatistics = {
  depositedCents: string;
  withdrawnCents: string;
  currentStreak: number;
  bestStreak: { days: number; start: string; end: string } | null;
  hours: PlayerPlayHour[];
};
