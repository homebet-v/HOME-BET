import { jokersGames, slotPlayableGames, type SlotGame } from "@homebet/proveedores/catalog";

/** Every slot the workshop can set odds for, once each. */
export const oddsGames: readonly SlotGame[] = [...new Map([...slotPlayableGames, ...jokersGames].map(game => [game.slug, game])).values()];

export function oddsGameBySlug(slug: string) {
  return oddsGames.find(game => game.slug === slug);
}
