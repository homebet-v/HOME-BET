import { operationsSession } from "@/lib/platform";
import { hashSupportToken, newSupportToken, postedFromHost } from "@/lib/player-support";
import { supabaseRequest } from "@/lib/supabase";
import { supportIdPattern } from "@/lib/support-path";
import { surfaceOrigin } from "@/lib/tenant";

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (!postedFromHost(request)) return new Response("Acceso denegado.", { status: 403 });
  const { slug } = await params;
  const account = await operationsSession(slug);
  if (account?.casino.status !== "active") return new Response("Acceso denegado.", { status: 403 });
  const playerId = String((await request.formData()).get("playerId") ?? "");
  if (!supportIdPattern.test(playerId)) return new Response("Jugador no disponible.", { status: 404 });
  const [player] = await supabaseRequest<{ id: string }[]>(
    `/rest/v1/profiles?select=id&id=eq.${playerId}&casino_id=eq.${account.casino.id}&role=eq.player&limit=1`, account.session.auth,
  );
  if (!player) return new Response("Jugador no disponible.", { status: 404 });

  const ticket = newSupportToken();
  await supabaseRequest("/rest/v1/player_support_sessions", "service", {
    casino_id: account.casino.id, player_id: player.id, actor_id: account.session.profile.id, ticket_hash: hashSupportToken(ticket),
  });
  const origin = new URL(surfaceOrigin("casa", slug, process.env.NEXT_PUBLIC_ROOT_DOMAIN)).origin;
  const nonce = newSupportToken();
  return new Response(`<!doctype html><html lang="es"><meta charset="utf-8"><title>Abriendo el portal</title>
    <form id="support" method="post" action="${origin}/soporte/ingresar">
      <input type="hidden" name="ticket" value="${ticket}"><button type="submit">Abrir el portal</button>
    </form><script nonce="${nonce}">document.getElementById("support").submit()</script></html>`, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action ${origin}; script-src 'nonce-${nonce}'`,
    },
  });
}
