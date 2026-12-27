import "server-only";
import { after } from "next/server";
import { telegramConfigured } from "./telegram";
import { dispatchTelegramNotices } from "./telegram-dispatch";

/**
 * Sends waiting Telegram notices right after this response. The action that
 * queued them has committed by then, so the notice arrives at once without
 * waiting for the database to call the app (pg_net, which also retries every minute).
 */
export function flushTelegramSoon() {
  if (!telegramConfigured()) return;
  after(async () => {
    await dispatchTelegramNotices(15000).catch(() => undefined);
  });
}
