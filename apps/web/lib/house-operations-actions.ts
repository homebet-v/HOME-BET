"use server";

import { randomInt, randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { configuredDepositAccount, depositAccountFields, type DepositAccountRow, type BankCardRow } from "./deposit-account";
import { parseDepositAmount } from "./deposits";
import { formatChips, parseHouseChipAssignment } from "./house-chips";
import { missingWithdrawalDeposit, playerCashRules } from "./house-cash-rules";
import { recordHousePanelAccess } from "./house-panel-activity";
import { flushTelegramSoon } from "./telegram-flush";
import type { WelcomeBonus } from "./welcome-bonus";
import {
  withdrawalPayout, withdrawalRequestCents, type WithdrawalPayoutData, type WithdrawalQueueFilter, type WithdrawalQueueItem,
} from "./withdrawals";
import {
  playerIdentitySession, type PlayerMovement, type PlayerMovementCursor, type PlayerMovementDeposit,
  type PlayerRequestFilter, type PlayerRequestHistoryRow, type PlayerRequestKind,
} from "./house-operations";
import { adminSession, operationsSession, playerAccount } from "./platform";
import type { PlayerStatistics } from "./player-statistics";
import type { HousePlayerRestrictions, Restriction } from "./player-restrictions";
import { signedHouseDocument, supabaseRequest, uploadHouseBanner, uploadHouseDocument } from "./supabase";
import { emptyDetails, validateDetails, type IdentityDetails, type IdentityPhotos } from "./verification";

const identityKeys = ["firstName", "lastName", "email", "phone", "birthDate"] as const;
const photoKeys = ["front", "back", "selfie"] as const;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function surfaceSlug(surface: "admin" | "casa") {
  const request = await headers();
  return request.get("x-homebet-surface") === surface ? request.get("x-homebet-slug") : null;
}

/**
 * A failed withdrawal may come from a stored balance that no longer matches
 * the history. The failed transaction cannot leave an alert, so ask again.
 */
async function reportWalletMismatch(casinoId: string, playerId: string) {
  await supabaseRequest("/rest/v1/rpc/report_wallet_mismatch", "service", { target_casino: casinoId, target_player: playerId })
    .catch(() => undefined);
}

async function adminAccount() {
  const slug = await surfaceSlug("admin");
  return slug ? adminSession(slug) : null;
}

async function operationsAccount() {
  const slug = await surfaceSlug("admin");
  return slug ? operationsSession(slug) : null;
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
  const account = await operationsAccount();
  if (!account || !uuid.test(playerId)) return null;
  const { casino, session } = account;
  type ProfileRow = { identity_files: Partial<IdentityPhotos>; player_number?: number };
  const profileQuery = `&id=eq.${playerId}&role=eq.player&casino_id=eq.${casino.id}`;
  const [rows, notes, restrictions, grants, wallets] = await Promise.all([
    supabaseRequest<ProfileRow[]>(`/rest/v1/profiles?select=identity_files,player_number${profileQuery}`, session.auth)
      .catch((error: unknown) => {
        if (!(error instanceof Error) || error.message !== "Supabase HTTP 400") throw error;
        return supabaseRequest<ProfileRow[]>(`/rest/v1/profiles?select=identity_files${profileQuery}`, session.auth);
      }),
    supabaseRequest<{ note: string }[]>(
      `/rest/v1/player_admin_notes?select=note&casino_id=eq.${casino.id}&player_id=eq.${playerId}`, session.auth,
    ).catch(() => null),
    supabaseRequest<HousePlayerRestrictions[]>("/rest/v1/rpc/read_house_player_restrictions", session.auth, {
      target_casino: casino.id, target_player: playerId,
    }).catch(() => null),
    supabaseRequest<Omit<WelcomeBonus, "balance_cents">[]>(
      `/rest/v1/welcome_bonus_grants?select=status,amount_cents,target_cents,max_wager_cents,max_credit_cents,played_cents,credited_cents,expires_at&casino_id=eq.${casino.id}&player_id=eq.${playerId}`,
      session.auth,
    ).catch(() => null),
    supabaseRequest<{ welcome_cents: number }[]>(
      `/rest/v1/player_wallets?select=welcome_cents&casino_id=eq.${casino.id}&player_id=eq.${playerId}`, session.auth,
    ).catch(() => null),
  ]);
  if (!rows[0]) return null;
  const grant = grants?.[0];
  const rollover: WelcomeBonus | null = grant ? { ...grant, balance_cents: wallets?.[0]?.welcome_cents ?? 0 } : null;
  const prefix = `${casino.id}/${playerId}/identity/`;
  const files = rows[0].identity_files;
  const available = photoKeys.filter((key) => files[key]?.startsWith(prefix));
  const previews = await Promise.all(available.map(async (key) => {
    const path = files[key];
    return [key, path ? await signedHouseDocument(path).catch(() => null) : null] as const;
  }));
  return {
    playerNumber: rows[0].player_number ?? null,
    available, adminNote: notes ? notes[0]?.note ?? "" : null, restrictions: restrictions?.[0] ?? null, rollover,
    rolloverLoaded: grants !== null,
    previews: Object.fromEntries(previews) as Partial<Record<keyof IdentityPhotos, string | null>>,
  };
}

export async function loadAdminPlayerMovements(playerId: string, before: PlayerMovementCursor | null) {
  if (typeof playerId !== "string" || !uuid.test(playerId)) return null;
  if (before !== null && (
    !before || typeof before.createdAt !== "string" || !Number.isFinite(Date.parse(before.createdAt)) ||
    typeof before.id !== "string" || !uuid.test(before.id) ||
    typeof before.position !== "string" || !/^\d{1,19}$/.test(before.position) ||
    BigInt(before.position) > BigInt("9223372036854775807")
  )) return null;

  const account = await operationsAccount();
  if (!account) return null;
  const rows = await supabaseRequest<(PlayerMovement & { sort_position: string; has_more: boolean })[]>(
    "/rest/v1/rpc/house_player_movements_page", account.session.auth, {
      target_casino: account.casino.id,
      target_player: playerId,
      before_date: before?.createdAt ?? null,
      before_position: before?.position ?? null,
      before_id: before?.id ?? null,
    },
  );
  const last = rows.at(-1);
  const nextCursor: PlayerMovementCursor | null = last?.has_more
    ? { createdAt: last.created_at, position: last.sort_position, id: last.id }
    : null;
  const depositIds = rows.filter((row) => row.kind === "deposit").map((row) => row.id);
  if (!depositIds.length) return { movements: rows, nextCursor };

  const deposits = await supabaseRequest<{ id: string; deposit_requests: PlayerMovementDeposit | null }[]>(
    `/rest/v1/ledger_entries?select=id,deposit_requests(requested_cents,bonus_cents)&casino_id=eq.${account.casino.id}&player_id=eq.${playerId}&id=in.(${depositIds.join(",")})`,
    account.session.auth,
  ).catch(() => []);
  const breakdown = new Map(deposits.map((row) => [row.id, row.deposit_requests]));
  const movements = rows.map((row) => ({ ...row, deposit: breakdown.get(row.id) ?? null }));
  return { movements, nextCursor };
}

export async function loadAdminPlayerStatistics(playerId: string) {
  if (typeof playerId !== "string" || !uuid.test(playerId)) return null;
  const account = await operationsAccount();
  if (!account) return null;
  const target = { target_casino: account.casino.id, target_player: playerId };
  const [stats, houseGameNetCents] = await Promise.all([
    supabaseRequest<PlayerStatistics | null>("/rest/v1/rpc/house_player_statistics", account.session.auth, target),
    supabaseRequest<string | null>("/rest/v1/rpc/house_player_game_result", account.session.auth, target).catch(() => null),
  ]);
  return stats ? { ...stats, houseGameNetCents } : null;
}

export async function loadAdminPlayerRequestHistory(
  playerId: string,
  kind: PlayerRequestKind,
  status: PlayerRequestFilter,
  page: number,
) {
  const pageSize = 20;
  const offset = page * pageSize;
  if (typeof playerId !== "string" || !uuid.test(playerId) ||
      (kind !== "deposit" && kind !== "withdrawal") ||
      (status !== "all" && status !== "accepted" && status !== "rejected") ||
      !Number.isSafeInteger(page) || page < 0 || !Number.isSafeInteger(offset)) return null;

  const account = await operationsAccount();
  if (!account) return null;
  const table = kind === "deposit" ? "deposit_requests" : "withdrawal_requests";
  const query = new URLSearchParams({
    select: "id,requested_cents,created_at,reviewed_at,status,reason",
    casino_id: `eq.${account.casino.id}`,
    player_id: `eq.${playerId}`,
    order: "created_at.desc,id.desc",
    offset: String(offset),
    limit: String(pageSize + 1),
  });
  if (status !== "all") query.set("status", `eq.${status}`);
  const rows = await supabaseRequest<PlayerRequestHistoryRow[]>(`/rest/v1/${table}?${query}`, account.session.auth);
  return { rows: rows.slice(0, pageSize), hasMore: rows.length > pageSize };
}

export async function recordManualPlayerOperation(form: FormData) {
  flushTelegramSoon();
  const playerId = String(form.get("playerId") ?? "");
  const reference = String(form.get("reference") ?? "");
  const operation = form.get("operation");
  if (!uuid.test(playerId) || !uuid.test(reference) ||
      (operation !== "deposit" && operation !== "withdrawal")) {
    return { ok: false, message: "La operación no es válida." };
  }
  const account = await operationsAccount();
  if (account?.casino.status !== "active") return { ok: false, message: "No tenés acceso a esta operación." };

  let cents: number;
  try {
    cents = parseHouseChipAssignment(String(form.get("amount") ?? ""));
  } catch {
    return { ok: false, message: "Ingresá un monto válido en fichas." };
  }
  if (cents > 100000000) return { ok: false, message: "El máximo por operación es de 1.000.000 fichas." };

  const deposit = operation === "deposit";
  try {
    const result = await supabaseRequest<"saved" | "denied" | "unverified" | "conflict" | "open">(
      "/rest/v1/rpc/record_manual_player_operation", "service", {
        target_casino: account.casino.id, target_player: playerId, actor_id: account.session.profile.id,
        request_ref: reference, operation, cents,
      },
    );
    if (result !== "saved") {
      const messages = {
        denied: "No tenés acceso a esta operación.",
        unverified: "La cuenta debe estar verificada para registrar un retiro.",
        conflict: "La referencia ya está vinculada a otra operación.",
        open: "El jugador tiene un retiro pendiente. Resolvelo desde Retiros.",
      };
      return { ok: false, message: messages[result] };
    }
    refreshPlayers(account.casino.slug);
    revalidatePath(`/s/admin/${account.casino.slug}`);
    revalidatePath(`/s/admin/${account.casino.slug}/${deposit ? "cargas" : "retiros"}`);
    revalidatePath(`/s/casa/${account.casino.slug}`, "layout");
    return { ok: true, message: deposit ? "Carga manual acreditada." : "Retiro manual registrado." };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "Supabase HTTP 409" && !deposit) return { ok: false, message: "El monto supera el saldo retirable del jugador." };
    if (code === "Supabase HTTP 422" && deposit) return { ok: false, message: "La tesorería de la casa no tiene fichas suficientes." };
    if (code === "Supabase HTTP 423") return { ok: false, message: "La cuenta tiene bloqueada esta operación." };
    if (code === "Supabase HTTP 404") return { ok: false, message: "Las operaciones manuales todavía no están habilitadas en la base de datos." };
    if (!deposit) await reportWalletMismatch(account.casino.id, playerId);
    return { ok: false, message: "No se pudo confirmar la operación. Reintentá con el mismo monto." };
  }
}

