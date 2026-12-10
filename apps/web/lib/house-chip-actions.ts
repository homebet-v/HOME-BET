"use server";

import { headers } from "next/headers";
import { parseHouseChipAssignment } from "./house-chips";
import { homeSession } from "./platform";
import { supabaseRequest } from "./supabase";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function homeOperator() {
  const request = await headers();
  return request.get("x-homebet-surface") === "home" ? homeSession() : null;
}

export async function houseChipAssignments(casinoId: string) {
  const session = await homeOperator();
  if (!session || !uuid.test(casinoId)) return null;
  const query = new URLSearchParams({
    select: "id,amount_cents,reason,created_at",
    casino_id: `eq.${casinoId}`,
    amount_cents: "gt.0",
    order: "created_at.desc,id.desc",
    limit: "20",
  });
  return supabaseRequest<{ id: string; amount_cents: number; reason: string; created_at: string }[]>(
    `/rest/v1/house_chip_entries?${query}`, session.auth,
  );
}

export async function assignHouseChips(form: FormData) {
  const session = await homeOperator();
  const casino = String(form.get("casinoId") ?? "");
  const reference = String(form.get("reference") ?? "");
  const note = String(form.get("reason") ?? "").trim();
  if (!session || !uuid.test(casino) || !uuid.test(reference))
    return { ok: false, message: "Acceso denegado." };
  if (!note || note.length > 120) return { ok: false, message: "Ingresá un motivo de hasta 120 caracteres." };

  let cents: number;
  try {
    cents = parseHouseChipAssignment(String(form.get("amount") ?? ""));
  } catch (error) {
    return { ok: false, message: (error as Error).message };
  }
  try {
    const assigned = await supabaseRequest<boolean>("/rest/v1/rpc/assign_house_chips", "service", {
      target_casino: casino, actor: session.profile.id, cents, note, request_ref: reference,
    });
    return assigned
      ? { ok: true, message: "Fichas asignadas." }
      : { ok: false, message: "No se pudo asignar. Revisá que la casa esté activa." };
  } catch (error) {
    if (error instanceof Error && error.message === "Supabase HTTP 422")
      return { ok: false, message: "La asignación supera el máximo que puede registrar la cuenta." };
    return { ok: false, message: "No se pudo confirmar la asignación. Reintentá con los mismos datos." };
  }
}
