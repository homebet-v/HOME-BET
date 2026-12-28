"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { jokersCashJackpotSlugs as cashJackpotGames, slotDemoOnlyGames, slotGameBySlug } from "@homebet/proveedores/catalog";
import { isCashJackpotTrigger } from "@homebet/proveedores/jokers-cash-jackpot";
import { validateOdds } from "@homebet/proveedores/odds";
import { spinRoulette, spinPrismRoulette, newRouletteSession, type RouletteBet, type RouletteRound } from "@homebet/proveedores/roulette-engine";
import { rouletteThemeBySlug } from "@homebet/proveedores/roulette-catalog";
import { canCashOutMines, cashOutMines, MINES_BOARD_SIZE, MINES_HOUSE_BETS, MINES_OPTIONS, minesRoundView, openMinesRound, revealMinesCell, type MineCount, type MinesRound, type MinesSessionView } from "@homebet/proveedores/mines-engine";
import { DICE_HOUSE_BETS, rollSevenUpDown, SEVEN_CHOICES, type SevenChoice, type HouseDiceRound, type HouseDiceSession } from "@homebet/proveedores/dice-engine";
import { ROAD_BETS, ROAD_RISKS, ROAD_STEPS, roadRoll, type RoadRisk, type RoadSession } from "@homebet/proveedores/road-engine";
import { authenticatedUser, playerAccount, playerHouseSession, recentPlayerId } from "./platform";
import { supabaseRequest } from "./supabase";
import { slotEngineProfile } from "./slot-engine-profile";
import {
  HOUSE_RTP_BPS,
  bonusCharge,
  parseHouseCashJackpot,
  parseHouseSlotView,
  rouletteCharge,
  sessionForSpin,
  spinCharge,
  type HouseRouletteView,
  type HouseSlotView,
  type HouseCashJackpotView,
} from "./house-play";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const slugPattern = /^[a-z][a-z0-9-]{1,40}$/;
const shown = new Set([
  "Apuesta no permitida.",
  "La apuesta de los giros gratis no es válida.",
  "No hay fichas suficientes.",
  "Colocá una apuesta",
  "Límite de mesa: 100.000 fichas",
  "Demasiadas apuestas",
  "Importe inválido",
  "Apuesta desconocida",
  "Elegí el premio del bono antes de girar.",
  "La jugada cambió. Probá de nuevo.",
  "No hay un bono pendiente de cobrar.",
  "Completá el Jackpot antes de volver a girar.",
  "No hay un Jackpot para revelar.",
  "No se pudo leer el Jackpot.",
  "No hay una ronda de Minas activa.",
  "No hay una ronda activa.",
  "El cobro todavía no está disponible.",
  "Este juego no está habilitado en la casa.",
  "Ingresá con tu cuenta verificada para jugar.",
]);

export type HouseResult<T> = { ok: true; state: T } | { ok: false; message: string };

function fail(message: string): HouseResult<never> {
  return { ok: false, message: shown.has(message) ? message : "No se pudo cerrar la jugada." };
}

function whole(value: unknown) {
  if (typeof value === "number" && Number.isSafeInteger(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value)) {
    const parsed = Number(value);
    if (Number.isSafeInteger(parsed)) return parsed;
  }
  return null;
}

function shownError(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (message === "No hay suficientes fichas demo." || message === "Fichas insuficientes") return "No hay fichas suficientes.";
  return shown.has(message) ? message : "No se pudo cerrar la jugada.";
}

async function surfaceSlug() {
  const request = await headers();
  return request.get("x-homebet-surface") === "casa" ? request.get("x-homebet-slug") : null;
}

async function serviceRpc(name: string, body: object) {
  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!projectUrl || !key) throw new Error("Supabase no está configurado.");
  const requestHeaders = new Headers({ apikey: key, "Content-Type": "application/json" });
  if (key.startsWith("eyJ")) requestHeaders.set("Authorization", `Bearer ${key}`);
  const response = await fetch(new URL("/rest/v1/rpc/play_house_with_welcome", projectUrl), {
    method: "POST",
    headers: requestHeaders,
    body: JSON.stringify({ game_operation: name, payload: body }),
    cache: "no-store",
  });
  const text = await response.text();
  if (!response.ok) {
    let message = "";
    try {
      const parsed = JSON.parse(text) as { message?: string };
      message = (parsed.message ?? "").replace(/^P0001:\s*/, "").trim();
    } catch {
      message = "";
    }
    throw new Error(shown.has(message) ? message : "No se pudo cerrar la jugada.");
  }
  return text ? JSON.parse(text) as unknown : null;
}

