"use server";

import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { depositAccountFields } from "./deposit-account";
import { parseDepositAmount } from "./deposits";
import { withdrawalPayout, withdrawalRequestCents } from "./withdrawals";
import { playerIdentitySession, type PlayerMovement } from "./house-operations";
import { adminSession, playerAccount } from "./platform";
import type { HousePlayerRestrictions, Restriction } from "./player-restrictions";
import { signedHouseDocument, supabaseRequest, uploadHouseDocument } from "./supabase";
import { emptyDetails, validateDetails, type IdentityDetails, type IdentityPhotos } from "./verification";

const identityKeys = ["firstName", "lastName", "email", "phone", "birthDate"] as const;
const photoKeys = ["front", "back", "selfie"] as const;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function surfaceSlug(surface: "admin" | "casa") {
  const request = await headers();
  return request.get("x-homebet-surface") === surface ? request.get("x-homebet-slug") : null;
}

async function adminAccount() {
  const slug = await surfaceSlug("admin");
  return slug ? adminSession(slug) : null;
}

function readIdentity(form: FormData) {
  const details = Object.fromEntries(identityKeys.map((key) => [key, String(form.get(key) ?? "").trim()])) as IdentityDetails;
  const error = Object.values(details).some((value) => value.length > 254) ? "Revisá la longitud de los datos." : validateDetails(details);
  return { details, error };
}

function refreshPlayers(slug: string) {
  revalidatePath(`/s/admin/${slug}/jugadores`);
  revalidatePath(`/s/admin/${slug}/registros`);
}

export async function loadAdminPlayer(playerId: string) {
  const account = await adminAccount();
  if (!account || !uuid.test(playerId)) return null;
  const { casino, session } = account;
  const [rows, movements, notes, restrictions] = await Promise.all([
    supabaseRequest<{ identity_files: Partial<IdentityPhotos> }[]>(
      `/rest/v1/profiles?select=identity_files&id=eq.${playerId}&role=eq.player&casino_id=eq.${casino.id}`, session.auth),
    supabaseRequest<PlayerMovement[]>(
      "/rest/v1/rpc/house_player_movements", session.auth, { target_casino: casino.id, target_player: playerId },
    ).catch(() => null),
    supabaseRequest<{ note: string }[]>(
      `/rest/v1/player_admin_notes?select=note&casino_id=eq.${casino.id}&player_id=eq.${playerId}`, session.auth,
    ).catch(() => null),
    supabaseRequest<HousePlayerRestrictions[]>("/rest/v1/rpc/read_house_player_restrictions", session.auth, {
      target_casino: casino.id, target_player: playerId,
    }).catch(() => null),
  ]);
  if (!rows[0]) return null;
  const prefix = `${casino.id}/${playerId}/identity/`;
  const files = rows[0].identity_files;
  const available = photoKeys.filter((key) => files[key]?.startsWith(prefix));
  const previews = await Promise.all(available.map(async (key) => {
    const path = files[key];
    return [key, path ? await signedHouseDocument(path).catch(() => null) : null] as const;
  }));
  return {
    movements, available, adminNote: notes ? notes[0]?.note ?? "" : null, restrictions: restrictions?.[0] ?? null,
    previews: Object.fromEntries(previews) as Partial<Record<keyof IdentityPhotos, string | null>>,
  };
}

export async function updateAdminPlayerRestriction(playerId: string, restriction: Restriction, enabled: boolean) {
  const account = await adminAccount();
  if (!account || !uuid.test(playerId) || typeof enabled !== "boolean" ||
    !["deposit", "withdrawal", "permanent", "ip"].includes(restriction))
    return { settings: null, message: "No tenés acceso a ese perfil." };
  const auth = account.session.auth;
  const target = { target_casino: account.casino.id, target_player: playerId };
  const saved = await supabaseRequest<boolean>("/rest/v1/rpc/set_house_player_restriction", auth, {
    ...target, restriction, enabled,
  });
  if (!saved) return {
    settings: null,
    message: restriction === "ip" && enabled ? "No se pudo activar el bloqueo por IP. Verificá que el jugador tenga una IP registrada." : "No se pudo cambiar el bloqueo.",
  };
  const [settings] = await supabaseRequest<HousePlayerRestrictions[]>("/rest/v1/rpc/read_house_player_restrictions", auth, target);
  revalidatePath(`/s/casa/${account.casino.slug}`, "layout");
  return { settings: settings ?? null, message: enabled ? "Bloqueo activado." : "Bloqueo levantado." };
}

