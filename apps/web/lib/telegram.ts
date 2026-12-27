import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * TELEGRAM_SECRET (32+ characters) protects the bots: it encrypts their tokens
 * at rest and signs the calls the database makes to the dispatch route.
 * Changing it means connecting the bots again.
 */
function rootSecret(): string | null {
  const value = process.env.TELEGRAM_SECRET?.trim();
  return value && value.length >= 32 ? value : null;
}

export function telegramConfigured(): boolean {
  return rootSecret() !== null;
}

function derive(purpose: string): Buffer {
  const secret = rootSecret();
  if (!secret) throw new Error("Falta configurar TELEGRAM_SECRET.");
  return Buffer.from(hkdfSync("sha256", secret, "homebet-telegram", purpose, 32));
}

export function encryptBotToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", derive("bot-token"), iv);
  const data = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function decryptBotToken(value: string): string {
  const [version, iv, tag, data] = value.split(".");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Token cifrado inválido.");
  const decipher = createDecipheriv("aes-256-gcm", derive("bot-token"), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

export function dispatchSecret(): string {
  return derive("dispatch").toString("hex");
}

export function isDispatchRequest(authorization: string | null): boolean {
  if (!telegramConfigured() || !authorization?.startsWith("Bearer ")) return false;
  const given = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(dispatchSecret());
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export type TelegramReply<T> = {
  ok: boolean; result?: T; error_code?: number; description?: string;
  parameters?: { retry_after?: number; migrate_to_chat_id?: number };
};

export async function telegramApi<T>(token: string, method: string, body: object = {}): Promise<TelegramReply<T>> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      cache: "no-store", signal: AbortSignal.timeout(10000),
    });
    const reply = await response.json().catch(() => null) as TelegramReply<T> | null;
    return reply ?? { ok: false, error_code: response.status, description: `HTTP ${response.status}` };
  } catch (error) {
    return { ok: false, error_code: 0, description: error instanceof Error ? error.message : "Sin conexión" };
  }
}

/** Sends a file in the request itself, so Telegram does not have to download it. */
export async function telegramUpload<T>(
  token: string, method: string, fields: Record<string, string>, field: string, file: Blob, filename: string,
): Promise<TelegramReply<T>> {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  form.set(field, file, filename);
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST", body: form, cache: "no-store", signal: AbortSignal.timeout(30000),
    });
    const reply = await response.json().catch(() => null) as TelegramReply<T> | null;
    return reply ?? { ok: false, error_code: response.status, description: `HTTP ${response.status}` };
  } catch (error) {
    return { ok: false, error_code: 0, description: error instanceof Error ? error.message : "Sin conexión" };
  }
}

/** How a failed send should be handled. */
export function classifyTelegramError(reply: TelegramReply<unknown>): "retry" | "fatal" | "drop" {
  const code = reply.error_code ?? 0;
  const description = (reply.description ?? "").toLowerCase();
  if (code === 0 || code === 429 || code >= 500) return "retry";
  if (code === 401 || code === 403 || description.includes("chat not found") || description.includes("bot was kicked")
    || description.includes("not enough rights") || description.includes("have no rights")) return "fatal";
  return "drop";
}
