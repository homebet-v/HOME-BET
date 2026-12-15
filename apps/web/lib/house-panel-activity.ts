import "server-only";

import { supabaseRequest } from "./supabase";

export const panelActivityCategories = {
  funds: "Fichas y pagos",
  players: "Jugadores",
  messages: "Mensajes",
  settings: "Configuración",
  access: "Accesos",
} as const;

type Category = keyof typeof panelActivityCategories;
type AccessAction = "signed_in" | "signed_out" | "password_changed" | "identity_opened" | "receipt_opened" | "withdrawal_opened";

export const panelActivityLabels: Readonly<Record<string, string>> = {
  deposit_reviewing: "Carga en revisión",
  deposit_accepted: "Carga aprobada",
  deposit_rejected: "Carga rechazada",
  manual_deposit: "Carga manual",
  withdrawal_reviewing: "Retiro en revisión",
  withdrawal_accepted: "Retiro pagado",
  withdrawal_rejected: "Retiro rechazado",
  manual_withdrawal: "Retiro manual",
  chips_adjusted: "Ajuste de fichas",
  house_chips_assigned: "Fichas asignadas a la casa",
  player_verified: "Jugador verificado",
  player_denied: "Verificación denegada",
  player_rejected: "Verificación rechazada",
  player_pending: "Verificación pendiente",
  player_updated: "Datos del jugador editados",
  restriction_changed: "Bloqueo actualizado",
  player_note_saved: "Nota administrativa guardada",
  player_support_started: "Ingreso como usuario",
  message_sent: "Mensaje enviado",
  message_edited: "Mensaje editado",
  thread_resolved: "Conversación resuelta",
  thread_reopened: "Conversación reabierta",
  cashier_enabled: "Acceso de cajero habilitado",
  cashier_password_changed: "Contraseña de cajero cambiada",
  cashier_suspended: "Cajero suspendido",
  cashier_reactivated: "Cajero reactivado",
  cashier_plan_created: "Plan de cajero creado",
  bonus_created: "Bono creado",
  bonus_updated: "Bono editado",
  cashback_enabled: "Reglas de cashback guardadas con cashback activo",
  cashback_disabled: "Reglas de cashback guardadas con cashback desactivado",
  game_enabled: "Juego habilitado",
  game_disabled: "Juego deshabilitado",
  deposit_account_saved: "Cuenta de cargas guardada",
  welcome_popup_created: "Anuncio de bienvenida creado",
  welcome_popup_created_active: "Anuncio de bienvenida creado y habilitado",
  welcome_popup_enabled: "Anuncio de bienvenida habilitado",
  welcome_popup_disabled: "Anuncio de bienvenida desactivado",
  welcome_popup_updated: "Anuncio de bienvenida editado",
  lobby_banners_published: "Banners del inicio publicados",
  signed_in: "Inicio de sesión en el panel",
  signed_out: "Cierre de sesión en el panel",
  password_changed: "Contraseña de usuario cambiada",
  identity_opened: "Documento del jugador consultado",
  receipt_opened: "Comprobante de carga consultado",
  withdrawal_opened: "Datos del retiro consultados",
};

type ActivityRow = {
  id: number;
  created_at: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: "superadmin" | "casino_admin" | "cashier" | null;
  category: Category;
  action: string;
  target_name: string | null;
  target_id: string | null;
  detail: string | null;
  amount_cents: number | null;
};

export const panelActivityPageSize = 25;

export async function housePanelActivity(casinoId: string, auth: { token: string }, category: string, page: number, actorId?: string) {
  const query = new URLSearchParams({
    select: "id,created_at,actor_id,actor_name,actor_role,category,action,target_name,target_id,detail,amount_cents",
    casino_id: `eq.${casinoId}`,
    order: "created_at.desc,id.desc",
    limit: String(panelActivityPageSize + 1),
    offset: String((page - 1) * panelActivityPageSize),
  });
  if (Object.hasOwn(panelActivityCategories, category)) query.set("category", `eq.${category}`);
  if (actorId) query.set("actor_id", `eq.${actorId}`);
  const rows = await supabaseRequest<ActivityRow[]>(`/rest/v1/house_panel_activity?${query}`, auth);
  return { rows: rows.slice(0, panelActivityPageSize), hasMore: rows.length > panelActivityPageSize };
}

export async function recordHousePanelAccess(house: string, actor: string, action: AccessAction, subject?: string) {
  try {
    await supabaseRequest("/rest/v1/rpc/record_house_panel_access", "service", {
      house, actor, event_action: action, subject: subject ?? null,
    });
  } catch (error) {
    // Auth and Storage are separate from Postgres. Keep completed actions usable.
    console.error("Could not record panel access", action, error instanceof Error ? error.message : "");
  }
}