type SlotStateRow = { free_spins: unknown; feature_bet_cents: unknown; feature_rtp_bps: unknown; pending_bonus_cents: unknown };
const stateColumns = "free_spins,feature_bet_cents,feature_rtp_bps,pending_bonus_cents";
// The workshop's newest table for the game; none means the engine's own weights.
type PublishedOdds = { version: number; odds: unknown; rtp_bps: number };
const oddsColumns = "game_odds_versions(version,odds,rtp_bps)";

async function publishedGame(house: string, slug: string, playerId?: string) {
  if (!slugPattern.test(slug) || slug.endsWith("-")) return null;
  type PublishedLink = {
    casino_id: string;
    games: {
      id: string; player_slot_states?: (SlotStateRow & { casino_id: string })[]; game_versions: { id: string; published_at: string | null }[];
      game_odds_versions?: PublishedOdds[];
    };
  };
  const query = new URLSearchParams({
    select: `casino_id,casinos!inner(slug),games!inner(id,game_versions(id,published_at),${oddsColumns})`,
    "games.game_odds_versions.order": "version.desc",
    "games.game_odds_versions.limit": "1",
    "casinos.slug": `eq.${house}`,
    "games.slug": `eq.${slug}`,
    "games.status": "eq.published",
    enabled: "eq.true",
    limit: "1",
  });
  if (playerId) {
    query.set("select", `casino_id,casinos!inner(slug,profiles!profiles_casino_id_fkey!inner(id)),games!inner(id,game_versions(id,published_at),${oddsColumns},player_slot_states(casino_id,${stateColumns}))`);
    query.set("casinos.status", "eq.active");
    query.set("casinos.profiles.id", `eq.${playerId}`);
    query.set("casinos.profiles.role", "eq.player");
    query.set("casinos.profiles.verified_at", "not.is.null");
    query.set("games.player_slot_states.player_id", `eq.${playerId}`);
  }
  const [link] = await supabaseRequest<PublishedLink[]>(`/rest/v1/casino_games?${query}`, "service");
  if (!link || !uuid.test(link.games.id)) return null;
  const version = link.games.game_versions.filter((item) => item.published_at && uuid.test(item.id)).sort((left, right) => (right.published_at ?? "").localeCompare(left.published_at ?? ""))[0];
  return version ? {
    casinoId: link.casino_id, id: link.games.id, versionId: version.id,
    state: link.games.player_slot_states?.find(row => row.casino_id === link.casino_id),
    odds: link.games.game_odds_versions?.[0] ?? null,
  } : null;
}

async function slotState(casinoId: string, playerId: string, gameId: string, balanceCents: number): Promise<HouseSlotView> {
  const [row] = await supabaseRequest<SlotStateRow[]>(
    `/rest/v1/player_slot_states?select=${stateColumns}&casino_id=eq.${casinoId}&player_id=eq.${playerId}&game_id=eq.${gameId}&limit=1`,
    "service",
  );
  return slotView(row, balanceCents);
}

function slotView(row: SlotStateRow | undefined, balanceCents: number) {
  const freeSpins = row ? whole(row.free_spins) : 0;
  const featureBetCents = row ? whole(row.feature_bet_cents) : 0;
  const featureRtpBps = row ? whole(row.feature_rtp_bps) : HOUSE_RTP_BPS;
  const pendingBonusCents = !row || row.pending_bonus_cents == null ? null : whole(row.pending_bonus_cents);
  return parseHouseSlotView({ balanceCents, freeSpins, featureBetCents, featureRtpBps, pendingBonusCents, lastRound: null });
}

