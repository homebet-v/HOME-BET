import "server-only";

import { supabaseRequest } from "./supabase";

export type CatalogState = "published" | "draft" | "retired" | null;
export type TallerGameState = { status: CatalogState; rtpBps: number; oddsVersion: number | null };
export type OddsVersion = { version: number; odds: Record<string, number>; rtpBps: number; note: string; createdAt: string; author: string | null };

type GameRow = { id: string; slug: string; status: Exclude<CatalogState, null> };
type OddsRow = { game_id: string; version: number; rtp_bps: number };

/** Catalog status and published odds of every game in Home's catalog, by slug. */
export async function tallerStates(auth: { token: string }): Promise<Record<string, TallerGameState>> {
  const [games, odds] = await Promise.all([
    supabaseRequest<GameRow[]>("/rest/v1/games?select=id,slug,status&limit=5000", auth),
    // Before 0097 is applied there is no table yet: every game keeps its engine's odds.
    supabaseRequest<OddsRow[]>("/rest/v1/game_odds_versions?select=game_id,version,rtp_bps&order=version.desc&limit=10000", auth).catch(() => []),
  ]);
  const latest = new Map<string, OddsRow>();
  for (const row of odds) if (!latest.has(row.game_id)) latest.set(row.game_id, row);
  return Object.fromEntries(games.map(game => {
    const row = latest.get(game.id);
    return [game.slug, { status: game.status, rtpBps: row?.rtp_bps ?? 9600, oddsVersion: row?.version ?? null }];
  }));
}

type VersionRow = { version: number; odds: Record<string, number>; rtp_bps: number; note: string; created_at: string; profiles: { display_name: string | null } | null };

/** Everything the game sheet shows that lives in the database. */
export async function tallerGameData(auth: { token: string }, slug: string) {
  const [game] = await supabaseRequest<GameRow[]>(`/rest/v1/games?select=id,slug,status&slug=eq.${encodeURIComponent(slug)}&limit=1`, auth);
  const showcase = await supabaseRequest<{ kind: "new" | "soon" }[]>(`/rest/v1/game_showcase?select=kind&slug=eq.${encodeURIComponent(slug)}&limit=1`, auth)
    .then(rows => rows[0]?.kind ?? null, () => undefined);
  if (!game) return { id: null, status: null, versions: [] as OddsVersion[], activeHouses: 0, showcase };
  const [versions, links] = await Promise.all([
    supabaseRequest<VersionRow[]>(
      `/rest/v1/game_odds_versions?select=version,odds,rtp_bps,note,created_at,profiles(display_name)&game_id=eq.${game.id}&order=version.desc&limit=50`, auth,
    ).catch(() => []),
    supabaseRequest<{ casino_id: string }[]>(`/rest/v1/casino_games?select=casino_id&game_id=eq.${game.id}&enabled=is.true&limit=5000`, auth).catch(() => []),
  ]);
  return {
    id: game.id, status: game.status, activeHouses: links.length, showcase,
    versions: versions.map((row): OddsVersion => ({
      version: row.version, odds: row.odds, rtpBps: row.rtp_bps, note: row.note, createdAt: row.created_at, author: row.profiles?.display_name ?? null,
    })),
  };
}