export async function openPlayerDocument(playerId: string, key: keyof IdentityPhotos) {
  const account = await adminAccount();
  if (!account || !uuid.test(playerId) || !photoKeys.includes(key)) return null;
  const { casino, session } = account;
  const [profile] = await supabaseRequest<{ identity_files: Partial<IdentityPhotos> }[]>(
    `/rest/v1/profiles?select=identity_files&id=eq.${playerId}&role=eq.player&casino_id=eq.${casino.id}`, session.auth);
  const path = profile?.identity_files[key];
  return path?.startsWith(`${casino.id}/${playerId}/identity/`) ? signedHouseDocument(path) : null;
}

export async function saveAdminPlayer(form: FormData) {
  const account = await adminAccount();
  const playerId = String(form.get("playerId") ?? "");
  if (account?.casino.status !== "active" || !uuid.test(playerId)) return "No tenés acceso a ese perfil.";
  const { details, error } = readIdentity(form);
  if (error) return error;
  const ok = await supabaseRequest<boolean>("/rest/v1/rpc/update_house_player_details", account.session.auth, {
    target_casino: account.casino.id, target_player: playerId, details,
  });
  if (ok) refreshPlayers(account.casino.slug);
  return ok ? "Datos guardados." : "No se pudo guardar el perfil.";
}

export async function saveAdminPlayerNote(playerId: string, note: string) {
  const account = await adminAccount();
  if (account?.casino.status !== "active" || !uuid.test(playerId)) return "No tenés acceso a ese perfil.";
  if (typeof note !== "string" || note.length > 1000) return "La nota puede tener hasta 1.000 caracteres.";
  const ok = await supabaseRequest<boolean>("/rest/v1/rpc/save_player_admin_note", account.session.auth, {
    target_casino: account.casino.id, target_player: playerId, note_text: note,
  });
  return ok ? "Nota guardada." : "No se pudo guardar la nota.";
}

export async function reviewAdminPlayer(playerId: string, decision: "verified" | "denied" | "rejected") {
  const account = await adminAccount();
  if (account?.casino.status !== "active" || !uuid.test(playerId)) return "No tenés acceso a ese perfil.";
  const ok = await supabaseRequest<boolean>("/rest/v1/rpc/review_house_player", account.session.auth, {
    target_casino: account.casino.id, target_player: playerId, decision, reason: "",
  });
  if (ok) refreshPlayers(account.casino.slug);
  return ok ? "Decisión guardada." : "No se pudo actualizar la verificación.";
}

export async function saveIdentityBasics(form: FormData) {
  const slug = await surfaceSlug("casa");
  const account = slug ? await playerIdentitySession(slug) : null;
  if (!account) return { ok: false, message: "Ingresá con tu CI para guardar tus datos." };
  const { details, error } = readIdentity(form);
  if (error) return { ok: false, message: error };
  const ok = await supabaseRequest<boolean>("/rest/v1/rpc/save_player_identity_draft", "service", {
    target_casino: account.casino.id, target_player: account.session.profile.id, details,
  });
  return { ok, message: ok ? "Datos guardados." : "La cuenta todavía no admite cambios." };
}

