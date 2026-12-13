export const cashierModes = {
  internal: { label: "Cajero de la casa", funds: "Tesorería de la casa", payer: "Casa", scope: "Jugadores de la casa", limit: null },
  external: { label: "Cajero externo", funds: "Fichas asignadas por la casa", payer: "Casa", scope: "Cartera asignada", limit: "Cupo máximo" },
  affiliate: { label: "Afiliado con banca propia", funds: "Fichas compradas a la casa", payer: "Afiliado", scope: "Cartera asignada", limit: "Límite de saldo" },
} as const;

export type CashierMode = keyof typeof cashierModes;
export type Cashier = {
  id: string;
  name: string;
  email: string;
  mode: CashierMode;
  phone: string | null;
  business_name: string | null;
  agreement: string | null;
  access_price_pyg: number | null;
  chip_limit: number | null;
  created_at: string;
  auth_user_id: string | null;
  suspended_at: string | null;
  last_login_at: string | null;
  password_changed_at: string | null;
};

export const cashierEvents = {
  enabled: "Cuenta habilitada",
  password_changed: "Contraseña cambiada",
  suspended: "Acceso suspendido",
  reactivated: "Acceso reactivado",
} as const;

export type CashierEvent = {
  id: number;
  cashier_id: string;
  kind: keyof typeof cashierEvents;
  actor_name: string;
  created_at: string;
};

export function cashierStatus(cashier: Cashier) {
  if (!cashier.auth_user_id) return "Pendiente";
  return cashier.suspended_at ? "Suspendido" : "Activo";
}