export async function updateAdminPlayerRestriction(playerId: string, restriction: Restriction, enabled: boolean) {
  flushTelegramSoon();
  const account = await operationsAccount();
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

export async function setAdminPlayerDisabled(playerId: string, disable: boolean, reason: string) {
  flushTelegramSoon();
  const account = await adminAccount();
  if (!account || typeof playerId !== "string" || !uuid.test(playerId) || typeof disable !== "boolean") {
    return { ok: false, message: "Solo un administrador de la casa puede deshabilitar cuentas." };
  }
  const target = { target_casino: account.casino.id, target_player: playerId };
  try {
    const saved = await supabaseRequest<boolean>("/rest/v1/rpc/set_player_disabled", account.session.auth, {
      ...target, disable, reason: typeof reason === "string" ? reason.trim().slice(0, 300) : "",
    });
    if (!saved) return { ok: false, message: "No se pudo cambiar el estado de la cuenta." };
    const [settings] = await supabaseRequest<HousePlayerRestrictions[]>("/rest/v1/rpc/read_house_player_restrictions", account.session.auth, target);
    refreshPlayers(account.casino.slug);
    return {
      ok: true, settings: settings ?? null,
      message: disable ? "Cuenta deshabilitada. El jugador ya no puede ingresar." : "Cuenta habilitada. El jugador puede volver a ingresar.",
    };
  } catch {
    return { ok: false, message: "No se pudo cambiar el estado de la cuenta." };
  }
}

export async function openPlayerDocument(playerId: string, key: keyof IdentityPhotos) {
  const account = await operationsAccount();
  if (!account || !uuid.test(playerId) || !photoKeys.includes(key)) return null;
  const { casino, session } = account;
  const [profile] = await supabaseRequest<{ identity_files: Partial<IdentityPhotos> }[]>(
    `/rest/v1/profiles?select=identity_files&id=eq.${playerId}&role=eq.player&casino_id=eq.${casino.id}`, session.auth);
  const path = profile?.identity_files[key];
  if (!path?.startsWith(`${casino.id}/${playerId}/identity/`)) return null;
  const url = await signedHouseDocument(path);
  await recordHousePanelAccess(casino.id, session.profile.id, "identity_opened", playerId);
  return url;
}

export async function saveAdminPlayer(form: FormData) {
  const account = await operationsAccount();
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
  const account = await operationsAccount();
  if (account?.casino.status !== "active" || !uuid.test(playerId)) return "No tenés acceso a ese perfil.";
  if (typeof note !== "string" || note.length > 1000) return "La nota puede tener hasta 1.000 caracteres.";
  const ok = await supabaseRequest<boolean>("/rest/v1/rpc/save_player_admin_note", account.session.auth, {
    target_casino: account.casino.id, target_player: playerId, note_text: note,
  });
  return ok ? "Nota guardada." : "No se pudo guardar la nota.";
}

export async function reviewAdminPlayer(playerId: string, decision: "verified" | "denied" | "rejected") {
  const account = await operationsAccount();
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
  flushTelegramSoon();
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

export async function addBankCard(form: FormData) {
  const account = await adminAccount();
  if (!account || account.casino.status !== "active") return { ok: false, message: "No autorizado." };
  const bank = String(form.get("bank") ?? "").trim().replace(/\s+/g, " ");
  const file = form.get("image");
  if (bank.length < 2 || bank.length > 60 || !(file instanceof File) || !file.size ||
    file.size > 3_000_000 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    return { ok: false, message: "Indicá el banco y una imagen JPG, PNG o WebP de hasta 3 MB." };
  }
  try {
    const asset = await uploadHouseBanner(`${account.casino.id}/deposit-accounts/${randomUUID()}`, file, 3_000_000);
    await supabaseRequest("/rest/v1/rpc/add_house_bank_card", "service", {
      target_casino: account.casino.id, actor_id: account.session.profile.id, bank, asset,
    });
    revalidatePath(`/s/admin/${account.casino.slug}/cuentas`);
    return { ok: true, message: "Tarjeta guardada en la bóveda." };
  } catch {
    return { ok: false, message: "No se pudo guardar la tarjeta." };
  }
}

export async function saveDepositAccount(form: FormData) {
  const account = await adminAccount();
  if (!account || account.casino.status !== "active") return { ok: false, message: "Esta casa no puede guardar la cuenta de cargas." };
  try {
    const selectedCard = form.get("bankCardId");
    let libraryCard: BankCardRow | null = null;
    if (typeof selectedCard === "string" && selectedCard) {
      if (!uuid.test(selectedCard)) return { ok: false, message: "Tarjeta inválida." };
      const [row] = await supabaseRequest<BankCardRow[]>(
        `/rest/v1/house_bank_cards?select=id,bank_name,image_path&casino_id=eq.${account.casino.id}&id=eq.${selectedCard}&limit=1`, account.session.auth,
      );
      if (!row) return { ok: false, message: "La tarjeta ya no está disponible." };
      libraryCard = row;
    }
    const fields = depositAccountFields({
      holder: String(form.get("holder") ?? ""),
      identity: String(form.get("identity") ?? ""),
      alias: String(form.get("alias") ?? ""),
      bank: libraryCard?.bank_name ?? String(form.get("bank") ?? ""),
    });
    const accountId = String(form.get("accountId") ?? "");
    const image = form.get("cardImage");
    const file = image instanceof File && image.size > 0 ? image : null;
    if (accountId && !uuid.test(accountId)) return { ok: false, message: "Cuenta inválida." };
    if (file && (file.size > 3_000_000 || !["image/jpeg", "image/png", "image/webp"].includes(file.type))) {
      return { ok: false, message: "Elegí una tarjeta JPG, PNG o WebP de hasta 3 MB." };
    }
    const asset = libraryCard?.image_path ?? (file ? await uploadHouseBanner(`${account.casino.id}/deposit-accounts/${randomUUID()}`, file, 3_000_000) : null);
    await supabaseRequest("/rest/v1/rpc/save_house_deposit_account", "service", {
      target_casino: account.casino.id,
      actor_id: account.session.profile.id,
      holder: fields.holderName,
      identity: fields.identityNumber,
      payout_alias: fields.alias,
      bank: fields.bankName,
      target_account: accountId || null,
      is_enabled: form.get("enabled") === "true",
      card_asset: asset,
      replace_asset: selectedCard !== null || Boolean(asset) || form.has("removeCard"),
    });
    revalidatePath(`/s/admin/${account.casino.slug}/cuentas`);
    revalidatePath(`/s/casa/${account.casino.slug}/cargar`);
    return { ok: true, message: "Cuenta guardada." };
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith("Supabase")) return { ok: false, message: error.message };
    return { ok: false, message: "No se pudo guardar la cuenta." };
  }
}

export async function assignDepositAccount() {
  const slug = await surfaceSlug("casa");
  const account = slug ? await playerAccount(slug) : null;
  if (!account || account.restrictions.deposit_blocked) return null;
  const rows = await supabaseRequest<DepositAccountRow[]>(
    `/rest/v1/house_deposit_accounts?select=id,enabled,holder_name,identity_number,alias,bank_name,card_image_path,updated_at&casino_id=eq.${account.casino.id}&enabled=eq.true&order=created_at.asc,id.asc`, account.session.auth,
  );
  return rows.length ? configuredDepositAccount(rows[randomInt(rows.length)], account.casino.id) : null;
}

function depositMinimumMessage(minimum: number) {
  return `La carga mínima es de ${formatChips(minimum)} fichas.`;
}

function withdrawalDepositMessage(missing: number) {
  return `Para tu primer retiro te faltan ${formatChips(missing)} fichas en cargas aprobadas.`;
}

export async function saveHouseCashRules(form: FormData) {
  const account = await adminAccount();
  if (!account || account.casino.status !== "active") return { ok: false, message: "No autorizado." };
  const read = (name: string) => {
    const text = String(form.get(name) ?? "").trim();
    return text === "" || /^0+(?:[.,]0{1,2})?$/.test(text) ? 0 : parseHouseChipAssignment(text);
  };
  try {
    const minimum = read("minDeposit");
    const withdrawal = read("withdrawalDeposit");
    if (minimum > 100000000 || withdrawal > 100000000) return { ok: false, message: "El monto supera el máximo permitido." };
    const saved = await supabaseRequest<boolean>("/rest/v1/rpc/save_house_cash_rules", account.session.auth, {
      target_casino: account.casino.id, min_deposit: minimum, withdrawal_deposit: withdrawal,
    });
    if (!saved) return { ok: false, message: "No se pudieron guardar los montos." };
    revalidatePath(`/s/admin/${account.casino.slug}/cuentas`);
    return { ok: true, message: "Montos guardados." };
  } catch (error) {
    return { ok: false, message: error instanceof Error && !error.message.startsWith("Supabase") ? error.message : "No se pudieron guardar los montos." };
  }
}

export async function submitDeposit(form: FormData) {
  flushTelegramSoon();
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
    const { min_deposit_cents: minimum } = await playerCashRules(account.casino.id, account.session.profile.id);
    if (amount < minimum) return { ok: false, message: depositMinimumMessage(minimum) };
    const bonus = String(form.get("bonus") ?? "");
    if (bonus && !uuid.test(bonus)) return { ok: false, message: "Elegí un bono válido." };
    const destination = String(form.get("account") ?? "");
    if (!uuid.test(destination)) return { ok: false, message: "Elegí una cuenta para transferir." };
    const id = String(form.get("requestId") ?? "");
    if (!uuid.test(id)) return { ok: false, message: "La referencia de la solicitud no es válida." };
    const [existing] = await supabaseRequest<{ requested_cents: number; bonus_id: string | null; deposit_account_id: string | null }[]>(
      `/rest/v1/deposit_requests?select=requested_cents,bonus_id,deposit_account_id&id=eq.${id}&casino_id=eq.${account.casino.id}&player_id=eq.${account.session.profile.id}`,
      account.session.auth,
    );
    if (existing) return existing.requested_cents === amount && existing.bonus_id === (bonus || null) && existing.deposit_account_id === destination
      ? { ok: true, message: "La solicitud ya está registrada." }
      : { ok: false, message: "Esa referencia ya está vinculada a otra solicitud." };
    const path = await uploadHouseDocument(`${account.casino.id}/${account.session.profile.id}/deposits/${id}.${randomUUID()}`, receipt, 3000000);
    await supabaseRequest("/rest/v1/rpc/submit_player_deposit", "service", {
      target_casino: account.casino.id, target_player: account.session.profile.id, target_id: id,
      requested_amount: amount, receipt: path, bonus: bonus || null, destination_account: destination,
    });
    return { ok: true, message: "Carga enviada a revisión." };
  } catch (error) {
    if (error instanceof Error && error.message === "Supabase HTTP 423") return { ok: false, message: blocked };
    if (error instanceof Error && error.message === "Supabase HTTP 412") return { ok: false, message: "El monto no llega a la carga mínima de la casa." };
    return { ok: false, message: "No se pudo enviar la carga. Revisá el monto, el bono y el comprobante." };
  }
}