export async function submitIdentity(form: FormData) {
  const slug = await surfaceSlug("casa");
  const account = slug ? await playerIdentitySession(slug) : null;
  if (!account || account.session.profile.verified_at || account.details.verification_decision === "rejected" ||
      (account.details.verification_submitted_at && account.details.verification_decision !== "denied"))
    return { ok: false, message: "La cuenta todavía no admite otra solicitud." };
  const details = { ...emptyDetails, ...account.details.identity_details };
  if (!account.details.identity_draft_saved_at || validateDetails(details))
    return { ok: false, message: "Primero completá y guardá tus datos personales." };
  const directory = `${account.casino.id}/${account.session.profile.id}/identity/`;
  const prefix = `${directory}${randomUUID()}`;
  try {
    const files: Partial<IdentityPhotos> = {};
    const replacements = photoKeys.map((key) => {
      const entry = form.get(key);
      if (entry instanceof File && entry.size) return { key, image: entry };
      const existing = account.details.identity_files[key];
      if (existing?.startsWith(directory)) files[key] = existing;
      return { key, image: null };
    });
    if (replacements.some(({ key, image }) => image ? image.size > 1000000 : !files[key]))
      return { ok: false, message: "Completá las tres fotos. Cada imagen nueva debe pesar hasta 1 MB." };
    for (const { key, image } of replacements) {
      if (image) files[key] = await uploadHouseDocument(`${prefix}-${key}`, image, 1000000);
    }
    const ok = await supabaseRequest<boolean>("/rest/v1/rpc/submit_player_identity", "service", {
      target_casino: account.casino.id, target_player: account.session.profile.id, details, files,
    });
    return { ok, message: ok ? "Solicitud enviada a revisión." : "No se pudo enviar la solicitud." };
  } catch {
    return { ok: false, message: "No se pudo enviar. Revisá que las fotos sean JPG, PNG o WebP y volvé a intentar." };
  }
}

export async function saveDepositAccount(form: FormData) {
  const account = await adminAccount();
  if (!account || account.casino.status !== "active") return { ok: false, message: "Esta casa no puede guardar la cuenta de cargas." };
  try {
    const fields = depositAccountFields({
      holder: String(form.get("holder") ?? ""),
      identity: String(form.get("identity") ?? ""),
      alias: String(form.get("alias") ?? ""),
      bank: String(form.get("bank") ?? ""),
    });
    await supabaseRequest("/rest/v1/rpc/save_house_deposit_account", "service", {
      target_casino: account.casino.id,
      actor_id: account.session.profile.id,
      holder: fields.holderName,
      identity: fields.identityNumber,
      payout_alias: fields.alias,
      bank: fields.bankName,
    });
    revalidatePath(`/s/admin/${account.casino.slug}/cuentas`);
    revalidatePath(`/s/casa/${account.casino.slug}/cargar`);
    return { ok: true, message: "Cuenta guardada. Los jugadores ya la ven al cargar." };
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith("Supabase")) return { ok: false, message: error.message };
    return { ok: false, message: "No se pudo guardar la cuenta." };
  }
}

export async function submitDeposit(form: FormData) {
  const slug = await surfaceSlug("casa");
  const account = slug ? await playerAccount(slug) : null;
  if (!account) return { ok: false, message: "Ingresá con una cuenta verificada para solicitar una carga." };
  const blocked = "Las cargas están bloqueadas para tu cuenta.";
  if (account.restrictions.deposit_blocked) return { ok: false, message: blocked };
  try {
    const receipt = form.get("receipt");
    if (!(receipt instanceof File)) return { ok: false, message: "Adjuntá una imagen del comprobante." };
    const amount = parseDepositAmount(String(form.get("amount") ?? ""));
    if (amount > 100000000) return { ok: false, message: "El importe supera el máximo de la solicitud." };
    const bonus = String(form.get("bonus") ?? "");
    if (bonus && !uuid.test(bonus)) return { ok: false, message: "Elegí un bono válido." };
    const id = String(form.get("requestId") ?? "");
    if (!uuid.test(id)) return { ok: false, message: "La referencia de la solicitud no es válida." };
    const [existing] = await supabaseRequest<{ requested_cents: number; bonus_id: string | null }[]>(
      `/rest/v1/deposit_requests?select=requested_cents,bonus_id&id=eq.${id}&casino_id=eq.${account.casino.id}&player_id=eq.${account.session.profile.id}`,
      account.session.auth,
    );
    if (existing) return existing.requested_cents === amount && existing.bonus_id === (bonus || null)
      ? { ok: true, message: "La solicitud ya está registrada." }
      : { ok: false, message: "Esa referencia ya está vinculada a otra solicitud." };
    const path = await uploadHouseDocument(`${account.casino.id}/${account.session.profile.id}/deposits/${id}.${randomUUID()}`, receipt, 3000000);
    await supabaseRequest("/rest/v1/rpc/submit_player_deposit", "service", {
      target_casino: account.casino.id, target_player: account.session.profile.id, target_id: id,
      requested_amount: amount, receipt: path, bonus: bonus || null,
    });
    return { ok: true, message: "Carga enviada a revisión." };
  } catch (error) {
    if (error instanceof Error && error.message === "Supabase HTTP 423") return { ok: false, message: blocked };
    return { ok: false, message: "No se pudo enviar la carga. Revisá el monto, el bono y el comprobante." };
  }
}

