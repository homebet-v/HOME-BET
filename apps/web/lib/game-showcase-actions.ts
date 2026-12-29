"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { homeSession } from "./platform";
import { supabaseRequest } from "./supabase";
import { tallerGame } from "./taller-library";

/** Puts a game in "Juegos nuevos" or "Próximamente" on the houses' home page, or takes it out. */
export async function setGameShowcase(slug: string, kind: "new" | "soon" | null) {
  const request = await headers();
  const session = await homeSession();
  if (request.get("x-homebet-surface") !== "home" || !session) return { ok: false, message: "Acceso denegado." };
  const game = typeof slug === "string" ? tallerGame(slug) : undefined;
  if (!game || (kind !== null && kind !== "new" && kind !== "soon")) return { ok: false, message: "Juego no encontrado." };
  try {
    if (kind) await supabaseRequest("/rest/v1/game_showcase?on_conflict=slug", session.auth,
      { slug: game.slug, kind, created_at: new Date().toISOString() }, "POST", { Prefer: "resolution=merge-duplicates,return=minimal" });
    else await supabaseRequest(`/rest/v1/game_showcase?slug=eq.${game.slug}`, session.auth, undefined, "DELETE");
  } catch {
    return { ok: false, message: "No se pudo guardar. Revisá que la migración 0098 esté aplicada." };
  }
  revalidatePath(`/s/home/juegos/slot/${game.slug}`);
  return { ok: true, message: kind === "new" ? "Se muestra en Juegos nuevos." : kind === "soon" ? "Se muestra en Próximamente." : "Ya no se muestra en el inicio." };
}