export async function submitWithdrawal(form: FormData) {
  flushTelegramSoon();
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
    const missing = missingWithdrawalDeposit(await playerCashRules(account.casino.id, account.session.profile.id));
    if (missing > 0 && !same) return { ok: false, message: withdrawalDepositMessage(missing) };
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
    if (error instanceof Error && error.message === "Supabase HTTP 412") return { ok: false, message: "Para tu primer retiro necesitás una carga aprobada." };
    if (error instanceof Error && error.message.startsWith("Supabase")) await reportWalletMismatch(account.casino.id, account.session.profile.id);
    if (error instanceof Error && !error.message.startsWith("Supabase")) return { ok: false, message: error.message };
    return { ok: false, message: "No se pudo enviar el retiro. Revisá el monto y los datos de pago." };
  }
}

export async function loadHouseWithdrawalQueue(filter: WithdrawalQueueFilter, query: string, page: number) {
  const pageSize = 20;
  if (!["unpaid", "accepted", "rejected", "all"].includes(filter) || typeof query !== "string" ||
    !Number.isSafeInteger(page) || page < 0 || page * pageSize > 2147483647) return null;
  const account = await operationsAccount();
  if (!account) return null;
  const rows = await supabaseRequest<WithdrawalQueueItem[]>("/rest/v1/rpc/list_house_withdrawals", account.session.auth, {
    target_casino: account.casino.id, state_filter: filter, search_term: query.trim().slice(0, 100), row_offset: page * pageSize,
  });
  return { rows: rows.slice(0, pageSize), hasMore: rows.length > pageSize };
}