async function playerGame(slug: string) {
  const house = await surfaceSlug();
  if (!house) return { ok: false as const, message: "Ingresá con tu cuenta verificada para jugar." };
  const [account, game] = await Promise.all([playerAccount(house), publishedGame(house, slug)]);
  if (!account) return { ok: false as const, message: "Ingresá con tu cuenta verificada para jugar." };
  if (!game || game.casinoId !== account.casino.id) return { ok: false as const, message: "Este juego no está habilitado en la casa." };
  return { ok: true as const, account, game };
}

function houseSlotGame(slug: string) {
  return slotGameBySlug(slug) ?? slotDemoOnlyGames.find((game) => game.slug === slug);
}

async function readCashJackpot(casinoId: string, playerId: string, gameId: string, roundId?: string) {
  const query = new URLSearchParams({
    select: "id:source_round_id,betCents:bet_cents,revealed,winnerMultiplier:winner_multiplier",
    casino_id: `eq.${casinoId}`,
    player_id: `eq.${playerId}`,
    game_id: `eq.${gameId}`,
    winner_multiplier: "is.null",
    limit: "1",
  });
  if (roundId) query.set("source_round_id", `eq.${roundId}`);
  const [row] = await supabaseRequest<unknown[]>(`/rest/v1/jokers_cash_jackpots?${query}`, "service");
  return row ? parseHouseCashJackpot(row) : undefined;
}

/** The odds a spin uses. A stored table that no longer fits the engine stops the game rather than pay with other odds. */
function slotOdds(gameSlug: string, odds: PublishedOdds | null, iceChoice = 0) {
  const catalogGame = houseSlotGame(gameSlug);
  if (!catalogGame) throw new Error("Este juego no está habilitado en la casa.");
  const engine = slotEngineProfile(catalogGame, iceChoice);
  if (!odds) return { catalogGame, engine, plan: undefined, version: null, rtpBps: HOUSE_RTP_BPS };
  const plan = validateOdds(engine.odds, odds.odds);
  if (plan.rtpBps !== odds.rtp_bps) throw new Error("La tabla de probabilidades del juego no coincide.");
  return { catalogGame, engine, plan, version: odds.version, rtpBps: plan.rtpBps };
}

function chargeSpin(gameSlug: string, view: HouseSlotView, betCents: number, iceChoice: number, odds: PublishedOdds | null) {
  const { catalogGame, engine, plan, version } = slotOdds(gameSlug, odds, iceChoice);
  if (view.pendingBonusCents != null) throw new Error("Elegí el premio del bono antes de girar.");
  if (view.freeSpins === 0 && view.balanceCents < betCents) throw new Error("No hay fichas suficientes.");
  const before = sessionForSpin(view);
  const after = engine.spin(before, betCents, HOUSE_RTP_BPS, plan);
  const charge = spinCharge(before, after, engine.bets, (catalogGame.themeSlug ?? catalogGame.slug) === "bufon-de-onix");
  // Each round records which published table it was played with.
  return { before, charge: { ...charge, round: { ...charge.round, oddsVersion: version } } };
}

export async function loadHouseSlot(slug: string): Promise<HouseResult<HouseSlotView>> {
  const ready = await playerGame(slug);
  if (!ready.ok) return ready;
  if (!houseSlotGame(slug)) return fail("Este juego no está habilitado en la casa.");
  try {
    const { account, game } = ready;
    const playerId = account.session.profile.id;
    const [state, jackpot] = await Promise.all([
      slotState(account.casino.id, playerId, game.id, account.balanceCents),
      cashJackpotGames.has(slug) ? readCashJackpot(account.casino.id, playerId, game.id) : undefined,
    ]);
    const { rtpBps } = slotOdds(slug, game.odds);
    return { ok: true, state: jackpot ? { ...state, jackpot, rtpBps } : { ...state, rtpBps } };
  } catch (error) {
    return fail(shownError(error));
  }
}

