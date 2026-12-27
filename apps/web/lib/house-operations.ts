import "server-only";

import { operationsSession, playerHouseSession } from "./platform";
import { signedHouseDocument, supabaseRequest } from "./supabase";
import { emptyDetails, emptyPhotos, type IdentityDetails, type IdentityPhotos, type Registration } from "./verification";
import type { LedgerKind } from "./wallet";
import type { DepositBonus, DepositRequest } from "./deposits";
import { bonusArtworkPath, normalizeBonusCard } from "./bonus-card";

type DirectoryRow = {
  id: string; display_name: string | null; identity_number: string | null;
  identity_details: Partial<IdentityDetails>; verification_decision: "pending" | "denied" | "rejected";
  verification_reason: string; verification_submitted_at: string | null;
  created_at: string; verified_at: string | null; last_sign_in_at: string | null; balance_cents: number; withdrawable_cents: number;
  disabled_at: string | null;
};
export type DirectoryPlayer = Registration & { balanceCents: number; withdrawableCents: number; disabledAt: string | null };
export type PlayerMovementDeposit = { requested_cents: number; bonus_cents: number };
export type PlayerMovement = {
  id: string;
  created_at: string;
  kind: LedgerKind | "round" | "deposit";
  game_name: string | null;
  round_type: "roulette" | "free-spin" | "bonus-payout" | "opens-bonus" | "opens-free-spins" | "slot" | null;
  roulette_spot: string | null;
  balance_before_cents: string | null;
  stake_cents: string | null;
  balance_after_stake_cents: string | null;
  prize_cents: string | null;
  net_cents: string | null;
  balance_after_cents: string | null;
  deposit?: PlayerMovementDeposit | null;
};
export type PlayerMovementCursor = { createdAt: string; position: string; id: string };
export type DepositRow = DepositRequest & { receiptAvailable: boolean; isManual: boolean; requestNumber: number; reviewerName: string | null; destinationAccount: import("./deposit-account").HouseDepositAccount | null };
export type PlayerRequestKind = "deposit" | "withdrawal";
export type PlayerRequestFilter = "all" | "accepted" | "rejected";
export type PlayerRequestHistoryRow = {
  id: string;
  requested_cents: number;
  created_at: string;
  reviewed_at: string | null;
  status: DepositRequest["status"];
  reason: string;
};

export type DepositPlayer = Pick<Registration, "id" | "casinoId" | "ci" | "status"> & {
  details: Pick<IdentityDetails, "firstName" | "lastName">;
};

type DirectoryAccount = NonNullable<Awaited<ReturnType<typeof operationsSession>>>;

export function housePlayerDirectory(slug: string): Promise<(DirectoryAccount & { players: DirectoryPlayer[] }) | null>;
export function housePlayerDirectory(slug: string, mode: "deposits"): Promise<(DirectoryAccount & { players: DepositPlayer[] }) | null>;
export async function housePlayerDirectory(slug: string, mode: "full" | "deposits" = "full") {
  const account = await operationsSession(slug);
  if (!account) return null;
  const { casino, session } = account;

  // The deposit queue uses identity labels, so it can skip wallet calculations.
  if (mode === "deposits") {
    const rows = await supabaseRequest<Pick<DirectoryRow, "id" | "display_name" | "identity_number" | "identity_details" | "verified_at" | "verification_decision">[]>(
      `/rest/v1/profiles?select=id,display_name,identity_number,identity_details,verified_at,verification_decision&casino_id=eq.${casino.id}&role=eq.player&order=created_at.desc,id.desc`, session.auth,
    );
    return { ...account, players: rows.map((row): DepositPlayer => ({
      id: row.id, casinoId: casino.id, ci: row.identity_number ?? "",
      status: row.verified_at ? "verified" : row.verification_decision,
      details: { firstName: row.identity_details?.firstName ?? row.display_name ?? "", lastName: row.identity_details?.lastName ?? "" },
    })) };
  }

  const players = await supabaseRequest<DirectoryRow[]>("/rest/v1/rpc/house_player_directory", session.auth, { target_casino: casino.id });
  return { ...account, players: players.map((row): DirectoryPlayer => ({
    id: row.id, casinoId: casino.id, ci: row.identity_number ?? "",
    details: { ...emptyDetails, firstName: row.display_name ?? "", ...row.identity_details },
    photos: emptyPhotos, status: row.verified_at ? "verified" : row.verification_decision,
    balanceCents: row.balance_cents, withdrawableCents: row.withdrawable_cents, reason: row.verification_reason, submittedAt: row.verification_submitted_at,
    createdAt: row.created_at, lastSignInAt: row.last_sign_in_at ?? undefined, disabledAt: row.disabled_at ?? null,
  })) };
}