export async function loadHouseWithdrawalDetail(id: string) {
  const account = await operationsAccount();
  if (!account || typeof id !== "string" || !uuid.test(id)) return null;
  type Row = Omit<WithdrawalQueueItem, "player_name" | "player_ci"> & WithdrawalPayoutData & {
    player_id: string; reviewed_at: string | null; reason: string;
  };
  const fields = "id,player_id,status,requested_cents,created_at,payout_method,destination,holder_name,bank_name,account_number,payout_identity,reviewed_at,reason";
  const filters = `casino_id=eq.${account.casino.id}&id=eq.${id}&limit=1`;
  const [row] = await supabaseRequest<Row[]>(
    `/rest/v1/withdrawal_requests?select=${fields},request_number&${filters}`, account.session.auth,
  ).catch((error: unknown) => {
    if (!(error instanceof Error) || error.message !== "Supabase HTTP 400") throw error;
    return supabaseRequest<Row[]>(`/rest/v1/withdrawal_requests?select=${fields}&${filters}`, account.session.auth);
  });
  if (!row) return null;
  const [player] = await supabaseRequest<{ display_name: string | null; identity_number: string | null }[]>(
    `/rest/v1/profiles?select=display_name,identity_number&casino_id=eq.${account.casino.id}&id=eq.${row.player_id}&role=eq.player&limit=1`,
    account.session.auth,
  );
  await recordHousePanelAccess(account.casino.id, account.session.profile.id, "withdrawal_opened", row.player_id);
  return {
    ...row, player_name: player?.display_name ?? null, player_ci: player?.identity_number ?? null,
    canReview: account.casino.status === "active",
  };
}

