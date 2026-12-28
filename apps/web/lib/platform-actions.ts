"use server";

import { createHash } from "node:crypto";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { catalog } from "./game-library";
import { cashierAuthEmail, readCashierAccess } from "./cashier-auth";
import { isSlug, resolveHost } from "./tenant";
import { housePasswordUserPath, passwordAccountName, passwordChangeError } from "./house-passwords";
import { recordHousePanelAccess } from "./house-panel-activity";
import { isReferralCode, linkMessages, normalizeReferralCode, type LinkResult } from "./referrals";
import { playerPortalRestrictions, trustedPlayerIp } from "./player-restrictions";
import { adminSession, cashierSession, casinoBySlug, homeSession, housePlayers, operationsSession, type Casino } from "./platform";
import { sessionCookie, sessionCookieOptions, sessionValues, supabaseConfigured, supabaseRequest, tokenHints, type Session } from "./supabase";

type ActionResult = { message: string; ok: boolean; next?: string };
type PasswordSession = Session & { user: { id: string } };

async function ensurePlayerProfile(userId: string | null, casinoId: string) {
  return supabaseRequest<boolean>("/rest/v1/rpc/ensure_ci_player_profile", "service", {
    target_user: userId, target_casino: casinoId,
  });
}

function signInWithPassword(email: string, password: string) {
  return supabaseRequest<PasswordSession>("/auth/v1/token?grant_type=password", "public", { email, password });
}

// A player keeps one session: signing in closes the others, on any device.
// Admins, cashiers and superadmins keep theirs.
async function keepOnlyThisPlayerSession(casinoId: string, session: PasswordSession) {
  const { sessionId } = tokenHints(session.access_token);
  if (!sessionId) return false;
  try {
    // Close the other sessions first, so the devices that get the broadcast
    // are already signed out when they reload.
    await supabaseRequest("/auth/v1/logout?scope=others", { token: session.access_token }, {});
    await supabaseRequest("/rest/v1/rpc/claim_player_session", "service", {
      target_casino: casinoId, target_player: session.user.id, target_session: sessionId,
    });
    return true;
  } catch {
    return false;
  }
}

async function storeSession(session: Session, host: string) {
  const jar = await cookies();
  const options = sessionCookieOptions(host);
  for (const [key, value] of Object.entries(sessionValues(session))) jar.set(key, value, options);
}

async function authenticateHousePanel(casino: Casino, email: string, password: string, host: string): Promise<ActionResult> {
  // Keep real administrator credentials usable when a house assigned the same identifier to a cashier.
  const session = await signInWithPassword(email, password).catch((error: unknown) => {
    if (error instanceof Error && /^Supabase HTTP (400|401|403|422)$/.test(error.message)) return null;
    throw error;
  });
  if (session) {
    const auth = { token: session.access_token };
    const [profile] = await supabaseRequest<{ role: string; casino_id: string | null }[]>(
      `/rest/v1/profiles?select=role,casino_id&id=eq.${session.user.id}`, auth,
    );
    if (profile?.role === "superadmin" || (profile?.role === "casino_admin" && profile.casino_id === casino.id)) {
      await storeSession(session, host);
      await recordHousePanelAccess(casino.id, session.user.id, "signed_in");
      return { ok: true, message: "", next: "/" };
    }
    await supabaseRequest("/auth/v1/logout?scope=local", auth, {}).catch(() => {});
  }
  if (casino.status !== "active") return { ok: false, message: "Esta casa no está disponible." };

  const cashier = await signInWithPassword(cashierAuthEmail(casino.id, email), password);
  const auth = { token: cashier.access_token };
  if (!await readCashierAccess(casino.id, auth, true)) {
    await supabaseRequest("/auth/v1/logout?scope=local", auth, {}).catch(() => {});
    return { ok: false, message: "La cuenta no tiene acceso activo a esta casa." };
  }
  await storeSession(cashier, host);
  await recordHousePanelAccess(casino.id, cashier.user.id, "signed_in");
  return { ok: true, message: "", next: "/" };
}

