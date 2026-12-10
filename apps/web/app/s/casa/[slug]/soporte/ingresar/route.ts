import { NextResponse } from "next/server";
import { hashSupportToken, newSupportToken } from "@/lib/player-support";
import { supabaseRequest } from "@/lib/supabase";
import { supportCookie, supportIdPattern, supportMinutes, supportPath, supportTokenPattern } from "@/lib/support-path";
import { surfaceOrigin } from "@/lib/tenant";

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ticket = String((await request.formData()).get("ticket") ?? "");
  if (!supportTokenPattern.test(ticket)) return new Response("El acceso de soporte no es válido.", { status: 403 });
  const credential = newSupportToken();
  const id = await supabaseRequest<string | null>("/rest/v1/rpc/redeem_player_support", "service", {
    target_slug: slug, ticket: hashSupportToken(ticket), credential: hashSupportToken(credential),
  });
  if (!id || !supportIdPattern.test(id)) return new Response("El acceso de soporte venció. Abrilo de nuevo desde el panel.", { status: 403 });
  const origin = new URL(surfaceOrigin("casa", slug, process.env.NEXT_PUBLIC_ROOT_DOMAIN));
  const base = supportPath(id);
  const response = NextResponse.redirect(new URL(`${base}/cuenta`, origin), 303);
  response.cookies.set(supportCookie, credential, {
    path: base, httpOnly: true, sameSite: "lax", secure: origin.protocol === "https:", maxAge: supportMinutes * 60,
  });
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
