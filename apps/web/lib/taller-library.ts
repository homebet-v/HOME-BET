import { jokersGames, slotGames, type SlotGame } from "@homebet/proveedores/catalog";
import { slotDemoGames } from "./slot-editions";

export type TallerFamily = "jokers" | "themes" | "special";
export type TallerEdition = { slug: string; label: string };
export type TallerRow = { key: string; name: string; family: TallerFamily; detail: string; cover: string; accent: string; editions: TallerEdition[] };

export const familyLabels: Record<TallerFamily, string> = { jokers: "Jokers", themes: "Temáticas", special: "Especiales" };

const editionLabel = (game: SlotGame) => game.engine === "5x5" ? "III · 5×5" : game.engine === "5x3" ? "II · 5×3" : game.engine === "3-4-3" ? "3-4-3 · 10 líneas" : "I · 3×3";
const themeSlugs = new Set(slotGames.map(game => game.slug));
const jokersSlugs = new Set(jokersGames.map(game => game.slug));

function familyOf(game: SlotGame): TallerFamily {
  if (jokersSlugs.has(game.slug) || /joker/i.test(game.name)) return "jokers";
  return themeSlugs.has(game.themeSlug ?? game.slug) ? "themes" : "special";
}

/** One row per theme: a theme's three editions share a row; every other slot has its own. */
export const tallerRows: readonly TallerRow[] = (() => {
  const rows = new Map<string, TallerRow>();
  for (const game of slotDemoGames) {
    const family = familyOf(game);
    const key = family === "themes" ? game.themeSlug ?? game.slug : game.slug;
    const base = family === "themes" ? slotGames.find(item => item.slug === key) ?? game : game;
    const row = rows.get(key) ?? {
      key, name: base.name, family, cover: base.cover, accent: base.accent, editions: [],
      detail: family === "themes" ? `Temáticas · lote ${base.batch}` : familyLabels[family],
    };
    if (!row.editions.some(edition => edition.slug === game.slug)) row.editions.push({ slug: game.slug, label: editionLabel(game) });
    rows.set(key, row);
  }
  for (const row of rows.values()) row.editions.sort((left, right) => left.label.localeCompare(right.label));
  return [...rows.values()];
})();

export function tallerGame(slug: string) {
  return slotDemoGames.find(game => game.slug === slug);
}
export const tallerEditionLabel = editionLabel;
export const tallerFamilyOf = familyOf;
