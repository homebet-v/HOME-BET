"use server";

import { randomInt } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { parseHouseChipAssignment } from "./house-chips";
import { adminSession } from "./platform";
import { supabaseRequest } from "./supabase";
import { decryptBotToken, dispatchSecret, encryptBotToken, telegramApi, telegramConfigured } from "./telegram";
import { dispatchTelegramNotices, sendNotice } from "./telegram-dispatch";
import { escapeTelegram, isBotToken, readLinkCode, telegramKindLabels, telegramKinds, type TelegramKind } from "./telegram-format";
import { surfaceOrigin } from "./tenant";

type Result = { ok: boolean; message: string };
type ChannelRow = { id: string; kind: TelegramKind; token_cipher: string; bot_id: number; link_code: string; chat_id: string | null };

const notConfigured: Result = { ok: false, message: "Falta configurar TELEGRAM_SECRET en el servidor." };
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

async function adminAccount() {
  const request = await headers();
  const slug = request.get("x-homebet-surface") === "admin" ? request.get("x-homebet-slug") : null;
  const account = slug ? await adminSession(slug) : null;
  return account?.casino.status === "active" ? account : null;
}

function readKind(form: FormData): TelegramKind | null {
  const kind = String(form.get("kind") ?? "");
  return (telegramKinds as readonly string[]).includes(kind) ? kind as TelegramKind : null;
}

function linkCode() {
  return Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");
}

/**
 * Tells the database where to call the sender. Only the production deployment
 * does it: local development shares the database and cannot be reached from it.
 */
async function configureDispatch() {
  if (process.env.VERCEL_ENV !== "production") return;
  await supabaseRequest("/rest/v1/rpc/configure_telegram_dispatch", "service", {
    target_url: `${surfaceOrigin("home", null, process.env.NEXT_PUBLIC_ROOT_DOMAIN)}/telegram/dispatch`,
    target_secret: dispatchSecret(),
  });
}

async function channel(casinoId: string, kind: TelegramKind) {
  const [row] = await supabaseRequest<ChannelRow[]>(
    `/rest/v1/telegram_channels?select=id,kind,token_cipher,bot_id,link_code,chat_id&casino_id=eq.${casinoId}&kind=eq.${kind}`, "service",
  );
  return row ?? null;
}

function refresh(slug: string) {
  revalidatePath(`/s/admin/${slug}/telegram`);
}

export async function saveTelegramBot(form: FormData): Promise<Result> {
  const account = await adminAccount();
  const kind = readKind(form);
  if (!account || !kind) return { ok: false, message: "No autorizado." };
  if (!telegramConfigured()) return notConfigured;
  const token = String(form.get("token") ?? "").trim();
  if (!isBotToken(token)) return { ok: false, message: "Pegá el token completo que te dio @BotFather (números, dos puntos y letras)." };
  const me = await telegramApi<{ id: number; username: string }>(token, "getMe");
  if (!me.ok || !me.result) return { ok: false, message: "Telegram no reconoce ese token. Revisalo en @BotFather." };
  try {
    await supabaseRequest("/rest/v1/telegram_channels?on_conflict=casino_id,kind", "service", {
      casino_id: account.casino.id, kind, token_cipher: encryptBotToken(token), bot_id: me.result.id,
      bot_username: me.result.username, link_code: linkCode(), chat_id: null, chat_title: "", enabled: true,
      last_error: "", failed_at: null, updated_at: new Date().toISOString(),
    }, "POST", { Prefer: "resolution=merge-duplicates,return=minimal" });
    await configureDispatch();
  } catch {
    return { ok: false, message: "No se pudo guardar el bot." };
  }
  refresh(account.casino.slug);
  return { ok: true, message: `Bot @${me.result.username} guardado. Ahora conectá el chat.` };
}

type Update = { update_id: number; message?: Message; channel_post?: Message };
type Message = { text?: string; chat: { id: number; title?: string; first_name?: string; username?: string } };

