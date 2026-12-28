import "server-only";

import { houseChipStatus } from "./house-chips";
import type { Casino, HomeChipAccount } from "./platform";
import { supabaseRequest } from "./supabase";
import { surfaceOrigin } from "./tenant";

type Auth = { token: string };
export type HomeCasinoRow = {
  id: string; slug: string; name: string; status: Casino["status"]; createdAt: string;
  casa: string; panel: string; casaUrl: string; panelUrl: string; games: number;
  availableCents: number; assignedCents: number; playerCents: number; creditedCents: number; netPlayCents: number;
  chipStatus: ReturnType<typeof houseChipStatus>;
};
export type HomeCasinoAdmin = { id: string; email: string; since: string };

const hostOf = (origin: string) => origin.replace(/^https?:\/\//, "");

/** Every house with its domains, chip account and the number of games it has switched on. */
export async function homeCasinoRows(auth: Auth): Promise<HomeCasinoRow[]> {
  const [houses, accounts, games] = await Promise.all([
    supabaseRequest<(Casino & { created_at: string })[]>("/rest/v1/casinos?select=id,slug,name,status,created_at&order=name", auth),
    supabaseRequest<HomeChipAccount[]>("/rest/v1/rpc/home_chip_accounts", auth, {}),
    supabaseRequest<{ casino_id: string }[]>(
      "/rest/v1/casino_games?select=casino_id,games!inner(status)&enabled=eq.true&games.status=eq.published&limit=100000", auth,
    ),
  ]);
  const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN;
  const account = new Map(accounts.map(item => [item.casino_id, item]));
  const active = new Map<string, number>();
  for (const row of games) active.set(row.casino_id, (active.get(row.casino_id) ?? 0) + 1);
  return houses.map(house => {
    const chips = account.get(house.id);
    const casaUrl = surfaceOrigin("casa", house.slug, root);
    const panelUrl = surfaceOrigin("admin", house.slug, root);
    const row = {
      id: house.id, slug: house.slug, name: house.name, status: house.status, createdAt: house.created_at,
      casa: hostOf(casaUrl), panel: hostOf(panelUrl), casaUrl, panelUrl,
      games: active.get(house.id) ?? 0,
      availableCents: chips?.available_cents ?? 0, assignedCents: chips?.assigned_cents ?? 0,
      playerCents: chips?.player_balance_cents ?? 0, creditedCents: chips?.credited_cents ?? 0, netPlayCents: chips?.net_play_cents ?? 0,
    };
    return { ...row, chipStatus: houseChipStatus(row.status, row.availableCents) };
  });
}

/** The house's panel administrators. Emails live in Auth, so this runs on the server with the service key. */
export async function homeCasinoAdmins(casinoId: string): Promise<HomeCasinoAdmin[]> {
  const profiles = await supabaseRequest<{ id: string; created_at: string }[]>(
    `/rest/v1/profiles?select=id,created_at&role=eq.casino_admin&casino_id=eq.${casinoId}&order=created_at&limit=50`, "service",
  );
  return Promise.all(profiles.map(async profile => {
    const user = await supabaseRequest<{ email?: string }>(`/auth/v1/admin/users/${profile.id}`, "service").catch(() => null);
    return { id: profile.id, email: user?.email ?? "Correo no disponible", since: profile.created_at };
  }));
}