type DatabaseDeposit = {
  id: string; casino_id: string; player_id: string; requested_cents: number; receipt_path: string; created_at: string;
  status: DepositRequest["status"]; claimed_by: string | null; reviewed_at: string | null; reason: string;
  bonus_cents: number; bonus_id: string | null; is_manual: boolean; request_number: number; deposit_account_snapshot: import("./deposit-account").HouseDepositAccount | null;
};

export async function houseDeposits(slug: string) {
  const account = await operationsSession(slug);
  if (!account) return null;
  const [rows, reviewers] = await Promise.all([
    supabaseRequest<DatabaseDeposit[]>(
      `/rest/v1/deposit_requests?select=id,casino_id,player_id,requested_cents,receipt_path,created_at,status,claimed_by,reviewed_at,reason,bonus_cents,bonus_id,is_manual,request_number,deposit_account_snapshot&casino_id=eq.${account.casino.id}&order=created_at.desc,id.desc`, account.session.auth,
    ),
    supabaseRequest<{ id: string; reviewer_name: string }[]>("/rest/v1/rpc/house_deposit_reviewers", account.session.auth, { target_casino: account.casino.id }).catch(() => []),
  ]);
  const reviewerNames = new Map(reviewers.map(row => [row.id, row.reviewer_name]));
  return {
    ...account,
    deposits: rows.map((row): DepositRow => ({
      id: row.id, casinoId: row.casino_id, playerId: row.player_id, requestedCents: row.requested_cents,
      receiptAvailable: Boolean(row.receipt_path), isManual: row.is_manual, requestNumber: row.request_number, destinationAccount: row.deposit_account_snapshot, receiptUrl: "", createdAt: row.created_at,
      status: row.status, claimedBy: row.claimed_by, reviewerName: row.claimed_by ? reviewerNames.get(row.claimed_by) ?? null : null, reviewedAt: row.reviewed_at, reason: row.reason,
      bonusCents: row.bonus_cents, bonus: null, confirmedCents: row.status === "accepted" ? row.requested_cents : null,
    })),
  };
}

type DatabaseBonus = {
  id: string; casino_id: string; name: string; kind: DepositBonus["kind"]; amount: number;
  minimum_cents: number; maximum_cents: number | null; cap_cents: number; starts_at: string | null; ends_at: string | null; enabled: boolean;
  card_design?: unknown; card_image_path?: string | null; card_version?: string | null; terms_text?: string;
};

export async function houseBonuses(casinoId: string, auth: { token: string }) {
  const rows = await supabaseRequest<DatabaseBonus[]>(
    `/rest/v1/deposit_bonuses?select=*&casino_id=eq.${casinoId}&deleted_at=is.null&order=starts_at.desc.nullslast,name.asc`, auth,
  );
  return rows.map((row) => ({
    id: row.id, casinoId: row.casino_id, name: row.name, kind: row.kind, amount: row.amount,
    minimumCents: row.minimum_cents, maximumCents: row.maximum_cents, capCents: row.cap_cents,
    startsAt: row.starts_at, endsAt: row.ends_at, enabled: row.enabled,
    card: normalizeBonusCard(row.card_design), cardVersion: row.card_version ?? null,
    imagePath: bonusArtworkPath(casinoId, row.id, row.card_image_path ?? null),
    terms: row.terms_text ?? "",
  }));
}

export async function houseBonusCards(casinoId: string, auth: { token: string }) {
  const bonuses = await houseBonuses(casinoId, auth);
  return Promise.all(bonuses.map(async ({ imagePath, ...bonus }) => ({
    ...bonus,
    imageUrl: imagePath ? await signedHouseDocument(imagePath, 3600).catch(() => null) : null,
  })));
}

export async function playerIdentitySession(slug: string) {
  const account = await playerHouseSession(slug);
  if (!account) return null;
  const { casino, session } = account;
  const details = await readPlayerIdentity(casino.id, session.profile.id, session.auth);
  return details ? { casino, session, details } : null;
}

export async function readPlayerIdentity(casinoId: string, playerId: string, auth: { token: string } | "service") {
  const [details] = await supabaseRequest<{
    identity_number: string | null; identity_details: Partial<IdentityDetails>; identity_files: Partial<IdentityPhotos>; identity_draft_saved_at: string | null;
    verification_decision: "pending" | "denied" | "rejected"; verification_reason: string; verification_submitted_at: string | null;
  }[]>(`/rest/v1/profiles?select=identity_number,identity_details,identity_files,identity_draft_saved_at,verification_decision,verification_reason,verification_submitted_at&id=eq.${playerId}&casino_id=eq.${casinoId}&role=eq.player`, auth);
  return details ?? null;
}