export async function reviewWithdrawal(id: string, decision: "accepted" | "rejected", explanation = "") {
  flushTelegramSoon();
  if (typeof id !== "string" || !uuid.test(id) || (decision !== "accepted" && decision !== "rejected")) {
    return { ok: false, message: "No se pudo actualizar el retiro." };
  }
  const reason = typeof explanation === "string" ? explanation.trim() : "";
  if (decision === "rejected" && (reason.length < 1 || reason.length > 1000)) {
    return { ok: false, message: "Ingresá un motivo de rechazo de hasta 1.000 caracteres." };
  }
  const account = await operationsAccount();
  if (account?.casino.status !== "active") return { ok: false, message: "No se pudo actualizar el retiro." };
  try {
    const target = { target_casino: account.casino.id, target_id: id, actor_id: account.session.profile.id };
    if (decision === "accepted") {
      await supabaseRequest("/rest/v1/rpc/review_player_withdrawal", "service", { ...target, decision });
    } else {
      await supabaseRequest("/rest/v1/rpc/reject_player_withdrawal", "service", { ...target, explanation: reason });
    }
    revalidatePath(`/s/admin/${account.casino.slug}/retiros`);
    revalidatePath(`/s/casa/${account.casino.slug}`, "layout");
    const message = decision === "accepted"
      ? "Pago confirmado."
      : "Retiro rechazado. Las fichas reservadas se devolvieron al saldo.";
    return { ok: true, message };
  } catch {
    if (decision === "accepted") {
      const [row] = await supabaseRequest<{ player_id: string }[]>(
        `/rest/v1/withdrawal_requests?select=player_id&casino_id=eq.${account.casino.id}&id=eq.${id}`, "service",
      ).catch(() => []);
      if (row) await reportWalletMismatch(account.casino.id, row.player_id);
    }
    const message = decision === "accepted"
      ? "No se pudo confirmar el pago."
      : "No se pudo rechazar el retiro.";
    return { ok: false, message };
  }
}