export async function submitWithdrawal(form: FormData) {
  const slug = await surfaceSlug("casa");
  const account = slug ? await playerAccount(slug) : null;
  if (!account) return { ok: false, message: "Ingresá con una cuenta verificada para pedir un retiro." };
  const blocked = "Los retiros están bloqueados para tu cuenta.";
  if (account.restrictions.withdrawal_blocked) return { ok: false, message: blocked };
  try {
    const id = String(form.get("requestId") ?? "");
    if (!uuid.test(id)) return { ok: false, message: "La referencia de la solicitud no es válida." };
    const open = await supabaseRequest<{ id: string; requested_cents: number; destination: string }[]>(
      `/rest/v1/withdrawal_requests?select=id,requested_cents,destination&player_id=eq.${account.session.profile.id}&casino_id=eq.${account.casino.id}&status=in.(pending,reviewing)`,
      account.session.auth,
    );
    const same = open.find((row) => row.id === id);
    if (open.some((row) => row.id !== id)) return { ok: false, message: "Ya tenés un retiro en revisión." };
    const payout = withdrawalPayout({
      method: String(form.get("method") ?? ""),
      alias: String(form.get("alias") ?? ""),
      holder: String(form.get("holder") ?? ""),
      bank: String(form.get("bank") ?? ""),
      account: String(form.get("account") ?? ""),
      identity: String(form.get("identity") ?? ""),
    });
    const amount = withdrawalRequestCents(parseDepositAmount(String(form.get("amount") ?? "")), account.withdrawableCents, 0);
    if (same) return same.requested_cents === amount && same.destination === payout.summary
      ? { ok: true, message: "El retiro ya está registrado." }
      : { ok: false, message: "Esa referencia ya está vinculada a otra solicitud." };
    await supabaseRequest("/rest/v1/rpc/place_player_withdrawal", "service", {
      target_casino: account.casino.id, target_player: account.session.profile.id, target_id: id,
      requested_amount: amount, payout: payout.summary, payout_method: payout.method,
      holder: payout.holderName, bank: payout.bankName, account_number: payout.accountNumber, payout_identity: payout.payoutIdentity,
    });
    revalidatePath(`/s/admin/${account.casino.slug}/retiros`);
    revalidatePath(`/s/casa/${account.casino.slug}`, "layout");
    return { ok: true, message: "Retiro enviado. Esas fichas ya salieron de tu saldo." };
  } catch (error) {
    if (error instanceof Error && error.message === "Supabase HTTP 423") return { ok: false, message: blocked };
    if (error instanceof Error && !error.message.startsWith("Supabase")) return { ok: false, message: error.message };
    return { ok: false, message: "No se pudo enviar el retiro. Revisá el monto y los datos de pago." };
  }
}

export async function reviewWithdrawal(id: string, decision: "pending" | "reviewing" | "accepted" | "rejected") {
  const account = await adminAccount();
  if (!account || account.casino.status !== "active" || !uuid.test(id)) return { ok: false, message: "No se pudo actualizar el retiro." };
  try {
    await supabaseRequest("/rest/v1/rpc/review_player_withdrawal", "service", {
      target_casino: account.casino.id, target_id: id, actor_id: account.session.profile.id, decision,
    });
    revalidatePath(`/s/admin/${account.casino.slug}/retiros`);
    revalidatePath(`/s/casa/${account.casino.slug}`, "layout");
    const message = decision === "accepted"
      ? "Pago confirmado."
      : decision === "rejected"
        ? "Retiro rechazado. Las fichas volvieron al jugador."
        : "Estado actualizado.";
    return { ok: true, message };
  } catch {
    const message = decision === "accepted"
      ? "No se pudo confirmar el pago."
      : decision === "rejected"
        ? "No se pudo rechazar el retiro."
        : "No se pudo actualizar el retiro.";
    return { ok: false, message };
  }
}