export async function playHouseSlot(slug: string, roundId: string, betCents: number, iceChoice = 0): Promise<HouseResult<HouseSlotView>> {
  if (!uuid.test(roundId) || !Number.isSafeInteger(betCents) || betCents <= 0) return fail("Apuesta no permitida.");
  try {
    const [house, hint] = await Promise.all([surfaceSlug(), recentPlayerId()]);
    if (!house) return fail("Ingresá con tu cuenta verificada para jugar.");
    const [identity, preparedGame] = await Promise.all([
      authenticatedUser(),
      hint ? publishedGame(house, slug, hint) : null,
    ]);
    if (!identity) return fail("Ingresá con tu cuenta verificada para jugar.");
    const playerId = identity.user.id;
    const game = hint === playerId ? preparedGame : await publishedGame(house, slug, playerId);
    if (!game) return fail("Este juego no está habilitado en la casa.");
    // The engine only needs enough chips to model one stake. Settlement locks
    // the player's ledger, checks the actual balance and returns the committed amount.
    const view = slotView(game.state, betCents);
    const first = chargeSpin(slug, view, betCents, iceChoice, game.odds);
    const cashRoundDetail = (round: typeof first.charge.round) =>
      cashJackpotGames.has(slug) ? { ...round, cashJackpot: isCashJackpotTrigger(round) } : round;
    const body = {
      target_casino: game.casinoId,
      target_player: playerId,
      target_game: game.id,
      target_version: game.versionId,
      target_round: roundId,
      stake_cents: first.charge.stakeCents,
      payout_cents: first.charge.payoutCents,
      expected_free: first.before.freeSpins,
      expected_pending: first.before.pendingBonus?.rewardCents ?? null,
      next_free: first.charge.nextFreeSpins,
      next_feature_bet: first.charge.nextFeatureBetCents,
      next_feature_rtp: first.charge.nextFeatureRtpBps,
      next_pending: first.charge.nextPendingCents,
      round_detail: cashRoundDetail(first.charge.round),
    };
    let settled: unknown;
    try {
      settled = await serviceRpc("settle_house_slot", body);
    } catch (error) {
      if (!(error instanceof Error) || error.message !== "La jugada cambió. Probá de nuevo.") throw error;
      const fresh = await slotState(game.casinoId, playerId, game.id, betCents);
      const again = chargeSpin(slug, fresh, betCents, iceChoice, game.odds);
      settled = await serviceRpc("settle_house_slot", {
        ...body,
        stake_cents: again.charge.stakeCents,
        payout_cents: again.charge.payoutCents,
        expected_free: again.before.freeSpins,
        expected_pending: again.before.pendingBonus?.rewardCents ?? null,
        next_free: again.charge.nextFreeSpins,
        next_feature_bet: again.charge.nextFeatureBetCents,
        next_feature_rtp: again.charge.nextFeatureRtpBps,
        next_pending: again.charge.nextPendingCents,
        round_detail: cashRoundDetail(again.charge.round),
      });
    }
    const state = { ...parseHouseSlotView(settled), rtpBps: game.odds?.rtp_bps ?? HOUSE_RTP_BPS };
    if (cashJackpotGames.has(slug) && state.lastRound && isCashJackpotTrigger(state.lastRound)) {
      const jackpot = await readCashJackpot(game.casinoId, playerId, game.id, roundId);
      if (jackpot) return { ok: true, state: { ...state, jackpot } };
    }
    return { ok: true, state };
  } catch (error) {
    return fail(shownError(error));
  }
}

export async function pickHouseCashJackpotCell(slug: string, roundId: string, cell: number): Promise<HouseResult<{ balanceCents: number; jackpot: HouseCashJackpotView }>> {
  if (!cashJackpotGames.has(slug) || !uuid.test(roundId) || !Number.isInteger(cell) || cell < 0 || cell >= 15) return fail("No se pudo leer el Jackpot.");
  try {
    const ready = await playerGame(slug);
    if (!ready.ok) return ready;
    const result = await serviceRpc("reveal_jokers_cash_jackpot", {
      target_casino: ready.game.casinoId,
      target_player: ready.account.session.profile.id,
      target_game: ready.game.id,
      target_round: roundId,
      target_cell: cell,
    }) as { balanceCents?: unknown; jackpot?: unknown } | null;
    const balanceCents = whole(result?.balanceCents);
    if (balanceCents === null || balanceCents < 0) return fail("No se pudo leer el Jackpot.");
    return { ok: true, state: { balanceCents, jackpot: parseHouseCashJackpot(result?.jackpot) } };
  } catch (error) {
    return fail(shownError(error));
  }
}