export async function openDepositReceipt(id: string) {
  const account = await operationsAccount();
  if (!account || !uuid.test(id)) return null;
  const [row] = await supabaseRequest<{ receipt_path: string; player_id: string }[]>(
    `/rest/v1/deposit_requests?select=receipt_path,player_id&id=eq.${id}&casino_id=eq.${account.casino.id}`, account.session.auth,
  );
  if (!row?.receipt_path.startsWith(`${account.casino.id}/${row.player_id}/deposits/`)) return null;
  const [url] = await Promise.all([
    signedHouseDocument(row.receipt_path),
    recordHousePanelAccess(account.casino.id, account.session.profile.id, "receipt_opened", row.player_id),
  ]);
  return url;
}

export async function resolveDeposit(id: string, decision: "reviewing" | "accepted" | "rejected", reason = "") {
  flushTelegramSoon();
  const account = await operationsAccount();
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

function refreshBonuses(slug: string) {
  revalidatePath(`/s/admin/${slug}/bonos`);
  revalidatePath(`/s/casa/${slug}/bonos`);
  revalidatePath(`/s/casa/${slug}/cargar`);
}

export async function saveDepositBonus(form: FormData, id?: string) {
  const account = await adminAccount();
  if (account?.casino.status !== "active" || (id !== undefined && !uuid.test(id))) return "No tenés acceso a este bono.";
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
    if (!name || name.length > 70 || !["fixed", "percentage"].includes(kind)
      || (kind === "percentage" && amount > 10000) || (maximum !== null && maximum < minimum)
      || cap > 100000000 || (starts && !date.test(starts)) || (ends && !date.test(ends))
      || (starts && ends && starts >= ends)) return "Revisá los importes y la vigencia del bono.";
    const rules = {
      name, kind, amount, minimum_cents: minimum, maximum_cents: maximum, cap_cents: cap,
      starts_at: starts ? `${starts}:00-03:00` : null,
      ends_at: ends ? `${ends}:00-03:00` : null,
    };
    if (id) {
      const [saved] = await supabaseRequest<{ id: string }[]>(
        `/rest/v1/deposit_bonuses?id=eq.${id}&casino_id=eq.${account.casino.id}&deleted_at=is.null&select=id`,
        account.session.auth, rules, "PATCH", { Prefer: "return=representation" },
      );
      if (!saved) return "El bono ya no está disponible.";
    } else {
      await supabaseRequest("/rest/v1/deposit_bonuses", account.session.auth, {
        casino_id: account.casino.id, ...rules, enabled: form.get("enabled") === "on",
      });
    }
    refreshBonuses(account.casino.slug);
    return "Bono guardado.";
  } catch {
    return "No se pudo guardar el bono. Revisá los montos y las fechas.";
  }
}

