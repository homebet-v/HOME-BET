import * as classic from "@homebet/proveedores/engine";
import * as editionII from "@homebet/proveedores/engine-5x3";
import * as editionIII from "@homebet/proveedores/engine-5x5";
import { secureRandomInt as wideRandomInt } from "@homebet/proveedores/engine-five-reels";
import { jokersCashJackpotSlugs, type SlotGame } from "@homebet/proveedores/catalog";
import type { SlotOddsPlan } from "@homebet/proveedores/odds";

type Plan = SlotOddsPlan | undefined;
const classicOdds = classic.classicOddsTable();
const centerOdds = classic.classicOddsTable("center");

const classicProfile = {
  bets: classic.BETS,
  id: "3x3", edition: "I", columns: 3, rows: 3, paylines: classic.PAYLINES,
  paytable: classic.MULTIPLIERS.map(multiplier => [multiplier]), counts: [3],
  initialGrid: [0,1,2,3,4,5,2,1,0], odds: classicOdds,
  spin: (session: classic.SlotSession, bet: number, rtp: number, plan?: Plan) =>
    classic.spin(session, bet, rtp, classic.secureRandomInt, undefined, 0, classic.BETS, plan),
  rules: "Tres símbolos iguales en una línea pagan. Hay cinco líneas: tres filas y dos diagonales. El multiplicador se aplica a tu apuesta total.",
};
const editionIIProfile = {
  bets: classic.BETS,
  id: "5x3", edition: "II", columns: 5, rows: 3, paylines: editionII.PAYLINES,
  paytable: editionII.PAYTABLE, counts: [3,4,5],
  initialGrid: [0,1,2,3,4,1,2,3,4,5,2,3,4,5,0], odds: editionII.ODDS,
  spin: (session: classic.SlotSession, bet: number, rtp: number, plan?: Plan) =>
    editionII.spin(session, bet, rtp, wideRandomInt, classic.BETS, plan),
  rules: "25 líneas fijas, siempre activas. Pagan 3, 4 o 5 símbolos consecutivos desde el primer rodillo, de izquierda a derecha. La línea solo avanza a la misma fila o a una vecina. Cada línea paga la mejor combinación una sola vez; los premios de distintas líneas se suman. Los multiplicadores se aplican a la apuesta total, sin dividirla entre 25.",
};
const jokersBets = [500, 1_000, 2_000, 5_000, 10_000, 20_000, 50_000, 75_000, 100_000].map(chips => chips * 100);
const festProfile = {
  ...classicProfile,
  bets: jokersBets,
  spin: (session: classic.SlotSession, bet: number, rtp: number, plan?: Plan) =>
    classic.spin(session, bet, rtp, classic.secureRandomInt, undefined, 0, jokersBets, plan),
};
const buffaloProfile = {
  ...editionIIProfile,
  bets: jokersBets,
  spin: (session: classic.SlotSession, bet: number, rtp: number, plan?: Plan) =>
    editionII.spin(session, bet, rtp, wideRandomInt, jokersBets, plan),
};
const jokersProfile = {
  ...editionIIProfile,
  bets: jokersBets,
  paylines: editionII.jokersEngine.PAYLINES,
  paytable: editionII.jokersEngine.PAYTABLE, counts: [2, 3, 4, 5],
  initialGrid: [0, 1, 2, 3, 4, 5, 6, 0, 7, 2, 3, 4, 5, 1, 0], odds: editionII.jokersEngine.ODDS,
  spin: (session: classic.SlotSession, bet: number, rtp: number, plan?: Plan) =>
    editionII.jokersEngine.spin(session, bet, rtp, wideRandomInt, jokersBets, plan),
  rules: "Cinco líneas fijas: la del medio, la de arriba, la de abajo, la V y la V invertida. Pagan 3, 4 o 5 símbolos consecutivos desde el primer rodillo, de izquierda a derecha. La tabla indica qué símbolo también paga con 2. Se paga la mejor combinación de cada línea y se suman las líneas ganadoras.",
};
const jokersCashProfile = {
  ...jokersProfile, odds: editionII.jokersCashEngine.ODDS,
  spin: (session: classic.SlotSession, bet: number, rtp: number, plan?: Plan) =>
    editionII.jokersCashEngine.spin(session, bet, rtp, wideRandomInt, jokersBets, plan),
};
const olympusBets = [500, 1000, 5000, 10_000, 25_000, 50_000, 100_000].map(chips => chips * 100);
const olympusProfile = {
  ...editionIIProfile,
  bets: olympusBets,
  spin: (session: classic.SlotSession, bet: number, rtp: number, plan?: Plan) =>
    editionII.spin(session, bet, rtp, classic.secureRandomInt, olympusBets, plan),
};