export async function settleHouseSlotBonus(slug: string, roundId: string): Promise<HouseResult<HouseSlotView>> {
  if (!uuid.test(roundId)) return fail("No se pudo cerrar la jugada.");
  const ready = await playerGame(slug);
  if (!ready.ok) return ready;
  if (!houseSlotGame(slug)) return fail("Este juego no está habilitado en la casa.");
  const { account, game } = ready;
  try {
    const view = await slotState(account.casino.id, account.session.profile.id, game.id, account.balanceCents);
    if (view.pendingBonusCents == null) return fail("No hay un bono pendiente de cobrar.");
    const charge = bonusCharge(view.pendingBonusCents);
    const settled = await serviceRpc("settle_house_bonus", {
      target_casino: account.casino.id,
      target_player: account.session.profile.id,
      target_game: game.id,
      target_version: game.versionId,
      target_round: roundId,
      round_detail: { payoutCents: charge.payoutCents, kind: "bonus" },
    });
    return { ok: true, state: parseHouseSlotView(settled) };
  } catch (error) {
    return fail(shownError(error));
  }
}

type MinesRoundRow = { round_id: string; revision: number; state: MinesRound };
// History only needs the last 8 settled rounds, but the window stays wider so a round that
// just settled (and the rare stale/replayed request) are still found without a second read.
const minesHistoryWindow = 15;

function minesSessionView(rows: readonly MinesRoundRow[], balance: number, completedId?: string): MinesSessionView {
  const current = rows.find(row => row.state.phase === "playing") ?? rows.find(row => row.round_id === completedId);
  return {
    balance,
    round: current ? minesRoundView(current.round_id, current.state) : null,
    history: rows.filter(row => row.state.phase !== "playing").slice(0, 8).map(row => minesRoundView(row.round_id, row.state)),
  };
}

async function minesSession(casinoId: string, playerId: string, gameId: string, balance: number, completedId?: string): Promise<MinesSessionView> {
  const rows = await supabaseRequest<MinesRoundRow[]>(
    `/rest/v1/player_mines_rounds?select=round_id,revision,state&casino_id=eq.${casinoId}&player_id=eq.${playerId}&game_id=eq.${gameId}&order=created_at.desc&limit=${minesHistoryWindow}`,
    "service",
  );
  return minesSessionView(rows, balance, completedId);
}

// Writes the round and hands back the fresh view without re-reading the table: the RPC already
// returns the authoritative balance, and every other round in `priorRows` is untouched by this write.
async function storeMinesRound(casinoId: string, playerId: string, gameId: string, versionId: string | null, roundId: string, revision: number | null, state: MinesRound, priorRows: readonly MinesRoundRow[]): Promise<MinesSessionView> {
  const result = await serviceRpc("apply_house_mines_round", {
    target_casino: casinoId, target_player: playerId, target_game: gameId, target_version: versionId,
    target_round: roundId, expected_revision: revision, next_state: state,
  });
  const balance = whole(result);
  if (balance === null || balance < 0) throw new Error("No se pudo leer el saldo.");
  const rows = [{ round_id: roundId, revision: (revision ?? -1) + 1, state },
    ...priorRows.filter(row => row.round_id !== roundId)];
  return minesSessionView(rows, balance, roundId);
}

type MinesGame = { casinoId: string; id: string; versionId: string | null; rows: readonly MinesRoundRow[] };

