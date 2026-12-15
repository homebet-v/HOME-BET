import Link from "next/link";
import { HouseGate } from "@/components/house-gate";
import { NavIcon } from "@/components/nav-icon";
import { housePanelActivity, panelActivityCategories, panelActivityLabels } from "@/lib/house-panel-activity";
import { operationsSession } from "@/lib/platform";

export const metadata = { title: "Logs del panel · Mi casino" };

type Query = { tipo?: string | string[]; pagina?: string | string[] };
const date = new Intl.DateTimeFormat("es-PY", {
  dateStyle: "short", timeStyle: "medium", timeZone: "America/Asuncion",
});
const quantity = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2 });
const roles = { superadmin: "Homebet", casino_admin: "Administración", cashier: "Caja" };
const pageLink = "rounded-md border border-white/15 px-3 py-2 text-sm font-medium hover:bg-white/10";

function ActivityReference({ value }: { value: string }) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) return value;
  return <span className="whitespace-nowrap" title={value} aria-label={`ID ${value}`}>
    {value.slice(0, 8)}…{value.slice(-4)}
  </span>;
}

export default function HistoryPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Query> }) {
  return <HouseGate params={params}>{async (slug) => {
    const [account, query] = await Promise.all([operationsSession(slug), searchParams]);
    if (!account) return null;
    const category = typeof query.tipo === "string" && Object.hasOwn(panelActivityCategories, query.tipo) ? query.tipo : "";
    const requestedPage = typeof query.pagina === "string" && /^\d{1,7}$/.test(query.pagina) ? Number(query.pagina) : 1;
    const page = Math.max(1, requestedPage);
    const activity = await housePanelActivity(account.casino.id, account.session.auth,
      category, page, account.cashier ? account.session.profile.id : undefined).catch(() => null);
    const href = (type: string, nextPage = 1) => {
      const query = new URLSearchParams();
      if (type) query.set("tipo", type);
      if (nextPage > 1) query.set("pagina", String(nextPage));
      return query.size ? `/historial?${query}` : "/historial";
    };

    return <section className="space-y-4">
      <header className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-white/10 bg-[#22314a] text-sky-200"><NavIcon href="/historial" /></span>
        <div>
          <h1 className="text-xl font-bold">{account.cashier ? "Mis logs del panel" : "Logs del panel"}</h1>
          <p className="text-sm text-slate-300">{account.casino.name} · Hora de Paraguay</p>
        </div>
      </header>

      <nav aria-label="Tipo de actividad" className="flex flex-wrap gap-2">
        {[["", "Todas"], ...Object.entries(panelActivityCategories)].map(([type, label]) =>
          <Link key={type} href={href(type)} aria-current={type === category ? "page" : undefined}
            className={`rounded-md border px-3 py-2 text-sm font-medium ${type === category
              ? "border-indigo-400 bg-indigo-700 text-white"
              : "border-white/15 bg-[#18253a] text-slate-200 hover:bg-[#22314a]"}`}>
            {label}
          </Link>
        )}
      </nav>

      {!activity ? <p role="status" className="house-admin-card rounded-xl p-4 text-sm text-slate-300">El registro de actividad no está disponible por el momento.</p>
        : <div className="house-admin-card overflow-hidden rounded-xl border border-white/10">
          {activity.rows.length ? <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="bg-white/5 text-slate-300"><tr>
                <th scope="col" className="px-4 py-3">Fecha y hora</th>
                <th scope="col" className="px-4 py-3">Responsable</th>
                <th scope="col" className="px-4 py-3">Acción</th>
                <th scope="col" className="px-4 py-3">Jugador o registro</th>
              </tr></thead>
              <tbody>{activity.rows.map((entry) => <tr className="border-t border-white/10 align-top" key={entry.id}>
                <td className="whitespace-nowrap px-4 py-3"><time dateTime={entry.created_at}>{date.format(new Date(entry.created_at))}</time></td>
                <td className="px-4 py-3">
                  <p className="font-medium">{entry.actor_name || (entry.actor_role ? roles[entry.actor_role] : "—")}</p>
                  {entry.actor_name && entry.actor_role && <p className="text-xs text-slate-400">{roles[entry.actor_role]}</p>}
                </td>
                <td className="px-4 py-3">
                  <p className="font-semibold">{panelActivityLabels[entry.action] ?? entry.action}</p>
                  <p className="text-xs text-slate-400">{panelActivityCategories[entry.category]}</p>
                </td>
                <td className="px-4 py-3">
                  <p className={entry.target_name ? "font-medium" : "text-slate-300"}>
                    {entry.target_name || <ActivityReference value={entry.target_id ?? "—"} />}
                  </p>
                  {entry.amount_cents !== null && <p className="text-slate-200">{quantity.format(entry.amount_cents / 100)} fichas</p>}
                  {entry.detail && <p className="text-xs text-slate-400"><ActivityReference value={entry.detail} /></p>}
                </td>
              </tr>)}</tbody>
            </table>
          </div> : <p className="px-4 py-6 text-sm text-slate-300">No hay actividad registrada en esta vista.</p>}
          {(page > 1 || activity.hasMore) && <nav aria-label="Páginas de los logs" className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-4 py-3">
            <span className="text-sm text-slate-300">Página {page}</span>
            <div className="flex gap-2">
              {page > 1 && <Link className={pageLink} href={href(category, page - 1)}>Anterior</Link>}
              {activity.hasMore && <Link className={pageLink} href={href(category, page + 1)}>Siguiente</Link>}
            </div>
          </nav>}
        </div>}
    </section>;
  }}</HouseGate>;
}
