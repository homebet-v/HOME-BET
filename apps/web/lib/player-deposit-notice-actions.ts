"use server";

import { headers } from "next/headers";
import { playerHouseSession } from "./platform";
import { supabaseRequest } from "./supabase";

type DepositNotice = { id: string; player_notice_amount_cents: number };
const depositId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function noticeAccount() {
  const request = await headers();
  const slug = request.get("x-homebet-slug");
  return slug && request.get("x-homebet-surface") === "casa" ? playerHouseSession(slug) : null;
}

export async function loadPlayerDepositNotices() {
  const account = await noticeAccount();
  if (!account) return [];
  const { casino, session } = account;
  return supabaseRequest<DepositNotice[]>(
    `/rest/v1/deposit_requests?select=id,player_notice_amount_cents&casino_id=eq.${casino.id}&player_id=eq.${session.profile.id}&player_notice_amount_cents=not.is.null&player_notice_seen_at=is.null&order=reviewed_at.asc,id.asc&limit=10`,
    session.auth,
  );
}

export async function markPlayerDepositNoticeSeen(id: string) {
  if (!depositId.test(id)) return;
  const account = await noticeAccount();
  if (!account) return;
  await supabaseRequest("/rest/v1/rpc/mark_player_deposit_notice_seen", account.session.auth, {
    target_casino: account.casino.id, target_id: id,
  });
}