async function publishedMinesGame(house: string, playerId: string): Promise<MinesGame | null> {
  type PublishedLink = {
    casino_id: string;
    games: { id: string; game_versions: { id: string; published_at: string | null }[]; player_mines_rounds?: MinesRoundRow[] };
  };
  const query = new URLSearchParams({
    select: `casino_id,casinos!inner(slug,profiles!profiles_casino_id_fkey!inner(id)),games!inner(id,game_versions(id,published_at),player_mines_rounds(round_id,revision,state))`,
    "casinos.slug": `eq.${house}`,
    "games.slug": "eq.minas",
    "games.status": "eq.published",
    "casinos.status": "eq.active",
    "casinos.profiles.id": `eq.${playerId}`,
    "casinos.profiles.role": "eq.player",
    "casinos.profiles.verified_at": "not.is.null",
    "games.player_mines_rounds.player_id": `eq.${playerId}`,
    "games.player_mines_rounds.order": "created_at.desc",
    "games.player_mines_rounds.limit": String(minesHistoryWindow),
    enabled: "eq.true",
    limit: "1",
  });
  const [link] = await supabaseRequest<PublishedLink[]>(`/rest/v1/casino_games?${query}`, "service");
  if (!link || !uuid.test(link.games.id)) return null;
  const version = link.games.game_versions.filter((item) => item.published_at && uuid.test(item.id)).sort((left, right) => (right.published_at ?? "").localeCompare(left.published_at ?? ""))[0];
  return version ? { casinoId: link.casino_id, id: link.games.id, versionId: version.id, rows: link.games.player_mines_rounds ?? [] } : null;
}

export async function loadHouseMines(): Promise<HouseResult<MinesSessionView>> {
  try {
    const ready = await playerGame("minas");
    if (!ready.ok) return ready;
    const { account, game } = ready;
    return { ok: true, state: await minesSession(account.casino.id, account.session.profile.id, game.id, account.balanceCents) };
  } catch (error) {
    return fail(shownError(error));
  }
}

export async function startHouseMines(roundId: string, wagerCents: number, count: MineCount): Promise<HouseResult<MinesSessionView>> {
  if (!uuid.test(roundId) || !MINES_HOUSE_BETS.includes(wagerCents) || !MINES_OPTIONS.includes(count)) return fail("Apuesta no permitida.");
  try {
    const [house, hint] = await Promise.all([surfaceSlug(), recentPlayerId()]);
    if (!house) return fail("Ingresá con tu cuenta verificada para jugar.");
    const [identity, prepared] = await Promise.all([authenticatedUser(), hint ? publishedMinesGame(house, hint) : null]);
    if (!identity) return fail("Ingresá con tu cuenta verificada para jugar.");
    const playerId = identity.user.id;
    const game = hint === playerId ? prepared : await publishedMinesGame(house, playerId);
    if (!game) return fail("Este juego no está habilitado en la casa.");
    const state = openMinesRound(wagerCents, count);
    return { ok: true, state: await storeMinesRound(game.casinoId, playerId, game.id, game.versionId, roundId, null, state, game.rows) };
  } catch (error) {
    return fail(shownError(error));
  }
}

async function advanceHouseMines(roundId: string, cell: number | null): Promise<HouseResult<MinesSessionView>> {
  if (!uuid.test(roundId) || (cell !== null && (!Number.isInteger(cell) || cell < 0 || cell >= MINES_BOARD_SIZE))) return fail("Apuesta no permitida.");
  try {
    const [house, hint] = await Promise.all([surfaceSlug(), recentPlayerId()]);
    if (!house) return fail("Ingresá con tu cuenta verificada para jugar.");
    const [identity, prepared] = await Promise.all([authenticatedUser(), hint ? publishedMinesGame(house, hint) : null]);
    if (!identity) return fail("Ingresá con tu cuenta verificada para jugar.");
    const playerId = identity.user.id;
    const game = hint === playerId ? prepared : await publishedMinesGame(house, playerId);
    if (!game) return fail("Este juego no está habilitado en la casa.");
    let row = game.rows.find(item => item.round_id === roundId);
    if (!row) {
      // Not among the recent rounds fetched above (a stale or replayed request): fall back to a direct read.
      const [fallback] = await supabaseRequest<MinesRoundRow[]>(
        `/rest/v1/player_mines_rounds?select=round_id,revision,state&round_id=eq.${roundId}&casino_id=eq.${game.casinoId}&player_id=eq.${playerId}&limit=1`,
        "service",
      );
      row = fallback;
    }
    if (!row) return fail("No hay una ronda de Minas activa.");
    if (row.state.phase !== "playing") {
      const account = await playerAccount(house);
      if (!account) return fail("Ingresá con tu cuenta verificada para jugar.");
      return { ok: true, state: minesSessionView(game.rows, account.balanceCents, roundId) };
    }
    if (cell === null && !canCashOutMines(row.state)) return fail("El cobro todavía no está disponible.");
    const next = cell === null ? cashOutMines(row.state) : revealMinesCell(row.state, cell);
    if (next === row.state) {
      const account = await playerAccount(house);
      if (!account) return fail("Ingresá con tu cuenta verificada para jugar.");
      return { ok: true, state: minesSessionView(game.rows, account.balanceCents, roundId) };
    }
    return { ok: true, state: await storeMinesRound(game.casinoId, playerId, game.id, null, roundId, row.revision, next, game.rows) };
  } catch (error) {
    return fail(shownError(error));
  }
}

