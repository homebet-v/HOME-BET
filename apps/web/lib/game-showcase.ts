import "server-only";

import type { CatalogGame } from "./game-library";
import { supabaseRequest } from "./supabase";
import { tallerGame } from "./taller-library";

export type ShowcaseKind = "new" | "soon";
export type ShowcaseRow = { slug: string; kind: ShowcaseKind; created_at: string };
/** A coming game travels to the browser as its cover only: no name, no slug. */
export type SoonPoster = { key: string; cover: string; pixel: boolean };

export function showcaseRows(access: "service" | { token: string }) {
  return supabaseRequest<ShowcaseRow[]>("/rest/v1/game_showcase?select=slug,kind,created_at&order=created_at.desc&limit=200", access);
}

/** Whether the house shows the timer bar under "Juegos nuevos". Off unless the house turns it on. */
export async function houseShowcaseTimer(casinoId: string, access: "service" | { token: string }) {
  const rows = await supabaseRequest<{ show_timer: boolean }[]>(
    `/rest/v1/house_showcase_settings?select=show_timer&casino_id=eq.${casinoId}&limit=1`, access,
  );
  return rows[0]?.show_timer ?? false;
}

/** What one house shows: new games it has active, and coming games it does not have yet. */
export async function houseShowcase(casinoId: string, houseGames: readonly CatalogGame[]) {
  // Before 0098 is applied there are no tables: the rows simply stay hidden.
  const [rows, showTimer] = await Promise.all([
    showcaseRows("service").catch(() => [] as ShowcaseRow[]),
    houseShowcaseTimer(casinoId, "service").catch(() => false),
  ]);
  const active = new Map(houseGames.map(game => [game.slug, game]));
  const fresh = rows.flatMap(row => row.kind === "new" && active.has(row.slug) ? [active.get(row.slug)!] : []);
  const soon = rows.flatMap((row, index): SoonPoster[] => {
    if (row.kind !== "soon" || active.has(row.slug)) return [];
    const game = tallerGame(row.slug);
    return game ? [{ key: `p${index}`, cover: game.cover, pixel: game.artStyle === "pixel" }] : [];
  });
  return { fresh, soon, showTimer };
}
