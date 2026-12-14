import "server-only";

import { slotDemoGames } from "./slot-editions";
import {
  emptyGameSounds,
  gameSoundPath,
  gameSoundPublicUrl,
  isSoundKind,
  sniffSound,
  soundMime,
  type GameSoundSet,
  type SoundKind,
} from "./game-sound-files";
import { supabaseConfigured, supabaseRequest } from "./supabase";

type SoundRow = {
  slug: string;
  music_path: string | null;
  reels_path: string | null;
  win_path: string | null;
  updated_at: string;
};

const column: Record<SoundKind, "music_path" | "reels_path" | "win_path"> = {
  music: "music_path",
  reels: "reels_path",
  win: "win_path",
};

function projectUrl() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error("Supabase no está configurado.");
  return url;
}

function toSet(row: SoundRow): GameSoundSet {
  const url = projectUrl();
  return {
    music: row.music_path ? gameSoundPublicUrl(url, row.music_path, row.updated_at) : null,
    reels: row.reels_path ? gameSoundPublicUrl(url, row.reels_path, row.updated_at) : null,
    win: row.win_path ? gameSoundPublicUrl(url, row.win_path, row.updated_at) : null,
  };
}

function knownSlot(slug: string) {
  return slotDemoGames.some((game) => game.slug === slug);
}

export async function listGameSounds() {
  if (!supabaseConfigured()) return {} as Record<string, GameSoundSet>;
  try {
    const rows = await supabaseRequest<SoundRow[]>(
      "/rest/v1/game_sounds?select=slug,music_path,reels_path,win_path,updated_at&limit=1000",
      "service",
    );
    return Object.fromEntries((rows ?? []).filter((row) => knownSlot(row.slug)).map((row) => [row.slug, toSet(row)]));
  } catch {
    return {} as Record<string, GameSoundSet>;
  }
}

export async function readGameSound(slug: string) {
  if (!knownSlot(slug) || !supabaseConfigured()) return emptyGameSounds;
  try {
    const rows = await supabaseRequest<SoundRow[]>(
      `/rest/v1/game_sounds?select=slug,music_path,reels_path,win_path,updated_at&slug=eq.${slug}&limit=1`,
      "service",
    );
    return rows?.[0] ? toSet(rows[0]) : emptyGameSounds;
  } catch {
    return emptyGameSounds;
  }
}

async function removeObject(path: string | null) {
  if (!path) return;
  try {
    await supabaseRequest(`/storage/v1/object/game-sounds/${path.split("/").map(encodeURIComponent).join("/")}`, "service", undefined, "DELETE");
  } catch { /* Replacing a missing file still updates the row. */ }
}

async function writeRow(slug: string, kind: SoundKind, path: string | null) {
  const patch = { [column[kind]]: path, updated_at: new Date().toISOString() };
  const updated = await supabaseRequest<SoundRow[]>(
    `/rest/v1/game_sounds?slug=eq.${slug}&select=slug,music_path,reels_path,win_path,updated_at`,
    "service",
    patch,
    "PATCH",
    { Prefer: "return=representation" },
  );
  if (updated?.length) return updated[0];
  const inserted = await supabaseRequest<SoundRow[]>(
    "/rest/v1/game_sounds?select=slug,music_path,reels_path,win_path,updated_at",
    "service",
    { slug, music_path: null, reels_path: null, win_path: null, ...patch },
    "POST",
    { Prefer: "return=representation" },
  );
  if (!inserted?.[0]) throw new Error("No se pudo guardar el sonido.");
  return inserted[0];
}

export async function storeGameSound(slug: string, kind: string, file: File) {
  if (!knownSlot(slug) || !isSoundKind(kind)) return { ok: false as const, message: "Ese juego no admite sonidos." };
  if (!supabaseConfigured()) return { ok: false as const, message: "Supabase no está configurado." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniffSound(bytes, file.size);
  if ("error" in sniffed) return { ok: false as const, message: sniffed.error };
  const path = gameSoundPath(slug, kind, sniffed.extension);
  const body = new Blob([bytes], { type: soundMime(sniffed.extension) });
  try {
    const current = await supabaseRequest<SoundRow[]>(
      `/rest/v1/game_sounds?select=slug,music_path,reels_path,win_path,updated_at&slug=eq.${slug}&limit=1`,
      "service",
    );
    const previous = current?.[0]?.[column[kind]] ?? null;
    await supabaseRequest(`/storage/v1/object/game-sounds/${path.split("/").map(encodeURIComponent).join("/")}`, "service", body, "POST", { "x-upsert": "true" });
    const row = await writeRow(slug, kind, path);
    if (previous && previous !== path) await removeObject(previous);
    return { ok: true as const, message: "Sonido guardado.", sounds: toSet(row) };
  } catch (error) {
    const missing = error instanceof Error && error.message.includes("404");
    return { ok: false as const, message: missing ? "Falta aplicar la migración de sonidos." : "No se pudo guardar el sonido." };
  }
}

export async function removeGameSound(slug: string, kind: string) {
  if (!knownSlot(slug) || !isSoundKind(kind)) return { ok: false as const, message: "Ese juego no admite sonidos." };
  if (!supabaseConfigured()) return { ok: false as const, message: "Supabase no está configurado." };
  try {
    const current = await supabaseRequest<SoundRow[]>(
      `/rest/v1/game_sounds?select=slug,music_path,reels_path,win_path,updated_at&slug=eq.${slug}&limit=1`,
      "service",
    );
    const row = current?.[0];
    if (!row?.[column[kind]]) return { ok: true as const, message: "Ese sonido ya estaba vacío.", sounds: row ? toSet(row) : emptyGameSounds };
    await removeObject(row[column[kind]]);
    const next = await writeRow(slug, kind, null);
    if (!next.music_path && !next.reels_path && !next.win_path) {
      await supabaseRequest(`/rest/v1/game_sounds?slug=eq.${slug}`, "service", undefined, "DELETE");
    }
    return { ok: true as const, message: "Sonido quitado.", sounds: toSet(next) };
  } catch (error) {
    const missing = error instanceof Error && error.message.includes("404");
    return { ok: false as const, message: missing ? "Falta aplicar la migración de sonidos." : "No se pudo quitar el sonido." };
  }
}
