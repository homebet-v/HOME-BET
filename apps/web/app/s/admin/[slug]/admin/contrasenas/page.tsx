import { HouseGate } from "@/components/house-gate";
import { HousePasswordReset } from "@/components/house-password-reset";
import {
  housePasswordUsersPath,
  passwordAccountDetail,
  passwordAccountName,
  passwordSearchTerm,
  type PasswordAccountRole,
} from "@/lib/house-passwords";
import { adminSession } from "@/lib/platform";
import { supabaseRequest } from "@/lib/supabase";

const field = "w-full rounded-lg border border-white/15 bg-slate-950 px-3 py-2";

type Row = { id: string; role: PasswordAccountRole; display_name: string | null; identity_number: string | null };

export const metadata = { title: "Contraseñas · Mi casino" };

async function panelEmail(id: string) {
  try {
    const user = await supabaseRequest<{ email?: string | null; user?: { email?: string | null } }>(
      `/auth/v1/admin/users/${id}`, "service",
    );
    return (user?.email ?? user?.user?.email ?? "").trim();
  } catch {
    return "";
  }
}

export default function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  return <HouseGate params={params}>{(slug) => <PasswordDesk slug={slug} searchParams={searchParams} />}</HouseGate>;
}

async function PasswordDesk({
  slug,
  searchParams,
}: {
  slug: string;
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const account = await adminSession(slug);
  if (!account) return null;
  const raw = (await searchParams).q;
  const query = passwordSearchTerm(Array.isArray(raw) ? raw[0] ?? "" : raw ?? "");
  const path = housePasswordUsersPath(account.casino.id, query);
  let rows: Row[] = [];
  let failed = false;
  if (!path) failed = true;
  else {
    try {
      const loaded = await supabaseRequest<Row[]>(path, account.session.auth);
      if (!Array.isArray(loaded)) failed = true;
      else rows = loaded.filter((row) => row.role === "player" || row.role === "casino_admin");
    } catch {
      failed = true;
    }
  }
  const emails = new Map<string, string>();
  await Promise.all(rows.filter((row) => row.role === "casino_admin").map(async (row) => {
    emails.set(row.id, await panelEmail(row.id));
  }));
  const users = rows.map((row) => ({
    id: row.id,
    name: passwordAccountName(row),
    role: row.role === "player" ? "Jugador" : "Administrador",
    detail: passwordAccountDetail({ ...row, email: emails.get(row.id) ?? "" }),
  }));

  return <section className="space-y-4">
    <header>
      <p className="text-[10px] tracking-widest text-slate-500 uppercase">Administración</p>
      <h1 className="mt-2 text-2xl font-semibold">Contraseñas</h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-400">Cambiá la contraseña de un jugador o de un administrador de esta casa. El jugador entra con su CI. El administrador, con su correo.</p>
    </header>
    <form action="/admin/contrasenas" className="flex max-w-xl flex-wrap items-end gap-3">
      <label className="grid min-w-0 flex-1 gap-1 text-sm">Buscar por nombre o CI
        <input name="q" defaultValue={query} maxLength={40} className={field} />
      </label>
      <button className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold">Buscar</button>
    </form>
    {failed ? <p className="text-sm text-amber-200">No se pudo cargar la lista. Volvé a intentar.</p> : users.length ? <>
      {users.length === 50 ? <p className="text-sm text-slate-300">Mostramos 50 usuarios. Afiná la búsqueda para ver el resto.</p> : null}
      <ul className="house-admin-card divide-y divide-white/10 rounded-xl border border-white/10 bg-[#142440] px-4">
        {users.map((user) => <li key={user.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
          <strong>{user.name}</strong>
          <span className="text-slate-300">{user.role}</span>
          {user.detail ? <span className="text-slate-400">{user.detail}</span> : null}
        </li>)}
      </ul>
      <HousePasswordReset users={users} />
    </> : <p className="text-sm text-slate-300">{query ? "No hay usuarios con ese dato." : "Todavía no hay usuarios en esta casa."}</p>}
  </section>;
}