export async function revealHouseMines(roundId: string, cell: number): Promise<HouseResult<MinesSessionView>> {
  if (!Number.isInteger(cell)) return fail("Apuesta no permitida.");
  return advanceHouseMines(roundId, cell);
}

export async function collectHouseMines(roundId: string): Promise<HouseResult<MinesSessionView>> {
  return advanceHouseMines(roundId, null);
}

export async function loadHouseRoulette(slug: string): Promise<HouseResult<{ balanceCents: number }>> {
  const ready = await playerGame(slug);
  if (!ready.ok) return ready;
  if (!rouletteThemeBySlug(slug)) return fail("Este juego no está habilitado en la casa.");
  return { ok: true, state: { balanceCents: ready.account.balanceCents } };
}

export async function playHouseRoulette(slug: string, roundId: string, bets: readonly RouletteBet[]): Promise<HouseResult<HouseRouletteView>> {
  if (!uuid.test(roundId) || !Array.isArray(bets)) return fail("Apuesta no permitida.");
  const ready = await playerGame(slug);
  if (!ready.ok) return ready;
  const theme = rouletteThemeBySlug(slug);
  if (!theme) return fail("Este juego no está habilitado en la casa.");
  const { account, game } = ready;
  try {
    const placed = bets.map((bet) => {
      if (!bet || typeof bet.spotId !== "string" || typeof bet.amountCents !== "number") throw new Error("Importe inválido");
      return { spotId: bet.spotId, amountCents: bet.amountCents };
    });
    const session = newRouletteSession(account.balanceCents);
    const next = theme.variant === "prism" ? spinPrismRoulette(session, placed) : spinRoulette(session, placed);
    const round = next.lastRound;
    if (!round) return fail("No se pudo cerrar la jugada.");
    const charge = rouletteCharge(placed, round);
    const settled = await serviceRpc("settle_house_roulette", {
      target_casino: account.casino.id,
      target_player: account.session.profile.id,
      target_game: game.id,
      target_version: game.versionId,
      target_round: roundId,
      stake_cents: charge.stakeCents,
      payout_cents: charge.payoutCents,
      round_detail: charge.round,
    }) as { balanceCents?: unknown; lastRound?: RouletteRound } | null;
    const balanceCents = settled?.balanceCents;
    const lastRound = settled?.lastRound;
    if (typeof balanceCents !== "number" || !Number.isSafeInteger(balanceCents) || balanceCents < 0 || !lastRound || !Number.isInteger(lastRound.number)) {
      return fail("No se pudo cerrar la jugada.");
    }
    revalidatePath(`/s/casa/${account.casino.slug}`, "layout");
    return { ok: true, state: { balanceCents, lastRound } };
  } catch (error) {
    return fail(shownError(error));
  }
}

