import { isDispatchRequest } from "@/lib/telegram";
import { dispatchTelegramNotices } from "@/lib/telegram-dispatch";

// Called by the database (pg_net) right after an event, and every minute by pg_cron.
export const maxDuration = 60;

export async function POST(request: Request) {
  if (!isDispatchRequest(request.headers.get("authorization"))) return new Response(null, { status: 401 });
  const sent = await dispatchTelegramNotices(45000);
  return Response.json({ sent }, { headers: { "Cache-Control": "no-store" } });
}
