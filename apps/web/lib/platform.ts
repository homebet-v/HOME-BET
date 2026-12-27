import type { WelcomeWallet } from "./welcome-bonus";
import type { LedgerKind } from "./wallet";
import { catalog } from "./game-library";
import { cache } from "react";
import { createHash } from "node:crypto";
import { cookies, headers } from "next/headers";
import { sessionCookie, supabaseConfigured, supabaseRequest, tokenHints } from "./supabase";
import { supportHeader } from "./support-path";
import { playerPortalRestrictions, trustedPlayerIp } from "./player-restrictions";
import { readCashierAccess } from "./cashier-auth";

export type Casino = { id: string; slug: string; name: string; status: "active" | "suspended" };
export type Profile = {
  id: string; casino_id: string | null; role: "player" | "casino_admin" | "superadmin" | "cashier";
  display_name: string | null; identity_number: string | null; created_at: string; verified_at: string | null;
};
type Entry = { id: string; amount_cents: number; kind: LedgerKind; created_at: string };

export const casinoBySlug = cache(async (slug: string) => {
  if (!supabaseConfigured()) return null;
  const query = new URLSearchParams({ select: "id,slug,name,status", slug: `eq.${slug}`, limit: "1" });
  const [casino] = await supabaseRequest<Casino[]>(`/rest/v1/casinos?${query}`, "service");
  return casino ?? null;
});

// A short-lived hint lets slot reads overlap live authentication. It never
// authorizes a round. Only store a fingerprint of the cookie.
const recentPlayers = new Map<string, { id: string; expires: number }>();
const sessionToken = cache(async () => (await cookies()).get(sessionCookie.access)?.value);
const tokenFingerprint = (token: string) => createHash("sha256").update(token).digest("hex");

export async function recentPlayerId() {
  const token = await sessionToken();
  const hint = token && recentPlayers.get(tokenFingerprint(token));
  return hint && hint.expires > Date.now() ? hint.id : null;
}

export const authenticatedUser = cache(async () => {
  const token = await sessionToken();
  if (!token || !supabaseConfigured()) return null;
  const auth = { token };
  let user: { id: string; app_metadata?: { cashier_plan_id?: string } };
  try {
    user = await supabaseRequest<typeof user>("/auth/v1/user", auth);
  } catch (error) {
    if (error instanceof Error && /^Supabase HTTP 40[13]$/.test(error.message)) return null;
    throw error;
  }
  const key = tokenFingerprint(token);
  recentPlayers.delete(key);
  if (recentPlayers.size >= 512) recentPlayers.delete(recentPlayers.keys().next().value!);
  recentPlayers.set(key, { id: user.id, expires: Date.now() + 60_000 });
  return { auth, user };
});

function readProfile(id: string, auth: { token: string }) {
  return supabaseRequest<Profile[]>(
    `/rest/v1/profiles?select=id,casino_id,role,display_name,identity_number,created_at,verified_at&id=eq.${id}`, auth,
  );
}

export const platformSession = cache(async () => {
  const token = await sessionToken();
  if (!token) return null;

  // The token payload is only a lookup hint. Supabase still verifies the
  // session, the query uses its RLS, and the returned identity must match.
  const subject = tokenHints(token).subject;
  const identityPromise = authenticatedUser();
  const profilePromise = subject ? readProfile(subject, { token }).catch(() => null) : null;
  const identity = await identityPromise;
  if (!identity) return null;
  const { auth, user } = identity;
  const prefetched = subject === user.id ? await profilePromise : null;
  const [profile] = prefetched ?? await readProfile(user.id, auth);
  return profile?.id === user.id ? { auth, profile } : null;
});

export const playerHouseSession = cache(async (slug: string) => {
  // A support tab can coexist with a real player login in the same browser.
  const request = await headers();
  if (request.has(supportHeader)) return null;
  const [casino, session] = await Promise.all([casinoBySlug(slug), platformSession()]);
  if (casino?.status !== "active" || session?.profile.role !== "player" || session.profile.casino_id !== casino.id) return null;
  const restrictions = await playerPortalRestrictions(casino.id, session.profile.id, trustedPlayerIp(request));
  if (restrictions.disabled || restrictions.permanently_blocked || restrictions.ip_blocked) return null;
  return { casino, session, restrictions };
});

// Only players keep one session: signing in elsewhere closes the others. When
// the session cookie no longer opens the house, this tells whether a newer
// sign-in replaced it, so the page can say why the player was signed out.
export const playerSessionReplaced = cache(async (slug: string) => {
  const token = await sessionToken();
  if (!token || !supabaseConfigured()) return false;
  const { subject, sessionId } = tokenHints(token);
  const casino = subject && sessionId ? await casinoBySlug(slug) : null;
  if (!casino) return false;
  return supabaseRequest<boolean>("/rest/v1/rpc/player_session_replaced", "service", {
    target_casino: casino.id, target_player: subject, target_session: sessionId,
  }).catch(() => false);
});