export async function authenticate(form: FormData): Promise<ActionResult> {
  if (!supabaseConfigured()) return { ok: false, message: "El acceso todavía no está configurado." };
  const request = await headers();
  const surface = request.get("x-homebet-surface");
  const slug = request.get("x-homebet-slug") ?? "";
  const isPlayer = surface === "casa";
  const identifier = String(form.get(isPlayer ? "ci" : "email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const register = form.get("mode") === "register";
  const validIdentifier = isPlayer ? /^[0-9]{5,15}$/.test(identifier)
    : identifier.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier);
  if (!validIdentifier || password.length < 8 || password.length > 72)
    return { ok: false, message: isPlayer
      ? "Ingresá tu número de CI sin puntos y una contraseña de 8 a 72 caracteres."
      : "Ingresá un correo válido y una contraseña de 8 a 72 caracteres." };

  try {
    const casino = surface === "admin" || isPlayer ? await casinoBySlug(slug) : null;
    if ((surface === "admin" && !casino) || (isPlayer && casino?.status !== "active"))
      return { ok: false, message: "Esta casa no está disponible." };
    const ip = isPlayer ? trustedPlayerIp(request) : null;

    // Auth accepts email/password. Use a stable internal identifier scoped to the house.
    let email = identifier;
    if (isPlayer && casino) email = `${createHash("sha256").update(`${casino.id}:${identifier}`).digest("hex")}@players.homebet.example`;

    if (register) {
      if (!isPlayer || !casino || password !== form.get("confirmation"))
        return { ok: false, message: "Revisá la confirmación de la contraseña." };
      if (ip && (await playerPortalRestrictions(casino.id, null, ip)).ip_blocked)
        return { ok: false, message: "Esta conexión está bloqueada en la casa." };
      const name = String(form.get("name") ?? "").trim();
      if (name.length < 2 || name.length > 80) return { ok: false, message: "Ingresá tu nombre." };
      const referral = normalizeReferralCode(String(form.get("referral") ?? ""));
      if (referral) {
        if (!isReferralCode(referral)) return { ok: false, message: "Revisá el código de recomendador: son 6 letras y números." };
        const status = await supabaseRequest<string>("/rest/v1/rpc/referral_code_status", "service", {
          target_casino: casino.id, entered_code: referral,
        });
        if (status !== "valid") return { ok: false, message: linkMessages[status === "disabled" ? "disabled" : "invalid"] };
      }

      try {
        // Check that the reconciliation function is available before writing to Auth.
        await ensurePlayerProfile(null, casino.id);
      } catch {
        return { ok: false, message: "El registro está temporalmente deshabilitado. Contactá al administrador de la casa." };
      }
      const user = await supabaseRequest<{ id?: string; user?: { id: string } }>("/auth/v1/admin/users", "service", {
        email, password, email_confirm: true,
        app_metadata: { player_casino_slug: slug },
        user_metadata: { display_name: name, identity_number: identifier },
      });
      const userId = user.id ?? user.user?.id;
      if (!userId || !await ensurePlayerProfile(userId, casino.id)) {
        return { ok: false, message: "No se pudo vincular la cuenta a esta casa. Probá ingresar con tu CI." };
      }
      if (referral) {
        const linked = await supabaseRequest<LinkResult>("/rest/v1/rpc/link_referral", "service", {
          target_casino: casino.id, target_player: userId, entered_code: referral,
        }).catch((): LinkResult => "denied");
        if (linked !== "linked") return { ok: true, message: "Cuenta creada. El código de recomendador no se pudo registrar: podés ponerlo al verificar tu cuenta." };
      }
      return { ok: true, message: "Cuenta creada. Ingresá con tu CI para enviar los datos de verificación." };
    }
    const host = request.get("host") ?? "";
    if (surface === "admin" && casino) return await authenticateHousePanel(casino, email, password, host);
    const session = await signInWithPassword(email, password);
    const profileForSession = () => supabaseRequest<{ role: string; casino_id: string | null }[]>(
      `/rest/v1/profiles?select=role,casino_id&id=eq.${session.user.id}`,
      { token: session.access_token },
    );
    let [profile] = await profileForSession();
    if (!profile && isPlayer && casino && await ensurePlayerProfile(session.user.id, casino.id)) {
      [profile] = await profileForSession();
    }
    const allowed = surface === "home" ? profile?.role === "superadmin"
      : surface === "casa" && profile?.role === "player" && profile.casino_id === casino?.id;
    if (!allowed) {
      await supabaseRequest("/auth/v1/logout?scope=local", { token: session.access_token }, {}).catch(() => {});
      return { ok: false, message: isPlayer && !profile
        ? "Tu cuenta está pendiente de verificación. Contactá al administrador de la casa."
        : "La cuenta no tiene acceso a esta dirección." };
    }
    if (isPlayer && casino) {
      const restrictions = await playerPortalRestrictions(casino.id, session.user.id, ip);
      if (restrictions.disabled || restrictions.permanently_blocked || restrictions.ip_blocked) {
        await supabaseRequest("/auth/v1/logout?scope=local", { token: session.access_token }, {}).catch(() => {});
        return { ok: false, message: restrictions.disabled
          ? "Esta cuenta está deshabilitada. Contactá con la administración de la casa."
          : "El acceso a esta casa está bloqueado. Contactá con la administración." };
      }
      if (ip) await supabaseRequest("/rest/v1/rpc/record_player_connection_ip", "service", {
        target_casino: casino.id, target_player: session.user.id, source_ip: ip,
      }).catch(() => {});
      if (!await keepOnlyThisPlayerSession(casino.id, session)) {
        await supabaseRequest("/auth/v1/logout?scope=local", { token: session.access_token }, {}).catch(() => {});
        return { ok: false, message: "No se pudo ingresar. Probá de nuevo." };
      }
    }
    await storeSession(session, host);
    if (isPlayer && casino) {
      await supabaseRequest("/rest/v1/rpc/record_player_ci", "service", {
        target_casino: casino.id, target_player: session.user.id, ci: identifier,
      }).catch(() => {});
    }
    return { ok: true, message: "", next: "/" };
  } catch {
    if (surface === "admin") return { ok: false, message: "No se pudo ingresar. Revisá tu correo de acceso y contraseña." };
    return { ok: false, message: isPlayer
      ? register ? "No se pudo crear la cuenta. Si ya te registraste, probá ingresar con tu CI."
        : "No se pudo ingresar. Revisá tu CI y contraseña."
      : "No se pudo completar el acceso. Verificá los datos y la confirmación de tu correo." };
  }
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(sessionCookie.access)?.value;
  if (token) {
    const request = await headers();
    const slug = request.get("x-homebet-slug");
    const account = slug && request.get("x-homebet-surface") === "admin"
      ? await adminSession(slug).catch(() => null) ?? await cashierSession(slug).catch(() => null)
      : null;
    await supabaseRequest("/auth/v1/logout?scope=local", { token }, {}).catch(() => {});
    if (account) await recordHousePanelAccess(account.casino.id, account.session.profile.id, "signed_out");
  }
  for (const key of Object.values(sessionCookie)) jar.delete(key);
}

export async function creditChips(form: FormData): Promise<ActionResult> {
  const request = await headers();
  const slug = request.get("x-homebet-slug") ?? "";
  if (request.get("x-homebet-surface") !== "admin" || !slug) return { ok: false, message: "Acceso denegado." };
  const account = await housePlayers(slug);
  const amount = String(form.get("amount") ?? "");
  const playerId = String(form.get("playerId") ?? "");
  const reference = String(form.get("reference") ?? "");
  if (!account || account.casino.status !== "active")
    return { ok: false, message: "Acceso denegado." };
  if (!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(amount) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reference) ||
    !account.players.some((player) => player.id === playerId))
    return { ok: false, message: "Revisá el jugador y la cantidad de fichas." };

  const [whole, fraction = ""] = amount.split(/[.,]/);
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents <= 0 || cents > 100000000) return { ok: false, message: "Ingresá entre 0,01 y 1.000.000 fichas." };
  try {
    await supabaseRequest("/rest/v1/rpc/credit_player_chips", "service", {
      target_casino: account.casino.id, target_player: playerId, actor_id: account.session.profile.id,
      cents, request_ref: reference,
    });
    return { ok: true, message: "Fichas acreditadas." };
  } catch (error) {
    if (error instanceof Error && error.message === "Supabase HTTP 422")
      return { ok: false, message: "La casa no tiene fichas suficientes para esta acreditación." };
    return { ok: false, message: "No se pudo confirmar la acreditación. Podés reintentar la misma operación." };
  }
}


