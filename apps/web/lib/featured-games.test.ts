import assert from "node:assert/strict";
import { test } from "node:test";
import { slotGameBySlug, slotDemoOnlyGames, slotPlayableGames } from "@homebet/proveedores/catalog";
import { BETS, newSession } from "@homebet/proveedores/engine";
import { HOUSE_BETS } from "@homebet/proveedores/house-bets";
import { DICE_HOUSE_BETS } from "@homebet/proveedores/dice-engine";
import { MINES_HOUSE_BETS } from "@homebet/proveedores/mines-engine";
import { ROAD_BETS } from "@homebet/proveedores/road-engine";
import { featuredSlugs } from "./featured-games.ts";
import { slotEngineProfile } from "./slot-engine-profile.ts";
import { spinCharge } from "./house-play.ts";

const expected = [500, 1000, 2000, 5000, 10000, 20000, 50000, 75000, 100000].map(value => value * 100);
const instant = new Map([
  ["cruce-dorado", ROAD_BETS], ["chicken-road-2", ROAD_BETS], ["minas", MINES_HOUSE_BETS], ["salon-esmeralda", DICE_HOUSE_BETS],
]);

test("los destacados usan las nueve fichas de Joker y los demás conservan su escala", () => {
  for (const slug of featuredSlugs) {
    const bets = instant.get(slug);
    if (bets) {
      assert.deepEqual(bets, expected, slug);
      continue;
    }
    const game = slotGameBySlug(slug) ?? slotDemoOnlyGames.find(item => item.slug === slug);
    assert.ok(game, slug);
    const engine = slotEngineProfile(game);
    assert.deepEqual(engine.bets, expected, slug);
    for (const bet of expected) {
      const before = newSession(10_000_000);
      const after = engine.spin(before, bet, 9600);
      assert.equal(after.lastRound!.betCents, bet, slug);
    }
    assert.throws(() => engine.spin(newSession(), 250_000, 9600), /Apuesta/, slug);
  }
  for (const game of slotPlayableGames) {
    if (!featuredSlugs.includes(game.slug) && !slotDemoOnlyGames.some(item => item.slug === game.slug)) {
      assert.deepEqual(slotEngineProfile(game).bets, BETS, game.slug);
    }
  }
});

test("los giros gratis anteriores mantienen la ficha original sin debitar saldo", () => {
  for (const [slug, amount] of [["rabbit-fortune", 2500], ["chilli-heat", 1000], ["olympus-gold-ii", 2_500_000]] as const) {
    const engine = slotEngineProfile(slotGameBySlug(slug)!);
    const before = { ...newSession(), freeSpins: 1, featureBetCents: amount };
    const after = engine.spin(before, HOUSE_BETS[0], 9600);
    const charge = spinCharge(before, after, engine.bets);
    assert.equal(charge.stakeCents, 0);
    assert.equal(charge.round.betCents, amount);
    assert.throws(() => engine.spin(newSession(10_000_000), amount, 9600), /Apuesta/);
  }
});
