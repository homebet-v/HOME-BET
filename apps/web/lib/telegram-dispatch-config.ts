import "server-only";
import { headers } from "next/headers";
import { supabaseRequest } from "./supabase";
import { dispatchSecret, telegramConfigured } from "./telegram";

/**
 * Tells the database where to call the sender: this same host, which is public.
 * Only the production deployment does it; local development shares the
 * database and cannot be reached from it.
 */
export async function configureTelegramDispatch() {
  if (process.env.VERCEL_ENV !== "production" || !telegramConfigured()) return;
  const request = await headers();
  const host = (request.get("x-forwarded-host") ?? request.get("host") ?? "").split(",")[0].trim().toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return;
  await supabaseRequest("/rest/v1/rpc/configure_telegram_dispatch", "service", {
    target_url: `https://${host}/telegram/dispatch`, target_secret: dispatchSecret(),
  });
}