export async function linkTelegramChat(form: FormData): Promise<Result> {
  const account = await adminAccount();
  const kind = readKind(form);
  if (!account || !kind) return { ok: false, message: "No autorizado." };
  if (!telegramConfigured()) return notConfigured;
  const current = await channel(account.casino.id, kind);
  if (!current) return { ok: false, message: "Primero guardá el bot." };
  if (current.chat_id) return { ok: true, message: "Este canal ya está conectado." };
  let token: string;
  try {
    token = decryptBotToken(current.token_cipher);
  } catch {
    return { ok: false, message: "No se pudo leer el token. Guardá el bot de nuevo." };
  }
  const updates = await telegramApi<Update[]>(token, "getUpdates", { allowed_updates: ["message", "channel_post"], timeout: 0 });
  if (!updates.ok) {
    return { ok: false, message: updates.error_code === 409
      ? "El bot tiene un webhook activo en otro sistema. Usá un bot creado solo para estos avisos."
      : "No se pudo consultar Telegram. Probá de nuevo." };
  }
  const list = updates.result ?? [];
  // Channels of this house waiting on the same bot (one bot can serve several channels).
  const waiting = await supabaseRequest<ChannelRow[]>(
    `/rest/v1/telegram_channels?select=id,kind,token_cipher,bot_id,link_code,chat_id&casino_id=eq.${account.casino.id}&bot_id=eq.${current.bot_id}&chat_id=is.null`, "service",
  );
  const linked = new Set<TelegramKind>();
  for (const update of list) {
    const message = update.message ?? update.channel_post;
    const code = message?.text ? readLinkCode(message.text) : null;
    const target = code ? waiting.find((row) => row.link_code === code && !linked.has(row.kind)) : undefined;
    if (!message || !target) continue;
    const title = (message.chat.title ?? message.chat.first_name ?? message.chat.username ?? "Chat").slice(0, 200);
    await supabaseRequest(`/rest/v1/telegram_channels?id=eq.${target.id}&chat_id=is.null`, "service", {
      chat_id: String(message.chat.id), chat_title: title, last_error: "", failed_at: null, updated_at: new Date().toISOString(),
    }, "PATCH");
    linked.add(target.kind);
    await telegramApi(token, "sendMessage", {
      chat_id: message.chat.id, parse_mode: "HTML",
      text: `✅ Conectado a <b>${escapeTelegram(account.casino.name)}</b> · ${telegramKindLabels[target.kind].title}\nDesde ahora los avisos llegan acá.`,
    });
  }
  // Marks the updates as read so the next check starts fresh.
  if (list.length) await telegramApi(token, "getUpdates", { offset: list[list.length - 1].update_id + 1, timeout: 0 });
  await configureDispatch().catch(() => undefined);
  refresh(account.casino.slug);
  if (linked.has(kind)) return { ok: true, message: "Chat conectado. Ya mandamos un mensaje de confirmación." };
  return { ok: false, message: `Todavía no llegó el código. Mandá /conectar ${current.link_code} en el chat, con @ del bot agregado, y tocá Comprobar de nuevo.` };
}

export async function testTelegram(form: FormData): Promise<Result> {
  const account = await adminAccount();
  const kind = readKind(form);
  if (!account || !kind) return { ok: false, message: "No autorizado." };
  if (!telegramConfigured()) return notConfigured;
  const current = await channel(account.casino.id, kind);
  if (!current?.chat_id) return { ok: false, message: "Conectá el chat primero." };
  try {
    const reply = await sendNotice(decryptBotToken(current.token_cipher), current.chat_id, "test", { house: account.casino.name, channel: kind });
    if (reply.ok) {
      await supabaseRequest(`/rest/v1/telegram_channels?id=eq.${current.id}`, "service", { last_error: "", failed_at: null }, "PATCH");
      refresh(account.casino.slug);
      return { ok: true, message: "Mensaje de prueba enviado." };
    }
    return { ok: false, message: `Telegram no lo aceptó: ${reply.description ?? "sin detalle"}.` };
  } catch {
    return { ok: false, message: "No se pudo enviar la prueba." };
  }
}

/** Local development only: the database cannot call this machine, so send what is waiting from here. */
export async function sendPendingTelegram(): Promise<Result> {
  const account = await adminAccount();
  if (!account || process.env.NODE_ENV === "production") return { ok: false, message: "No autorizado." };
  if (!telegramConfigured()) return notConfigured;
  const sent = await dispatchTelegramNotices(20000);
  refresh(account.casino.slug);
  return { ok: true, message: sent ? `Se procesaron ${sent} avisos.` : "No hay avisos pendientes." };
}

export async function setTelegramEnabled(form: FormData): Promise<Result> {
  const account = await adminAccount();
  const kind = readKind(form);
  if (!account || !kind) return { ok: false, message: "No autorizado." };
  const enabled = form.get("enabled") === "true";
  await supabaseRequest(`/rest/v1/telegram_channels?casino_id=eq.${account.casino.id}&kind=eq.${kind}`, "service",
    { enabled, updated_at: new Date().toISOString() }, "PATCH");
  refresh(account.casino.slug);
  return { ok: true, message: enabled ? "Canal activado." : "Canal pausado." };
}

export async function removeTelegram(form: FormData): Promise<Result> {
  const account = await adminAccount();
  const kind = readKind(form);
  if (!account || !kind) return { ok: false, message: "No autorizado." };
  await supabaseRequest(`/rest/v1/telegram_channels?casino_id=eq.${account.casino.id}&kind=eq.${kind}`, "service", undefined, "DELETE");
  refresh(account.casino.slug);
  return { ok: true, message: "Canal desconectado." };
}

export async function saveTelegramAlerts(form: FormData): Promise<Result> {
  const account = await adminAccount();
  if (!account) return { ok: false, message: "No autorizado." };
  const chips = (name: string) => {
    const value = String(form.get(name) ?? "").trim();
    return value === "" || /^0+(?:[.,]0{1,2})?$/.test(value) ? 0 : parseHouseChipAssignment(value);
  };
  try {
    const minutes = Number(String(form.get("staleMinutes") ?? "").trim() || 0);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) return { ok: false, message: "Los minutos van de 0 a 1440." };
    await supabaseRequest("/rest/v1/telegram_alert_rules?on_conflict=casino_id", "service", {
      casino_id: account.casino.id, treasury_low_cents: chips("treasuryLow"), stale_minutes: minutes,
      large_withdrawal_cents: chips("largeWithdrawal"), updated_at: new Date().toISOString(),
    }, "POST", { Prefer: "resolution=merge-duplicates,return=minimal" });
  } catch (error) {
    return { ok: false, message: error instanceof Error && !error.message.startsWith("Supabase") ? error.message : "No se pudieron guardar las alertas." };
  }
  refresh(account.casino.slug);
  return { ok: true, message: "Alertas guardadas." };
}
