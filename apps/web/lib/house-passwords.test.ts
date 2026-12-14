import assert from "node:assert/strict";
import { test } from "node:test";
import {
  housePasswordUserPath,
  housePasswordUsersPath,
  passwordAccountDetail,
  passwordAccountName,
  passwordChangeError,
  passwordSearchTerm,
} from "./house-passwords.ts";

const casinoId = "11111111-1111-4111-8111-111111111111";

test("la búsqueda no conserva comodines ni corta el filtro", () => {
  assert.equal(passwordSearchTerm("  ana%*(),.  "), "ana");
  assert.equal(passwordSearchTerm("123.456.789"), "123456789");
  assert.equal(passwordSearchTerm("a".repeat(80)).length, 40);
  assert.equal(passwordSearchTerm("   "), "");
});

test("la consulta queda en la casa y en jugadores o administradores", () => {
  const path = housePasswordUsersPath(casinoId, "Ana López");
  assert.equal(path, `/rest/v1/profiles?select=id,display_name,identity_number,role&casino_id=eq.${casinoId}&role=in.(player,casino_admin)&order=display_name.asc&limit=50&or=(display_name.ilike.*Ana%20L%C3%B3pez*,identity_number.ilike.*Ana%20L%C3%B3pez*)`);
  const injected = housePasswordUsersPath(casinoId, "a&role=eq.superadmin%,()*");
  assert.equal(injected?.includes("a%26role%3Deqsuperadmin"), true);
  assert.equal(injected?.includes("superadmin%"), false);
  assert.equal(housePasswordUsersPath("kairobet", "Ana"), null);
  assert.equal(housePasswordUsersPath(casinoId, ""), `/rest/v1/profiles?select=id,display_name,identity_number,role&casino_id=eq.${casinoId}&role=in.(player,casino_admin)&order=display_name.asc&limit=50`);
  assert.equal(housePasswordUserPath(casinoId, "22222222-2222-4222-8222-222222222222")?.includes("role=in.(player,casino_admin)"), true);
  assert.equal(housePasswordUserPath(casinoId, "no-es-uuid"), null);
});

test("la contraseña pide longitud y la misma confirmación", () => {
  assert.match(passwordChangeError("corta", "corta") ?? "", /8 y 72/);
  assert.match(passwordChangeError("x".repeat(73), "x".repeat(73)) ?? "", /8 y 72/);
  assert.match(passwordChangeError("correcta1", "otra-clave") ?? "", /no coinciden/);
  assert.equal(passwordChangeError("correcta1", "correcta1"), null);
});

test("el cajero solo puede buscar el jugador indicado en su casa", () => {
  const playerId = "22222222-2222-4222-8222-222222222222";
  assert.equal(housePasswordUserPath(casinoId, playerId, true),
    `/rest/v1/profiles?select=id,role,display_name&id=eq.${playerId}&casino_id=eq.${casinoId}&role=eq.player&limit=1`);
  assert.equal(housePasswordUserPath(casinoId, "no-es-uuid", true), null);
});

test("el listado muestra el CI del jugador y oculta el correo interno", () => {
  assert.equal(passwordAccountName({ role: "player", display_name: "  Ana  " }), "Ana");
  assert.equal(passwordAccountName({ role: "casino_admin", display_name: null }), "Administrador");
  assert.equal(passwordAccountDetail({ role: "player", identity_number: "4512345", email: "oculto@players.homebet.example" }), "CI 4512345");
  assert.equal(passwordAccountDetail({ role: "casino_admin", identity_number: null, email: "oculto@players.homebet.example" }), "");
  assert.equal(passwordAccountDetail({ role: "casino_admin", identity_number: null, email: "admin@casa.test" }), "admin@casa.test");
});
