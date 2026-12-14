const accountId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const searchNoise = /[%*,.()\\"'`]/g;
const playerMail = /@players\.homebet\.example$/i;

export type PasswordAccountRole = "player" | "casino_admin";

export function passwordSearchTerm(raw: string) {
  return raw.replace(searchNoise, "").replace(/\s+/g, " ").trim().slice(0, 40);
}

export function passwordChangeError(password: string, confirmation: string) {
  if (password.length < 8 || password.length > 72) return "La contraseña tiene que tener entre 8 y 72 caracteres.";
  if (password !== confirmation) return "Las contraseñas no coinciden.";
  return null;
}

export function housePasswordUsersPath(casinoId: string, rawQuery: string) {
  if (!accountId.test(casinoId)) return null;
  const term = passwordSearchTerm(rawQuery);
  const filter = term
    ? `&or=(display_name.ilike.*${encodeURIComponent(term)}*,identity_number.ilike.*${encodeURIComponent(term)}*)`
    : "";
  return `/rest/v1/profiles?select=id,display_name,identity_number,role&casino_id=eq.${casinoId}&role=in.(player,casino_admin)&order=display_name.asc&limit=50${filter}`;
}

export function housePasswordUserPath(casinoId: string, userId: string, playerOnly = false) {
  if (!accountId.test(casinoId) || !accountId.test(userId)) return null;
  const role = playerOnly ? "eq.player" : "in.(player,casino_admin)";
  return `/rest/v1/profiles?select=id,role,display_name&id=eq.${userId}&casino_id=eq.${casinoId}&role=${role}&limit=1`;
}

export function passwordAccountName(account: { role: PasswordAccountRole; display_name: string | null }) {
  const name = (account.display_name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (name) return name;
  return account.role === "player" ? "Jugador sin nombre" : "Administrador";
}

export function passwordAccountDetail(account: {
  role: PasswordAccountRole;
  identity_number: string | null;
  email?: string | null;
}) {
  if (account.role === "player") return account.identity_number ? `CI ${account.identity_number}` : "";
  const email = (account.email ?? "").trim();
  if (!email || playerMail.test(email)) return "";
  return email;
}
