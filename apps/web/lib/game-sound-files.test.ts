import assert from "node:assert/strict";
import { test } from "node:test";
import { gameSoundPath, gameSoundPublicUrl, sniffSound } from "./game-sound-files.ts";

test("el audio se reconoce por los bytes, no por el nombre", () => {
  assert.deepEqual(sniffSound(Uint8Array.from([0x49, 0x44, 0x33, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 32), { extension: "mp3" });
  assert.deepEqual(sniffSound(Uint8Array.from([0xff, 0xfb, 0x90, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 32), { extension: "mp3" });
  assert.deepEqual(sniffSound(Uint8Array.from(new TextEncoder().encode("OggSoggfile!")), 32), { extension: "ogg" });
  assert.deepEqual(sniffSound(Uint8Array.from(new TextEncoder().encode("RIFF0000WAVE")), 32), { extension: "wav" });
  assert.deepEqual(sniffSound(Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]), 32), { extension: "webm" });
  const m4a = new Uint8Array(12);
  m4a.set(new TextEncoder().encode("ftyp"), 4);
  assert.deepEqual(sniffSound(m4a, 32), { extension: "m4a" });
  assert.equal("error" in sniffSound(Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]), 32), true);
  assert.equal("error" in sniffSound(Uint8Array.from([0x49, 0x44, 0x33]), 0), true);
  assert.equal("error" in sniffSound(Uint8Array.from([0x49, 0x44, 0x33]), 4_000_001), true);
});

test("la ruta pública queda dentro del bucket y cambia con la versión", () => {
  assert.equal(gameSoundPath("olympus-gold-ii", "reels", "ogg"), "olympus-gold-ii/reels.ogg");
  assert.equal(
    gameSoundPublicUrl("https://example.supabase.co/", "jardin-de-luces/music.mp3", "2026-12-13T00:00:00.000Z"),
    "https://example.supabase.co/storage/v1/object/public/game-sounds/jardin-de-luces/music.mp3?v=2026-12-13T00%3A00%3A00.000Z",
  );
});
