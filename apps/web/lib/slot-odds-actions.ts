"use server";

import { revalidatePath } from "next/cache";
import { validateOdds } from "@homebet/proveedores/odds";
import { homeSession } from "./platform";
import { slotEngineProfile } from "./slot-engine-profile";
import { oddsGameBySlug } from "./slot-odds-catalog";
import { supabaseRequest } from "./supabase";

type Result = { ok: true; message: string; version: number } | { ok: false; message: string };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function publish(slug: string, odds: unknown, note: string): Promise<Result> {
  const session = await homeSession();
  if (!session) return { ok: false, message: "Solo Home puede cambiar las probabilidades." };
  const game = typeof slug === "string" ? oddsGameBySlug(slug) : undefined;
  if (!game) return { ok: false, message: "Juego no encontrado." };
  let rtpBps: number;
  try {
    rtpBps = validateOdds(slotEngineProfile(game).odds, odds).rtpBps;
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "La tabla no es válida." };
  }
  const [row] = await supabaseRequest<{ id: string }[]>(`/rest/v1/games?select=id&slug=eq.${game.slug}&limit=1`, session.auth);
  if (!row || !uuid.test(row.id)) return { ok: false, message: "El juego todavía no está en el catálogo de Home." };
  try {
    const version = await supabaseRequest<number>("/rest/v1/rpc/publish_game_odds", session.auth, {
      target_game: row.id, new_odds: odds, new_rtp: rtpBps, new_note: typeof note === "string" ? note.slice(0, 200) : "",
    });
    revalidatePath(`/s/home/juegos/slot/${game.slug}`);
    revalidatePath("/s/home/juegos");
    return { ok: true, version, message: `Versión ${version} publicada: ${game.name} paga ${(rtpBps / 100).toFixed(2).replace(".", ",")}% desde el próximo giro.` };
  } catch {
    return { ok: false, message: "No se pudo publicar la tabla." };
  }
}

export async function publishSlotOdds(slug: string, odds: Record<string, number>, note: string) {
  return publish(slug, odds, note);
}

/** Publishes an older table again as a new version, so the history stays as it was. */
export async function restoreSlotOdds(slug: string, version: number) {
  const session = await homeSession();
  const game = typeof slug === "string" ? oddsGameBySlug(slug) : undefined;
  if (!session || !game || !Number.isSafeInteger(version) || version < 1) return { ok: false as const, message: "No se pudo restaurar la versión." };
  const [row] = await supabaseRequest<{ odds: unknown }[]>(
    `/rest/v1/game_odds_versions?select=odds,games!inner(slug)&games.slug=eq.${game.slug}&version=eq.${version}&limit=1`, session.auth,
  ).catch(() => []);
  if (!row) return { ok: false as const, message: "No se encontró esa versión." };
  return publish(slug, row.odds, `Restaurada desde la versión ${version}`);
}