const editionIIIProfile = {
  bets: classic.BETS,
  id: "5x5", edition: "III", columns: 5, rows: 5, paylines: editionIII.PAYLINES,
  paytable: editionIII.PAYTABLE, counts: [3,4,5],
  initialGrid: Array.from({ length: 25 }, (_, cell) => (Math.floor(cell / 5) + cell % 5) % 6), odds: editionIII.ODDS,
  spin: (session: classic.SlotSession, bet: number, rtp: number, plan?: Plan) =>
    editionIII.spin(session, bet, rtp, wideRandomInt, classic.BETS, plan),
  rules: "50 líneas fijas, siempre activas. Pagan 3, 4 o 5 símbolos consecutivos desde el primer rodillo, de izquierda a derecha. La línea solo pasa a la misma fila o a una vecina. Se suman los premios de distintas líneas sobre la apuesta total.",
};
export const pilotMechanics = {
  "taller-de-cometas": { kind: "forge", rules: "La estrella central alimenta cuatro ejes. Dos símbolos normales iguales en extremos opuestos se fusionan a través del núcleo y pagan según la tabla." },
  "golden-sevens": { kind: "center", rules: "Solo paga la fila central. Tres iguales cierran el giro." },
  "bosque-micelio": { kind: "cluster", rules: "Tres o más símbolos iguales unidos por sus lados forman un grupo. Cada grupo paga una vez." },
  "jardin-relojes": { kind: "gear", rules: "Cuando se activa el engranaje, las cuatro casillas superiores izquierdas rotan un cuarto de vuelta antes de evaluar las líneas." },
  "aurora-glacial": { kind: "ice", rules: "En cada giro gratis elegí un rodillo de hielo. Sus tres símbolos quedan fijos mientras giran los otros dos." },
} as const;
export function slotEngineProfile(game: Pick<SlotGame, "engine" | "slug" | "themeSlug">, iceChoice = 0, olympusPreview = false) {
  if (game.slug === "clover-fest") return festProfile;
  if (game.slug === "buffalo-thunder-ii") return buffaloProfile;
  if (game.engine === "5x5") return editionIIIProfile;
  if (game.engine === "5x3") {
    if ((game.themeSlug ?? game.slug) === "bufon-de-onix") return jokersCashJackpotSlugs.has(game.slug) ? jokersCashProfile : jokersProfile;
    if (game.slug !== "olympus-gold-ii") return editionIIProfile;
    return olympusPreview ? {
      ...olympusProfile,
      // The Olympus preview adds its wheel and cascade on top of the base table.
      spin: (session: classic.SlotSession, bet: number, rtp: number) => editionII.spinOlympus(session, bet, rtp, olympusBets),
    } : olympusProfile;
  }
  const pilot = Object.hasOwn(pilotMechanics, game.slug) ? pilotMechanics[game.slug as keyof typeof pilotMechanics] : undefined;
  if (!pilot) return classicProfile;
  return { ...classicProfile, paylines: pilot.kind === "forge" ? classic.FORGE_AXES : classic.PAYLINES, initialGrid: pilot.kind === "forge" ? [0,1,2,3,6,4,5,2,1] : classicProfile.initialGrid, rules: pilot.rules,
    odds: pilot.kind === "center" ? centerOdds : classicOdds,
    spin: (session: classic.SlotSession, bet: number, rtp: number, plan?: Plan) =>
      classic.spin(session, bet, rtp, classic.secureRandomInt, pilot.kind, iceChoice, classic.BETS, plan) };
}