export async function openDepositReceipt(id: string) {
  const account = await adminAccount();
  if (!account || !uuid.test(id)) return null;
  const [row] = await supabaseRequest<{ receipt_path: string; player_id: string }[]>(
    `/rest/v1/deposit_requests?select=receipt_path,player_id&id=eq.${id}&casino_id=eq.${account.casino.id}`, account.session.auth,
  );
  return row?.receipt_path.startsWith(`${account.casino.id}/${row.player_id}/deposits/`) ? signedHouseDocument(row.receipt_path) : null;
}

export async function resolveDeposit(id: string, decision: "reviewing" | "accepted" | "rejected", reason = "") {
  const account = await adminAccount();
  if (account?.casino.status !== "active" || !uuid.test(id)) return false;
  try {
    return await supabaseRequest<boolean>("/rest/v1/rpc/review_player_deposit", "service", {
      target_casino: account.casino.id, target_id: id, actor_id: account.session.profile.id, decision, explanation: reason.trim(),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "Supabase HTTP 422") return "insufficient-chips";
    throw error;
  }
}

export async function createDepositBonus(form: FormData) {
  const account = await adminAccount();
  if (account?.casino.status !== "active") return "No tenés acceso a esta casa.";
  try {
    const name = String(form.get("name") ?? "").trim();
    const kind = String(form.get("kind"));
    const amount = parseDepositAmount(String(form.get("amount") ?? ""));
    const minimum = parseDepositAmount(String(form.get("minimum") ?? ""));
    const maximumInput = String(form.get("maximum") ?? "");
    const maximum = maximumInput ? parseDepositAmount(maximumInput) : null;
    const cap = parseDepositAmount(String(form.get("cap") ?? ""));
    const date = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
    const starts = String(form.get("start") ?? "");
    const ends = String(form.get("end") ?? "");
    if (!name || !["fixed", "percentage"].includes(kind) || !date.test(starts) || !date.test(ends) || starts >= ends)
      return "Revisá el tipo y la vigencia del bono.";
    await supabaseRequest("/rest/v1/deposit_bonuses", account.session.auth, {
      casino_id: account.casino.id, name, kind, amount, minimum_cents: minimum, maximum_cents: maximum, cap_cents: cap,
      starts_at: `${starts}:00-03:00`, ends_at: `${ends}:00-03:00`,
    });
    revalidatePath(`/s/admin/${account.casino.slug}/bonos`);
    return "Bono guardado.";
  } catch {
    return "No se pudo guardar el bono. Revisá los montos y las fechas.";
  }
}

export async function saveCashierPlan(form: FormData) {
  const account = await adminAccount();
  if (account?.casino.status !== "active") return "No tenés acceso a esta casa.";
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const mode = String(form.get("mode") ?? "");
  const business = String(form.get("business-name") ?? "").trim();
  const agreement = String(form.get("agreement") ?? "").trim();
  const limit = String(form.get("chip-limit") ?? "");
  const price = String(form.get("access-price") ?? "");
  const positive = /^[1-9][0-9]{0,11}$/;
  if (!name || name.length > 80 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !["internal", "external", "affiliate"].includes(mode) || (mode !== "internal" && !positive.test(limit)) ||
      (mode === "affiliate" && (!business || business.length > 60 || agreement.length > 120 || !positive.test(price))))
    return "Revisá los datos del perfil y sus límites.";
  try {
    await supabaseRequest("/rest/v1/rpc/upsert_cashier_plan", account.session.auth, {
      target_casino: account.casino.id,
      plan: { name, email, mode, business_name: mode === "affiliate" ? business : null,
        agreement: mode === "affiliate" ? agreement : null, access_price_pyg: mode === "affiliate" ? price : null,
        chip_limit: mode !== "internal" ? limit : null },
    });
    revalidatePath(`/s/admin/${account.casino.slug}/admin/cajeros`);
    return "Configuración guardada.";
  } catch {
    return "No se pudo guardar la configuración.";
  }
}