export async function createCasino(form: FormData): Promise<ActionResult & { id?: string; slug?: string }> {
  const request = await headers();
  const session = await homeSession();
  if (request.get("x-homebet-surface") !== "home" || !session) return { ok: false, message: "Acceso denegado." };
  const name = String(form.get("name") ?? "").trim();
  const slug = String(form.get("slug") ?? "").trim().toLowerCase();
  if (name.length < 2 || name.length > 80 || !isSlug(slug) || slug === "nueva" || resolveHost(`${slug}.localhost`).kind !== "casa")
    return { ok: false, message: "Ingresá un nombre y un slug válido para la casa." };
  try {
    const [created] = await supabaseRequest<{ id: string }[]>(
      "/rest/v1/casinos?select=id", session.auth, { name, slug }, "POST", { Prefer: "return=representation" },
    );
    revalidatePath("/s/home/casas");
    return { ok: true, message: "Casa creada.", id: created?.id, slug };
  } catch {
    return { ok: false, message: "No se pudo crear la casa. Comprobá que el slug esté disponible." };
  }
}

/** Suspends or reactivates a house. Nothing is deleted: players, balances and history stay. */
export async function setCasinoStatus(form: FormData): Promise<ActionResult> {
  const request = await headers();
  const session = await homeSession();
  if (request.get("x-homebet-surface") !== "home" || !session) return { ok: false, message: "Acceso denegado." };
  const id = String(form.get("casino") ?? "");
  const status = String(form.get("status") ?? "");
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || (status !== "active" && status !== "suspended"))
    return { ok: false, message: "Revisá la casa y el estado." };
  try {
    const rows = await supabaseRequest<{ slug: string }[]>(
      `/rest/v1/casinos?id=eq.${id}&select=slug`, session.auth, { status }, "PATCH", { Prefer: "return=representation" },
    );
    if (!rows.length) return { ok: false, message: "La casa ya no está disponible." };
    revalidatePath("/s/home/casas", "layout");
    revalidatePath(`/s/casa/${rows[0].slug}`, "layout");
    revalidatePath(`/s/admin/${rows[0].slug}`, "layout");
    return { ok: true, message: status === "active" ? "Casa reactivada." : "Casa suspendida." };
  } catch {
    return { ok: false, message: "No se pudo cambiar el estado. Volvé a intentar." };
  }
}

