import "server-only";

import { createHash } from "node:crypto";
import type { Cashier } from "./cashiers";
import { supabaseRequest } from "./supabase";

export function cashierAuthEmail(casinoId: string, email: string) {
  const id = createHash("sha256").update(casinoId + ":" + email.trim().toLowerCase()).digest("hex");
  return id + "@cashiers.homebet.example";
}

type CashierAccess = Pick<Cashier, "name" | "email" | "mode" | "chip_limit">;

export async function readCashierAccess(casinoId: string, auth: { token: string }, recordLogin = false) {
  const [cashier] = await supabaseRequest<CashierAccess[]>("/rest/v1/rpc/cashier_access", auth, {
    target_casino: casinoId, record_login: recordLogin,
  });
  return cashier ?? null;
}
