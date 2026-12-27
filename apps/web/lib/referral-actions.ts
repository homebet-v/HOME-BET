"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { parseDepositAmount } from "./deposits";
import { adminSession, playerHouseSession } from "./platform";
import { isReferralCode, linkMessages, normalizeReferralCode, parseReward, type LinkResult } from "./referrals";
import { supabaseRequest } from "./supabase";

async function surfaceSlug(surface: "admin" | "casa") {
  const request = await headers();
  return request.get("x-homebet-surface") === surface ? request.get("x-homebet-slug") : null;
}

export async function applyReferralCode(form: FormData): Promise<{ ok: boolean; message: string }> {
  const slug = await surfaceSlug("casa");
  const account = slug ? await playerHouseSession(slug) : null;
  if (!account) return { ok: false, message: "Ingresá con tu cuenta para poner un código." };
  const code = normalizeReferralCode(String(form.get("referral") ?? ""));
  if (!isReferralCode(code)) return { ok: false, message: "Revisá el código: son 6 letras y números." };
  try {
    const result = await supabaseRequest<LinkResult>("/rest/v1/rpc/link_referral", "service", {
      target_casino: account.casino.id, target_player: account.session.profile.id, entered_code: code,
    });
    if (result === "linked") revalidatePath(`/s/casa/${account.casino.slug}`, "layout");
    return { ok: result === "linked", message: linkMessages[result] ?? linkMessages.denied };
  } catch {
    return { ok: false, message: linkMessages.denied };
  }
}

export async function saveReferralRules(form: FormData): Promise<string> {
  const slug = await surfaceSlug("admin");
  const account = slug ? await adminSession(slug) : null;
  if (!account || account.casino.status !== "active") return "No autorizado.";
  try {
    const referrer = parseReward(String(form.get("referrerMode")), String(form.get("referrerValue") ?? ""), String(form.get("referrerCap") ?? ""));
    const referred = parseReward(String(form.get("referredMode")), String(form.get("referredValue") ?? ""), String(form.get("referredCap") ?? ""));
    const minimum = parseDepositAmount(String(form.get("minDeposit") ?? ""));
    const days = Number(form.get("days"));
    const limitText = String(form.get("monthlyLimit") ?? "").trim();
    const monthlyLimit = limitText === "" || limitText === "0" ? null : Number(limitText);
    if (!Number.isInteger(days) || days < 1 || days > 365) return "El plazo va de 1 a 365 días.";
    if (monthlyLimit !== null && (!Number.isInteger(monthlyLimit) || monthlyLimit < 1 || monthlyLimit > 1000)) return "El tope mensual va de 1 a 1000, o vacío para no limitar.";
    if (referrer.value === 0 && referred.value === 0) return "Configurá al menos un premio.";
    const saved = await supabaseRequest<boolean>("/rest/v1/rpc/save_referral_rules", account.session.auth, {
      target_casino: account.casino.id, is_enabled: form.has("enabled"), min_deposit: minimum, days, month_limit: monthlyLimit,
      referrer_kind: referrer.mode, referrer_amount: referrer.value, referrer_cap: referrer.capCents,
      referred_kind: referred.mode, referred_amount: referred.value, referred_cap: referred.capCents,
    });
    if (!saved) return "Revisá los valores de los recomendados.";
    revalidatePath(`/s/admin/${account.casino.slug}/bonos`);
    return "Recomendados guardados.";
  } catch (error) {
    return error instanceof Error && !error.message.startsWith("Supabase HTTP") ? error.message : "No se pudieron guardar los recomendados.";
  }
}