export async function publishCatalog(form: FormData) {
  const request = await headers();
  const session = await homeSession();
  if (request.get("x-homebet-surface") !== "home" || !session || form.get("confirm") !== "yes") return;
  await supabaseRequest("/rest/v1/rpc/publish_builtin_catalog", session.auth, {
    definitions: catalog.filter((game) => game.status === "published").map(({ slug, name, version }) => ({ slug, name, version })),
  });
  revalidatePath("/s/home/catalogo");
}

export async function setHouseGame(form: FormData) {
  const request = await headers();
  const slug = request.get("x-homebet-slug") ?? "";
  if (request.get("x-homebet-surface") !== "admin" || !slug) return;
  const account = await adminSession(slug);
  if (account?.casino.status !== "active") return;
  await supabaseRequest("/rest/v1/rpc/set_house_game", account.session.auth, {
    target_casino: account.casino.id, target_game: String(form.get("game") ?? ""), target_enabled: form.get("enabled") === "true",
  });
  revalidatePath(`/s/admin/${slug}/juegos`);
  revalidatePath(`/s/casa/${slug}`, "layout");
}

export async function resetHouseUserPassword(form: FormData): Promise<ActionResult> {
  const request = await headers();
  const slug = request.get("x-homebet-slug") ?? "";
  if (request.get("x-homebet-surface") !== "admin" || !slug) return { ok: false, message: "Acceso denegado." };
  const account = await operationsSession(slug);
  if (!account) return { ok: false, message: "Acceso denegado." };

  const userId = String(form.get("userId") ?? "");
  const password = String(form.get("password") ?? "");
  const confirmation = String(form.get("confirmation") ?? "");
  const problem = passwordChangeError(password, confirmation);
  const playerOnly = Boolean(account.cashier);
  const profilePath = housePasswordUserPath(account.casino.id, userId, playerOnly);
  if (!profilePath) return { ok: false, message: "Elegí un usuario de esta casa." };
  if (problem) return { ok: false, message: problem };

  try {
    // Read the target with the operator's house-scoped session before changing Auth credentials.
    const [profile] = await supabaseRequest<{ id: string; role: "player" | "casino_admin"; display_name: string | null }[]>(
      profilePath, account.session.auth,
    );
    if (!profile || (profile.role !== "player" && (playerOnly || profile.role !== "casino_admin")))
      return { ok: false, message: "Ese usuario no pertenece a esta casa." };

    await supabaseRequest(`/auth/v1/admin/users/${profile.id}`, "service", { password }, "PUT");
    await recordHousePanelAccess(account.casino.id, account.session.profile.id, "password_changed", profile.id);
    await supabaseRequest(`/auth/v1/admin/users/${profile.id}/logout`, "service", { scope: "global" }).catch(() => {});
    const name = passwordAccountName(profile);
    if (profile.id === account.session.profile.id)
      return { ok: true, message: "Tu contraseña quedó actualizada. Volvé a ingresar con la nueva." };
    return { ok: true, message: `Contraseña actualizada para ${name}. Tiene que volver a ingresar.` };
  } catch {
    return { ok: false, message: "No se pudo cambiar la contraseña. Volvé a intentar." };
  }
}