export const playerAccount = cache(async (slug: string) => {
  const account = await playerHouseSession(slug);
  if (!account?.session.profile.verified_at) return null;
  const [wallet] = await supabaseRequest<WelcomeWallet[]>(
    "/rest/v1/rpc/refresh_welcome_wallet", "service",
    { target_casino: account.casino.id, target_player: account.session.profile.id },
  );
  if (!wallet) return null;
  return { ...account, displayName: account.session.profile.display_name,
    balanceCents: wallet.total_cents, withdrawableCents: wallet.withdrawable_cents, welcomeBonus: wallet.welcome_bonus };
});

export async function housePlayers(slug: string) {
  const account = await operationsSession(slug);
  if (!account) return null;
  const { casino, session } = account;
  const players = await supabaseRequest<Profile[]>(
    `/rest/v1/profiles?select=id,casino_id,role,display_name,created_at,verified_at&casino_id=eq.${casino.id}&role=eq.player&order=created_at.desc&limit=100`,
    session.auth,
  );
  return { ...account, players };
}

export function playerLedger(casinoId: string, playerId: string, auth: { token: string } | "service") {
  return supabaseRequest<Entry[]>(
    `/rest/v1/ledger_entries?select=id,amount_cents,kind,created_at&casino_id=eq.${casinoId}&player_id=eq.${playerId}&order=created_at.desc,ledger_position.desc&limit=50`,
    auth,
  );
}

export const homeSession = cache(async () => {
  const session = await platformSession();
  return session?.profile.role === "superadmin" ? session : null;
});

export const adminSession = cache(async (slug: string) => {
  const [casino, session] = await Promise.all([casinoBySlug(slug), platformSession()]);
  return casino && session && (session.profile.role === "superadmin" ||
    (session.profile.role === "casino_admin" && session.profile.casino_id === casino.id))
    ? { casino, session }
    : null;
});

export const cashierSession = cache(async (slug: string) => {
  const [casino, identity] = await Promise.all([casinoBySlug(slug), authenticatedUser()]);
  if (casino?.status !== "active" || !identity?.user.app_metadata?.cashier_plan_id) return null;
  const cashier = await readCashierAccess(casino.id, identity.auth);
  return cashier ? { casino, cashier, session: { auth: identity.auth, profile: { id: identity.user.id } } } : null;
});

export const operationsSession = cache(async (slug: string) => {
  const admin = await adminSession(slug);
  if (admin) return { ...admin, cashier: null };
  const session = await platformSession();
  if (session?.profile.role !== "cashier") return null;
  const account = await cashierSession(slug);
  return account?.cashier.mode === "internal" ? account : null;
});

export async function homeCasinos() {
  const session = await homeSession();
  return session ? supabaseRequest<Casino[]>("/rest/v1/casinos?select=id,slug,name,status&order=name", session.auth) : [];
}

export async function houseGameSlugs(slug: string) {
  const casino = await casinoBySlug(slug);
  if (casino?.status !== "active") return [];
  const rows = await supabaseRequest<{ games: { slug: string } }[]>(
    `/rest/v1/casino_games?select=games!inner(slug)&enabled=eq.true&casino_id=eq.${casino.id}&games.status=eq.published&limit=1000`,
    "service",
  );
  return rows.map((row) => row.games.slug);
}

export async function publicHouseCatalog(slug: string) {
  const slugs = new Set(await houseGameSlugs(slug));
  return catalog.filter((game) => slugs.has(game.slug) && game.status === "published");
}

export async function publishedGames(access: { token: string }) {
  return supabaseRequest<{ id: string; slug: string; name: string }[]>(
    "/rest/v1/games?select=id,slug,name&status=eq.published&order=name&limit=1000", access,
  );
}

export type HomeChipAccount = {
  casino_id: string;
  casino_name: string;
  casino_slug: string;
  casino_status: Casino["status"];
  credited_cents: number;
  player_balance_cents: number;
  net_play_cents: number;
  available_cents: number;
  assigned_cents: number;
};

export async function homeChipAccounts() {
  const session = await homeSession();
  return session ? supabaseRequest<HomeChipAccount[]>("/rest/v1/rpc/home_chip_accounts", session.auth, {}) : null;
}

export async function houseChipBalance(slug: string) {
  const account = await operationsSession(slug);
  return account ? supabaseRequest<number | null>(
    "/rest/v1/rpc/house_chip_balance", account.session.auth, { target_casino: account.casino.id },
  ) : null;
}
