"use server";

import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { operationsSession, playerHouseSession } from "./platform";
import { houseMessageThread, messageIdPattern } from "./house-messages";
import { sessionCookie, sessionCookieOptions, signedHouseDocument, supabaseRequest, uploadHouseDocument } from "./supabase";

import { guestChatCookie, guestChatHash, guestChatHouse, guestChatIdentity, guestChatTokenPattern } from "./guest-house-chat";

async function messageAccount() {
  const request = await headers();
  const slug = request.get("x-homebet-slug");
  const surface = request.get("x-homebet-surface");
  if (!slug) return null;
  const account = surface === "admin" ? await operationsSession(slug) : surface === "casa" ? await playerHouseSession(slug) : null;
  return account?.casino.status === "active" ? { ...account, admin: surface === "admin" } : null;
}

export async function loadHouseMessageRealtimeSession() {
  const [account, jar] = await Promise.all([messageAccount(), cookies()]);
  if (!account) return null;
  const actorId = account.session.profile.id;
  const topic = account.admin
    ? `house-chat:admin:${account.casino.id}`
    : `house-chat:player:${account.casino.id}:${actorId}`;
  return {
    actorId, topic, token: account.session.auth.token,
    expiresAt: Number(jar.get(sessionCookie.expires)?.value ?? 0) * 1000,
  };
}

export async function sendHouseMessage(form: FormData) {
  const body = String(form.get("body") ?? "").trim();
  const id = String(form.get("requestId") ?? "").toLowerCase();
  const file = form.get("attachment");
  const image = file instanceof File && file.size > 0 ? file : null;
  if ((!body && !image) || body.length > 2000 || !messageIdPattern.test(id)) return { ok: false, message: "Escribí un mensaje de hasta 2.000 caracteres o adjuntá una imagen." };
  if (image && (image.type !== "image/jpeg" || image.size > 1_000_000)) return { ok: false, message: "No se pudo preparar la imagen. Elegí otra foto." };
  const account = await messageAccount();
  if (!account) {
    const slug = (await headers()).get("x-homebet-slug");
    const guest = slug ? await guestChatHouse(slug) : null;
    if (!guest) return { ok: false, message: "No se pudo acceder al chat de la casa." };
    if (image) return { ok: false, message: "Ingresá a tu cuenta para adjuntar imágenes." };
    const jar = await cookies();
    const current = jar.get(guestChatCookie)?.value ?? "";
    const token = guestChatTokenPattern.test(current) ? current : randomBytes(32).toString("hex");
    jar.set(guestChatCookie, token, sessionCookieOptions(guest.host));
    const ok = await supabaseRequest<boolean>("/rest/v1/rpc/send_guest_house_message", "service", {
      target_casino: guest.casino.id, credential: guestChatHash(token), message_id: id, message_body: body, source_ip: guest.ip,
    });
    return { ok, message: ok ? "Mensaje enviado." : "No se pudo enviar el mensaje. Esperá un momento y volvé a intentar." };
  }
  const playerId = account.admin ? String(form.get("playerId") ?? "") : account.session.profile.id;
  if (!messageIdPattern.test(playerId)) return { ok: false, message: "Elegí una conversación." };
  const payload = { target_casino: account.casino.id, target_player: playerId, message_id: id, message_body: body };
  if (!image) {
    const ok = await supabaseRequest<boolean>("/rest/v1/rpc/send_house_message", account.session.auth, payload);
    return { ok, message: ok ? "Mensaje enviado." : "No se pudo enviar el mensaje." };
  }

  const hash = createHash("sha256").update(new Uint8Array(await image.arrayBuffer())).digest("hex");
  const prefix = `${account.casino.id}/${playerId}/messages/${id}-${hash}`;
  const path = `${prefix}.jpg`;
  try {
    await uploadHouseDocument(prefix, image, 1_000_000);
  } catch {
    // A retry can reuse the same private object when the upload already finished.
    const existing = await signedHouseDocument(path).catch(() => null);
    if (!existing) return { ok: false, message: "No se pudo subir la imagen. Volvé a intentar." };
  }
  const ok = await supabaseRequest<boolean>("/rest/v1/rpc/send_house_message_with_image", account.session.auth, {
    ...payload, attachment_path: path,
  });
  return { ok, message: ok ? "Mensaje enviado." : "No se pudo enviar el mensaje." };
}

export async function loadPlayerMessages() {
  const account = await messageAccount();
  if (!account) {
    const slug = (await headers()).get("x-homebet-slug");
    const guest = slug ? await guestChatIdentity(slug) : null;
    if (!guest) return null;
    if (!guest.guestId) return { messages: [], status: undefined };
    const { thread, messages } = await houseMessageThread(guest.casino.id, guest.guestId, "service", 1);
    return { messages, status: thread?.status };
  }
  if (account.admin) return null;
  const { thread, messages } = await houseMessageThread(account.casino.id, account.session.profile.id, account.session.auth, 1);
  return { messages, status: thread?.status };
}

export async function setHouseMessageStatus(form: FormData) {
  const playerId = String(form.get("playerId") ?? "");
  const status = form.get("status");
  const account = await messageAccount();
  if (!account?.admin || !messageIdPattern.test(playerId) || (status !== "open" && status !== "resolved")) {
    return { ok: false, message: "No se pudo actualizar la conversación." };
  }
  const ok = await supabaseRequest<boolean>("/rest/v1/rpc/set_house_message_status", account.session.auth, {
    target_casino: account.casino.id, target_player: playerId, next_status: status,
  });
  return { ok, message: ok ? (status === "resolved" ? "Conversación resuelta." : "Conversación reabierta.") : "No se pudo actualizar la conversación." };
}

export async function editHouseMessage(form: FormData) {
  const id = String(form.get("messageId") ?? "");
  const body = form.get("body");
  const expectedEdit = String(form.get("editedAt") ?? "");
  if (!messageIdPattern.test(id) || typeof body !== "string" || body.trim().length > 2000
    || (expectedEdit && !Number.isFinite(Date.parse(expectedEdit)))) {
    return { ok: false, message: "Revisá el mensaje. Puede tener hasta 2.000 caracteres." };
  }

  const account = await messageAccount();
  if (!account?.admin) return { ok: false, message: "Ingresá al panel para editar el mensaje." };
  const result = await supabaseRequest<"saved" | "conflict" | "denied">("/rest/v1/rpc/edit_house_message", account.session.auth, {
    target_casino: account.casino.id, target_message: id, message_body: body.trim(), expected_edited_at: expectedEdit || null,
  });
  if (result === "saved") return { ok: true, message: "Mensaje actualizado." };
  if (result === "conflict") return { ok: false, message: "El mensaje cambió en otra sesión. Actualizá la conversación antes de editarlo." };
  return { ok: false, message: "No se pudo editar el mensaje." };
}
