import { parseDepositAmount } from "./deposits.ts";

const quantity = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2 });
const hundred = BigInt(100);
const zero = BigInt(0);

export function formatChips(cents: number | bigint): string {
  const amount = BigInt(cents);
  const negative = amount < zero;
  const absolute = negative ? -amount : amount;
  const decimal = `${negative ? "-" : ""}${absolute / hundred}.${String(absolute % hundred).padStart(2, "0")}` as `${number}`;
  return quantity.format(decimal);
}

export function parseHouseChipAssignment(value: string): number {
  const amount = value.trim();
  const grouped = /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/;
  return parseDepositAmount(grouped.test(amount) ? amount.replaceAll(".", "") : amount);
}

/** Below this an active house is flagged in Home: 500 chips. */
export const lowHouseChipsCents = 50_000;

export function houseChipStatus(status: "active" | "suspended", availableCents: number) {
  if (status === "suspended") return "suspended" as const;
  if (availableCents === 0) return "empty" as const;
  return availableCents < lowHouseChipsCents ? "low" as const : "ready" as const;
}