export async function assignHouseAdmin(form: FormData): Promise<ActionResult> {
  const request = await headers();
  const session = await homeSession();
  if (request.get("x-homebet-surface") !== "home" || !session)
    return { ok: false, message: "Acceso denegado." };

  const casinoId = String(form.get("casino") ?? "");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(casinoId) ||
    email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    (password && (password.length < 8 || password.length > 72)))
    return { ok: false, message: "Revisá la casa, el correo y la contraseña." };

  const assign = () => supabaseRequest<"assigned" | "user_not_found" | "house_not_found" | "role_conflict">(
    "/rest/v1/rpc/assign_house_admin", session.auth, { target_casino: casinoId, admin_email: email },
  );

  try {
    let result = await assign();
    if (result === "user_not_found" && password) {
      await supabaseRequest("/auth/v1/admin/users", "service", { email, password, email_confirm: true });
      result = await assign();
    }
    if (result === "assigned") {
      revalidatePath("/s/home/casas", "layout");
      return { ok: true, message: "Administrador asignado. Ya puede ingresar al panel de esta casa." };
    }
    if (result === "user_not_found")
      return { ok: false, message: "Ese correo todavía no tiene cuenta. Ingresá una contraseña inicial para crearla." };
    if (result === "role_conflict")
      return { ok: false, message: "La cuenta ya tiene otro rol o pertenece a otra casa. Usá otro correo." };
    return { ok: false, message: "La casa seleccionada ya no está disponible." };
  } catch {
    return { ok: false, message: "No se pudo asignar el administrador. Verificá el correo y volvé a intentar." };
  }
}
