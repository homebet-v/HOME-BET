"use server";

import { revalidatePath } from "next/cache";
import { homeSession } from "./platform";
import { readGameSound, removeGameSound, storeGameSound } from "./game-sound-store";
import { emptyGameSounds, type GameSoundSet } from "./game-sound-files";

function refreshSounds() {
  revalidatePath("/s/home/juegos");
  revalidatePath("/s/casa", "layout");
}

export async function readGameSounds(slug: string): Promise<GameSoundSet> {
  return readGameSound(slug);
}

export async function saveGameSound(form: FormData): Promise<{ ok: boolean; message: string; sounds?: GameSoundSet }> {
  if (!await homeSession()) return { ok: false, message: "Solo Home puede cargar sonidos." };
  const file = form.get("file");
  if (!(file instanceof File)) return { ok: false, message: "Elegí un archivo de audio." };
  const result = await storeGameSound(String(form.get("slug") ?? ""), String(form.get("kind") ?? ""), file);
  if (result.ok) refreshSounds();
  return result;
}

export async function clearGameSound(slug: string, kind: string): Promise<{ ok: boolean; message: string; sounds?: GameSoundSet }> {
  if (!await homeSession()) return { ok: false, message: "Solo Home puede quitar sonidos.", sounds: emptyGameSounds };
  const result = await removeGameSound(slug, kind);
  if (result.ok) refreshSounds();
  return result;
}
