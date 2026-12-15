import type { DepositBonus } from "./deposits";

export const bonusAnimations = {
  none: "Sin animación",
  glow: "Brillo",
  pulse: "Pulso",
  float: "Flotante",
  shine: "Destello",
} as const;

export type BonusCardDesign = {
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  cardColor: string;
  buttonColor: string;
  textColor: string;
  goldButton: boolean;
  goldInk: string;
  infoX: number;
  infoY: number;
  infoSize: number;
  animation: keyof typeof bonusAnimations;
};

export type BonusCardDetails = Pick<DepositBonus, "name" | "kind" | "amount" | "minimumCents" | "maximumCents" | "capCents" | "endsAt"> & {
  terms: string;
};

export const bonusCardRanges = {
  x: [0, 100],
  y: [0, 100],
  width: [36, 100],
  height: [40, 76],
  fontSize: [11, 20],
  infoX: [0, 100],
  infoY: [0, 100],
  infoSize: [28, 64],
} as const;

export const defaultBonusCard: BonusCardDesign = {
  x: 50, y: 88, width: 38, height: 44, fontSize: 14,
  cardColor: "#16172a", buttonColor: "#4338ca", textColor: "#ffffff",
  goldButton: true, goldInk: "#3b0764", infoX: 100, infoY: 0, infoSize: 36, animation: "none",
};

export const bonusInfoInset = 8;
const hexColor = /^#[0-9a-f]{6}$/i;
export const bonusImageTypes = "image/jpeg,image/png,image/webp";
export const maxBonusImageSize = 3_000_000;
export const maxBonusTermsLength = 3_000;

export function bonusButtonFontSize(size: number) {
  return size * 13 / 10;
}

export function normalizeBonusCard(value: unknown): BonusCardDesign {
  const data = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const number = (key: keyof typeof bonusCardRanges) => {
    const candidate = data[key];
    const [min, max] = bonusCardRanges[key];
    return typeof candidate === "number" && Number.isInteger(candidate) && candidate >= min && candidate <= max
      ? candidate : defaultBonusCard[key];
  };
  const color = (key: "cardColor" | "buttonColor" | "textColor" | "goldInk") => {
    const candidate = data[key];
    return typeof candidate === "string" && hexColor.test(candidate) ? candidate : defaultBonusCard[key];
  };
  return {
    x: number("x"), y: number("y"), width: number("width"), height: number("height"), fontSize: number("fontSize"),
    cardColor: color("cardColor"), buttonColor: color("buttonColor"), textColor: color("textColor"),
    goldButton: typeof data.goldButton === "boolean" ? data.goldButton : defaultBonusCard.goldButton,
    goldInk: color("goldInk"), infoX: number("infoX"), infoY: number("infoY"), infoSize: number("infoSize"),
    animation: typeof data.animation === "string" && Object.hasOwn(bonusAnimations, data.animation)
      ? data.animation as BonusCardDesign["animation"] : defaultBonusCard.animation,
  };
}

export function bonusArtworkPath(casinoId: string, bonusId: string, path: string | null) {
  const prefix = `${casinoId}/bonuses/${bonusId}/`;
  if (!path?.startsWith(prefix)) return null;
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$/.test(path.slice(prefix.length)) ? path : null;
}