async function roadOperation(slug: string, operation: "load" | "start_advance" | "advance" | "collect", roundId: string | null,
  expectedStep: number | null, wagerCents: number | null, risk: RoadRisk | null): Promise<HouseResult<RoadSession>> {
  try {
    const house = await surfaceSlug();
    if (!house) return fail("Ingresá con tu cuenta verificada para jugar.");
    if (slug !== "cruce-dorado" && slug !== "chicken-road-2") return fail("Juego de cruce inválido.");
    const [account, game] = await Promise.all([playerHouseSession(house), publishedGame(house, slug)]);
    if (!account?.session.profile.verified_at) return fail("Ingresá con tu cuenta verificada para jugar.");
    if (!game || game.casinoId !== account.casino.id) return fail("Este juego no está habilitado en la casa.");
    const state = await serviceRpc("apply_house_road_round", {
      target_casino: account.casino.id,
      target_player: account.session.profile.id,
      target_game: game.id,
      target_version: game.versionId,
      target_round: roundId,
      operation,
      expected_step: expectedStep,
      wager_cents: wagerCents,
      risk_level: risk,
      roll: operation === "advance" || operation === "start_advance" ? roadRoll() : null,
    }) as RoadSession;
    return { ok: true, state };
  } catch (error) {
    return fail(shownError(error));
  }
}

export async function loadHouseRoad(slug = "cruce-dorado"): Promise<HouseResult<RoadSession>> {
  return roadOperation(slug, "load", null, null, null, null);
}

export async function startHouseRoad(roundId: string, wagerCents: number, risk: RoadRisk, slug = "cruce-dorado"): Promise<HouseResult<RoadSession>> {
  if (!uuid.test(roundId) || !ROAD_BETS.includes(wagerCents) || !Object.hasOwn(ROAD_RISKS, risk)) return fail("Apuesta no permitida.");
  return roadOperation(slug, "start_advance", roundId, null, wagerCents, risk);
}

export async function advanceHouseRoad(roundId: string, step: number, collect: boolean, slug = "cruce-dorado"): Promise<HouseResult<RoadSession>> {
  if (!uuid.test(roundId) || !Number.isInteger(step) || step < 0 || step >= ROAD_STEPS || typeof collect !== "boolean") {
    return fail("Apuesta no permitida.");
  }
  return roadOperation(slug, collect ? "collect" : "advance", roundId, step, null, null);
}

export async function loadHouseDice(): Promise<HouseResult<HouseDiceSession>> {
  try {
    const ready = await playerGame("salon-esmeralda");
    if (!ready.ok) return ready;
    const { account, game } = ready;
    const rows = await supabaseRequest<{ id: string; bet_cents: number; payout_cents: number; detail: Pick<HouseDiceRound, "result" | "choice"> }[]>(
      `/rest/v1/game_rounds?casino_id=eq.${account.casino.id}&player_id=eq.${account.session.profile.id}&game_id=eq.${game.id}&status=eq.settled&select=id,bet_cents,payout_cents,detail&order=created_at.desc&limit=8`,
      "service",
    );
    return { ok: true, state: { balanceCents: account.balanceCents, history: rows.map(row => ({
      id: row.id, wagerCents: row.bet_cents, payoutCents: row.payout_cents, ...row.detail,
    })) } };
  } catch (error) {
    return fail(shownError(error));
  }
}

export async function playHouseDice(roundId: string, wagerCents: number, choice: SevenChoice): Promise<HouseResult<{ balanceCents: number; round: HouseDiceRound }>> {
  if (!uuid.test(roundId) || !DICE_HOUSE_BETS.includes(wagerCents) || !SEVEN_CHOICES.includes(choice)) return fail("Apuesta no permitida.");
  try {
    const house = await surfaceSlug();
    if (!house) return fail("Ingresá con tu cuenta verificada para jugar.");
    const [account, game] = await Promise.all([playerHouseSession(house), publishedGame(house, "salon-esmeralda")]);
    if (!account?.session.profile.verified_at) return fail("Ingresá con tu cuenta verificada para jugar.");
    if (!game || game.casinoId !== account.casino.id) return fail("Este juego no está habilitado en la casa.");
    const result = rollSevenUpDown(choice);
    const state = await serviceRpc("settle_house_dice", {
      target_casino: account.casino.id, target_player: account.session.profile.id, target_game: game.id,
      target_version: game.versionId, target_round: roundId, wager_cents: wagerCents, prediction: choice,
      first_die: result.dice[0], second_die: result.dice[1],
    }) as { balanceCents: number; round: HouseDiceRound };
    return { ok: true, state };
  } catch (error) {
    return fail(shownError(error));
  }
}
