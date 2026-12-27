import "server-only";
import { escapeTelegram, formatNotice, type NoticeData } from "./telegram-format";
import { classifyTelegramError, decryptBotToken, telegramApi, telegramUpload, type TelegramReply } from "./telegram";
import { downloadHouseDocument, supabaseRequest } from "./supabase";

function extensionOf(path: string, type: string) {
  const known: Record<string, string> = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "application/pdf": ".pdf" };
  return known[type] ?? (/\.(jpe?g|png|webp|pdf)$/i.exec(path)?.[0].toLowerCase() ?? "");
}

type Claimed = {
  id: number; kind: string; event: string; attempts: number; data: NoticeData;
  token_cipher: string | null; chat_id: string | null; channel_id: string | null;
};
type Outcome = { outcome: "sent" | "retry" | "fatal" | "drop" | "skip"; error: string; retry: number };

async function finish(id: number, result: Outcome) {
  await supabaseRequest("/rest/v1/rpc/finish_telegram_notice", "service", {
    target_id: id, outcome: result.outcome, error_text: result.error, retry_seconds: result.retry,
  });
}

function failure(reply: TelegramReply<unknown>): Outcome {
  return {
    outcome: classifyTelegramError(reply),
    error: `${reply.error_code ?? ""} ${reply.description ?? ""}`.trim().slice(0, 300),
    retry: reply.parameters?.retry_after ?? 0,
  };
}

/** Sends one notice. A deposit goes as the receipt photo with the details as caption. */
export async function sendNotice(token: string, chatId: string, event: string, data: NoticeData): Promise<TelegramReply<unknown>> {
  const notice = formatNotice(event, data);
  const message = { chat_id: chatId, parse_mode: "HTML", disable_web_page_preview: true };
  if (notice.receiptPath) {
    const receipt = await downloadHouseDocument(notice.receiptPath).catch(() => null);
    let problem = "no se encontró el archivo";
    if (receipt) {
      const filename = `comprobante${extensionOf(notice.receiptPath, receipt.type)}`;
      const fields = { chat_id: chatId, parse_mode: "HTML", caption: notice.text };
      const photo = await telegramUpload(token, "sendPhoto", fields, "photo", receipt, filename);
      if (photo.ok || classifyTelegramError(photo) !== "drop") return photo;
      // Telegram refused it as a photo (format or size): send it as a file, which keeps the original.
      const file = await telegramUpload(token, "sendDocument", fields, "document", receipt, filename);
      if (file.ok || classifyTelegramError(file) !== "drop") return file;
      problem = file.description ?? photo.description ?? "Telegram no lo aceptó";
    }
    return telegramApi(token, "sendMessage", {
      ...message, text: `${notice.text}\n\n<i>No se pudo adjuntar el comprobante (${escapeTelegram(problem)}): miralo en el panel.</i>`,
    });
  }
  return telegramApi(token, "sendMessage", { ...message, text: notice.text });
}

async function deliver(notice: Claimed): Promise<Outcome> {
  if (!notice.token_cipher || !notice.chat_id || !notice.channel_id) return { outcome: "skip", error: "Canal desconectado.", retry: 0 };
  let token: string;
  try {
    token = decryptBotToken(notice.token_cipher);
  } catch {
    // Saved with another TELEGRAM_SECRET (another environment). Leave it for one that can read it.
    return { outcome: "retry", error: "Este servidor no puede leer el token: revisá que TELEGRAM_SECRET sea el mismo en todos lados.", retry: 300 };
  }
  let reply = await sendNotice(token, notice.chat_id, notice.event, notice.data);
  const moved = reply.parameters?.migrate_to_chat_id;
  if (!reply.ok && moved) {
    // The group became a supergroup and got a new id.
    await supabaseRequest(`/rest/v1/telegram_channels?id=eq.${notice.channel_id}`, "service",
      { chat_id: String(moved), updated_at: new Date().toISOString() }, "PATCH");
    reply = await sendNotice(token, String(moved), notice.event, notice.data);
  }
  return reply.ok ? { outcome: "sent", error: "", retry: 0 } : failure(reply);
}

/** Sends what is due, for up to `budgetMs`. Returns how many notices it handled. */
export async function dispatchTelegramNotices(budgetMs: number): Promise<number> {
  const started = Date.now();
  let handled = 0;
  // Telegram allows about 20 messages a minute per group: a chat that hits the limit waits for its next turn.
  const slowed = new Set<string>();
  while (Date.now() - started < budgetMs) {
    const batch = await supabaseRequest<Claimed[]>("/rest/v1/rpc/claim_telegram_notices", "service", { batch_size: 20 });
    if (!batch.length) break;
    for (const notice of batch) {
      if (notice.chat_id && slowed.has(notice.chat_id)) {
        await finish(notice.id, { outcome: "retry", error: "Esperando el límite de Telegram.", retry: 30 });
        continue;
      }
      const result = await deliver(notice).catch((error: unknown): Outcome => ({
        outcome: "retry", error: error instanceof Error ? error.message.slice(0, 300) : "Error al enviar", retry: 0,
      }));
      if (result.outcome === "retry" && result.retry > 0 && notice.chat_id) slowed.add(notice.chat_id);
      await finish(notice.id, result);
      handled += 1;
    }
  }
  return handled;
}
