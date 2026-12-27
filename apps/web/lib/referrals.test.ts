import assert from "node:assert/strict";
import test from "node:test";
import { describeReward, isReferralCode, maskPlayerName, normalizeReferralCode, parseReward } from "./referrals.ts";

test("referral codes ignore case, spaces and dashes", () => {
  assert.equal(normalizeReferralCode(" 7f3-k9q "), "7F3K9Q");
  assert.equal(isReferralCode("7f3 k9q"), true);
  assert.equal(isReferralCode("7F3K9"), false);
  assert.equal(isReferralCode("OI0123"), false);
});

test("names are masked for other players", () => {
  assert.equal(maskPlayerName("Mariano López"), "Ma***o");
  assert.equal(maskPlayerName("  Ñandutí "), "Ña***í");
  assert.equal(maskPlayerName("Al"), "Jugador");
  assert.equal(maskPlayerName(null), "Jugador");
});

test("rewards are fixed chips or a capped percentage", () => {
  assert.deepEqual(parseReward("fixed", "10000", ""), { mode: "fixed", value: 1000000, capCents: null });
  assert.deepEqual(parseReward("fixed", "0", ""), { mode: "fixed", value: 0, capCents: null });
  assert.deepEqual(parseReward("percentage", "12,5", "20000"), { mode: "percentage", value: 1250, capCents: 2000000 });
  assert.throws(() => parseReward("percentage", "0", "100"));
  assert.throws(() => parseReward("percentage", "101", "100"));
  assert.throws(() => parseReward("percentage", "20", ""));
  assert.throws(() => parseReward("bonus", "20", "100"));
});

test("rewards are described for players", () => {
  assert.equal(describeReward({ mode: "fixed", value: 1000000, capCents: null }), "10.000 fichas");
  assert.equal(describeReward({ mode: "fixed", value: 0, capCents: null }), null);
  assert.equal(describeReward({ mode: "percentage", value: 1250, capCents: 2000000 }), "12,5% de la primera carga (hasta 20.000 fichas)");
});
