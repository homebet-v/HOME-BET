"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { AvailableCashback, PlayerCashbackPeriod } from "./cashback";
import { parseDepositAmount } from "./deposits";
import { formatChips } from "./house-chips";
import { adminSession, operationsSession, playerHouseSession } from "./platform";
import { supabaseRequest } from "./supabase";

const dateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?$/;
const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function cashbackSlug(surface: "admin" | "casa") {
  const request = await headers();
  return request.get("x-homebet-surface") === surface ? request.get("x-homebet-slug") : null;
}

export async function loadAdminPlayerCashback(playerId: string, date: string, page: number) {
  const pageSize = 10;
  const offset = page * pageSize;
  if (typeof playerId !== "string" || !uuid.test(playerId) || typeof date !== "string" ||
      (date !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(date)) ||
      !Number.isSafeInteger(page) || page < 0 || offset > 2147483647) return null;

  const slug = await cashbackSlug("admin");
  const account = slug ? await operationsSession(slug) : null;
  if (!account) return null;
  const rows = await supabaseRequest<PlayerCashbackPeriod[]>("/rest/v1/rpc/house_player_cashback_history", account.session.auth, {
    target_casino: account.casino.id, target_player: playerId, target_date: date || null, row_offset: offset,
  });
  return { rows: rows.slice(0, pageSize), hasMore: rows.length > pageSize };
}

export async function saveCashbackRules(form: FormData) {
  const slug = await cashbackSlug("admin");
  const account = slug ? await adminSession(slug) : null;
  if (account?.casino.status !== "active") return { ok: false, message: "No tenés acceso para configurar el cashback." };

  const cadence = form.get("cadence");
  const starts = String(form.get("starts") ?? "");
  const ends = String(form.get("ends") ?? "");
  const release = String(form.get("release") ?? "");
  if ((cadence !== "weekly" && cadence !== "monthly") || !dateTime.test(starts) ||
      (ends && (!dateTime.test(ends) || ends <= starts)) || !time.test(release)) {
    return { ok: false, message: "Revisá el período, las fechas y la hora para reclamar." };
  }
  const minimum = String(form.get("minimum") ?? "").trim();
  let rate: number;
  let minimumCents: number | null = null;
  try {
    rate = parseDepositAmount(String(form.get("rate") ?? ""));
    if (form.has("requireMinimum")) {
      minimumCents = /^0+(?:[.,]0{1,2})?$/.test(minimum) ? 0 : parseDepositAmount(minimum);
    }
  } catch {
    return { ok: false, message: "Ingresá un porcentaje y un mínimo válidos." };
  }
  if (rate > 10000 || (minimumCents !== null && minimumCents > 10000000)) {
    return { ok: false, message: "El porcentaje admite hasta 100% y el mínimo hasta 100.000 fichas." };
  }

  try {
    await supabaseRequest<string>("/rest/v1/rpc/save_cashback_rules", account.session.auth, {
      target_casino: account.casino.id, is_enabled: form.has("enabled"), frequency: cadence,
      percentage_bps: rate, minimum_cents: minimumCents, start_local: starts, end_local: ends || null,
      release_local: release,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "Supabase HTTP 400") {
      return { ok: false, message: "Revisá las fechas. El cierre debe ser posterior a la entrada en vigencia." };
    }
    return { ok: false, message: "No se pudo guardar la configuración de cashback." };
  }
  revalidatePath(`/s/admin/${account.casino.slug}/cashback`);
  return { ok: true, message: "Configuración guardada." };
}

async function cashbackPlayer() {
  const slug = await cashbackSlug("casa");
  const account = slug ? await playerHouseSession(slug) : null;
  return account?.session.profile.verified_at ? account : null;
}

export async function loadAvailableCashback() {
  const account = await cashbackPlayer();
  if (!account) return [];
  return supabaseRequest<AvailableCashback[]>("/rest/v1/rpc/available_cashback", "service", {
    target_casino: account.casino.id, target_player: account.session.profile.id,
  });
}

export async function claimPlayerCashback(ruleId: string, periodStart: string) {
  if (typeof ruleId !== "string" || !uuid.test(ruleId) || typeof periodStart !== "string" || !dateTime.test(periodStart)) {
    return { ok: false, message: "El período de cashback no es válido." };
  }
  const account = await cashbackPlayer();
  if (!account) return { ok: false, message: "Ingresá con tu cuenta verificada para reclamar el cashback." };
  try {
    const amount = await supabaseRequest<string | null>("/rest/v1/rpc/claim_cashback", "service", {
      target_casino: account.casino.id, target_player: account.session.profile.id,
      target_rule: ruleId, target_period: periodStart,
    });
    if (amount === null) return { ok: false, message: "Este cashback ya no está disponible." };
    revalidatePath(`/s/casa/${account.casino.slug}`, "layout");
    return { ok: true, message: `Se acreditaron ${formatChips(BigInt(amount))} fichas para jugar.` };
  } catch (error) {
    if (error instanceof Error && error.message === "Supabase HTTP 422") {
      return { ok: false, message: "La casa todavía no tiene fichas suficientes para acreditarte el cashback. Podés reclamarlo más tarde." };
    }
    return { ok: false, message: "No pudimos confirmar el cashback. Volvé a intentar." };
  }
}
