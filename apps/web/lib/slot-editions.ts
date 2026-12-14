import { slotDemoOnlyGames, slotPlayableGames } from "@homebet/proveedores/catalog";

export { slotEditionIIGames, slotEditionIIIGames } from "@homebet/proveedores/catalog";
export const slotDemoGames = [...slotDemoOnlyGames, ...slotPlayableGames];