export async function changeDepositBonusStatus(id: string, action: "activate" | "deactivate" | "delete") {
  const account = await adminAccount();
  if (account?.casino.status !== "active" || !uuid.test(id) || !["activate", "deactivate", "delete"].includes(action)) {
    return { ok: false, message: "No tenés acceso a este bono." };
  }
  try {
    const [saved] = await supabaseRequest<{ id: string }[]>(
      `/rest/v1/deposit_bonuses?id=eq.${id}&casino_id=eq.${account.casino.id}&deleted_at=is.null&select=id`,
      account.session.auth, action === "delete" ? { enabled: false, deleted_at: new Date().toISOString() } : { enabled: action === "activate" },
      "PATCH", { Prefer: "return=representation" },
    );
    if (!saved) return { ok: false, message: "El bono ya no está disponible." };
    refreshBonuses(account.casino.slug);
    return { ok: true, message: action === "delete" ? "Bono eliminado." : action === "activate" ? "Bono activado." : "Bono desactivado." };
  } catch {
    return { ok: false, message: "No se pudo actualizar el bono." };
  }
}

export async function saveWelcomeBonus(form: FormData): Promise<string> {
  const account = await adminAccount();
  if (!account || account.casino.status !== "active") return "No autorizado.";
  try {
    const amount = parseDepositAmount(String(form.get("amount") ?? ""));
    const maxWager = parseDepositAmount(String(form.get("maxWager") ?? ""));
    const rollover = Number(form.get("rollover"));
    const maxCredit = Number(form.get("maxCredit"));
    const days = Number(form.get("days"));
    if (amount > 100000000 || maxWager > 100000000 || !Number.isInteger(rollover) || rollover < 1 || rollover > 1000 ||
      !Number.isInteger(maxCredit) || maxCredit < 1 || maxCredit > 100 ||
      !Number.isInteger(days) || days < 1 || days > 365) return "Revisá los valores del bono.";
    const saved = await supabaseRequest<boolean>("/rest/v1/rpc/save_welcome_bonus_rules", account.session.auth, {
      target_casino: account.casino.id, is_enabled: form.has("enabled"), amount, rollover, max_credit: maxCredit, days, max_wager: maxWager,
    });
    if (!saved) return "No se pudo guardar el bono.";
    revalidatePath(`/s/admin/${account.casino.slug}/bonos`);
    return "Bono de bienvenida guardado.";
  } catch {
    return "No se pudo guardar el bono de bienvenida.";
  }
}
