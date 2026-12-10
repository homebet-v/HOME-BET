import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { hashSupportToken, postedFromHost } from "@/lib/player-support";
import { supabaseRequest } from "@/lib/supabase";
import { supportCookie, supportHeader, supportIdPattern, supportPath, supportTokenPattern } from "@/lib/support-path";
import { surfaceOrigin } from "@/lib/tenant";

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const id = request.headers.get(supportHeader) ?? "";
  if (!postedFromHost(request) || !supportIdPattern.test(id)) return new Response("Acceso denegado.", { status: 403 });
  const token = (await cookies()).get(supportCookie)?.value ?? "";
  if (supportTokenPattern.test(token)) await supabaseRequest(
    `/rest/v1/player_support_sessions?id=eq.${id}&session_hash=eq.${hashSupportToken(token)}&ended_at=is.null`,
    "service", { ended_at: new Date().toISOString() }, "PATCH",
  );
  const { slug } = await params;
  const origin = new URL(surfaceOrigin("casa", slug, process.env.NEXT_PUBLIC_ROOT_DOMAIN));
  const response = NextResponse.redirect(new URL("/jugadores", surfaceOrigin("admin", slug, process.env.NEXT_PUBLIC_ROOT_DOMAIN)), 303);
  response.cookies.set(supportCookie, "", {
    path: supportPath(id), httpOnly: true, sameSite: "lax", secure: origin.protocol === "https:", maxAge: 0,
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
