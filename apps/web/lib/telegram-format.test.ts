import assert from "node:assert/strict";
import test from "node:test";
import { escapeTelegram, formatNotice, isBotToken, readLinkCode } from "./telegram-format.ts";

test("deposit notice: time, name, id below, amount and bonus on their own lines", () => {
  const notice = formatNotice("deposit_created", {
    house: "Khairobet", number: 1234, player: "Ana <b>", player_number: 20045, amount_cents: 5000000,
    bonus: "Bono 20%", bonus_cents: 1000000, receipt_path: "casa/jugador/deposits/x.png", created_at: "2026-12-27T20:04:00Z",
    account: { bankName: "Ueno", alias: "0981", holderName: "Casa" },
  });
  assert.equal(notice.receiptPath, "casa/jugador/deposits/x.png");
  assert.deepEqual(notice.text.split("\n"), [
    "🟡 <b>Carga nueva #1234</b>",
    "🕒 27/12 · 17:04",
    "👤 Ana &lt;b&gt;",
    "🆔 ID <code>20045</code>",
    "💰 Monto: <b>50.000 fichas</b>",
    "🎁 Bono 20%: +10.000 fichas",
    "━━━━━━━━━━━━━━",
    "Total a acreditar: <b>60.000 fichas</b>",
    "<i>Khairobet</i>",
  ]);
});

test("deposit without bonus has no total", () => {
  const notice = formatNotice("deposit_created", { number: 5, player: "Luis", player_number: 20001, amount_cents: 3000000, receipt_path: "x", created_at: "2026-12-27T20:10:00Z" });
  assert.doesNotMatch(notice.text, /Bono|Total/);
  assert.match(notice.text, /💰 Monto: <b>30\.000 fichas<\/b>/);
});

test("only new deposits attach the receipt", () => {
  assert.equal(formatNotice("deposit_accepted", { receipt_path: "x" }).receiptPath, null);
});

test("withdrawal notice shows bank data", () => {
  const notice = formatNotice("withdrawal_created", {
    number: 7, player: "Luis", player_number: 20001, amount_cents: 100000, method: "bank",
    bank: "Itaú", holder: "Luis P", account: "123-4", identity: "4567890",
  });
  assert.match(notice.text, /Retiro nuevo #7/);
  assert.match(notice.text, /Cuenta: <code>123-4<\/code>/);
});

test("alerts read well", () => {
  assert.match(formatNotice("treasury_low", { available_cents: 100000, threshold_cents: 500000 }).text, /Quedan <b>1\.000 fichas<\/b>/);
  assert.match(formatNotice("player_blocked", { player: "Ana", blocked: ["cargas", "retiros"] }).text, /Se bloquearon las cargas, los retiros\./);
  assert.match(formatNotice("player_disabled", { player: "Ana", player_number: 20001, reason: "Multicuenta", actor_name: "Admin" }).text, /Cuenta deshabilitada[\s\S]*Motivo: Multicuenta[\s\S]*Por: Admin/);
  assert.match(formatNotice("channel_failing", { channel: "deposits", error: "Forbidden" }).text, /canal de Cargas/);
});

test("link codes and tokens", () => {
  assert.equal(readLinkCode("/conectar 4f7k2q"), "4F7K2Q");
  assert.equal(readLinkCode("/conectar@HomebetBot 4F7K2Q "), "4F7K2Q");
  assert.equal(readLinkCode("hola /conectar 4F7K2Q"), null);
  assert.equal(isBotToken("123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw"), true);
  assert.equal(isBotToken("123:abc"), false);
  assert.equal(escapeTelegram("a & <b>"), "a &amp; &lt;b&gt;");
});
