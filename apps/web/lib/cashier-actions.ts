"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { cashierAuthEmail } from "./cashier-auth";
import { cashierModes, type Cashier } from "./cashiers";
import { passwordChangeError } from "./house-passwords";
import { adminSession } from "./platform";
import { supabaseRequest } from "./supabase";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const positive = /^[1-9][0-9]{0,11}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const denied = { ok: false, message: "La casa no está disponible o no tenés permiso." };
const passwordField = (form: FormData) => String(form.get("password") ?? "");

async function cashierManager() {
  const request = await headers();
  const slug = request.get("x-homebet-slug");
  if (!slug || request.get("x-homebet-surface") !== "admin") return null;
  const account = await adminSession(slug);
  return account?.casino.status === "active" ? account : null;
}

function refreshCashiers(slug: string) {
  revalidatePath(`/s/admin/${slug}/admin/cajeros`);
}

async function findCashier(account: NonNullable<Awaited<ReturnType<typeof cashierManager>>>, id: string) {
  if (!uuid.test(id)) return null;
  const [cashier] = await supabaseRequest<Pick<Cashier, "id" | "email" | "auth_user_id">[]>(
    `/rest/v1/cashier_plans?select=id,email,auth_user_id&id=eq.${id}&casino_id=eq.${account.casino.id}`,
    account.session.auth,
  );
  return cashier ?? null;
}

export async function saveCashierAccess(form: FormData): Promise<{ ok: boolean; message: string; id?: string }> {
  const account = await cashierManager();
  if (!account) return denied;
  const password = passwordField(form);
  const problem = passwordChangeError(password, String(form.get("confirmation") ?? ""));
  if (problem) return { ok: false, message: problem };
  const id = String(form.get("cashierId") ?? "");
  let pendingId: string | null = null;

  try {
    const actor = account.session.profile.id;
    if (id) {
      const cashier = await findCashier(account, id);
      if (!cashier) return { ok: false, message: "El cajero no pertenece a esta casa." };
      if (cashier.auth_user_id) {
        await supabaseRequest(`/auth/v1/admin/users/${cashier.auth_user_id}`, "service", {
          password,
          app_metadata: { cashier_plan_id: id, cashier_access_actor: actor, cashier_password_change: randomUUID() },
        }, "PUT");
        refreshCashiers(account.casino.slug);
        return { ok: true, message: "Contraseña actualizada. El cajero tiene que volver a ingresar.", id };
      }
      pendingId = id;
      await provisionCashier(account.casino.id, cashier.email, password, pendingId, actor);
    } else {
      const name = String(form.get("name") ?? "").trim();
      const email = String(form.get("email") ?? "").trim().toLowerCase();
      const mode = String(form.get("mode") ?? "");
      const phone = String(form.get("phone") ?? "").trim();
      const business = String(form.get("business") ?? "").trim();
      const agreement = String(form.get("agreement") ?? "").trim();
      const limit = String(form.get("limit") ?? "");
      const price = String(form.get("price") ?? "");
      if (!name || name.length > 80 || email.length > 254 || !emailPattern.test(email) || !Object.hasOwn(cashierModes, mode)
        || phone.length > 32 || (mode !== "internal" && !positive.test(limit))
        || (mode === "affiliate" && (!business || business.length > 60 || agreement.length > 120 || (price && !positive.test(price))))) {
        return { ok: false, message: "Revisá el perfil, el correo de acceso y los límites." };
      }
      pendingId = await supabaseRequest<string | null>("/rest/v1/rpc/prepare_cashier_access", account.session.auth, {
        target_casino: account.casino.id,
        plan: { name, email, mode, phone: phone || null, chip_limit: mode === "internal" ? null : limit, business_name: mode === "affiliate" ? business : null,
          agreement: mode === "affiliate" ? agreement || null : null, access_price_pyg: mode === "affiliate" ? price || null : null },
      });
      if (!pendingId) {
        return { ok: false, message: "Ese correo de acceso ya está registrado en esta casa. Abrí el perfil existente." };
      }
      await provisionCashier(account.casino.id, email, password, pendingId, actor);
    }
    refreshCashiers(account.casino.slug);
    return { ok: true, message: "Cuenta activa. Ya podés entregarle los datos de acceso al cajero.", id: pendingId ?? undefined };
  } catch {
    if (pendingId) {
      const cashier = await findCashier(account, pendingId).catch(() => null);
      refreshCashiers(account.casino.slug);
      if (cashier?.auth_user_id) return { ok: true, message: "La cuenta está activa.", id: pendingId };
      return { ok: false, message: "El perfil se guardó. Volvé a definir la contraseña desde su ficha para habilitar el acceso.", id: pendingId };
    }
    return { ok: false, message: "No se pudo guardar el acceso. Volvé a intentar." };
  }
}

async function provisionCashier(casinoId: string, email: string, password: string, id: string, actor: string) {
  await supabaseRequest("/auth/v1/admin/users", "service", {
    email: cashierAuthEmail(casinoId, email), password, email_confirm: true,
    app_metadata: { cashier_plan_id: id, cashier_access_actor: actor },
  });
}

export async function setCashierSuspension(id: string, suspend: boolean) {
  const account = await cashierManager();
  if (!account || !uuid.test(id) || typeof suspend !== "boolean") return denied;
  try {
    const changed = await supabaseRequest<boolean>("/rest/v1/rpc/set_cashier_suspension", account.session.auth, {
      target_casino: account.casino.id, target_cashier: id, suspend,
    });
    refreshCashiers(account.casino.slug);
    if (!changed) return { ok: false, message: "El estado ya cambió o el cajero todavía no tiene acceso." };
    return { ok: true, message: suspend ? "Acceso suspendido." : "Acceso reactivado." };
  } catch {
    return { ok: false, message: "No se pudo cambiar el estado. Volvé a intentar." };
  }
}
