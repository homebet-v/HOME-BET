import Link from "next/link";
import { HouseGate } from "@/components/house-gate";
import { adminSession, publicHouseCatalog } from "@/lib/platform";
import { supabaseRequest } from "@/lib/supabase";
import { surfaceOrigin } from "@/lib/tenant";



const card = "house-admin-card overflow-hidden rounded-2xl border border-white/[0.08] bg-[#142440]";
const number = (value: number) => new Intl.NumberFormat("es-PY").format(value);

async function Overview({ slug }: { slug: string }) {
  const account = await adminSession(slug);
  if (!account) return null;
  const house = account.casino;
  const kairo = slug.toLowerCase().includes("kairo");
  const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN;
  const [games, [totals]] = await Promise.all([
    publicHouseCatalog(slug),
    supabaseRequest<{ players: number; balance_cents: number }[]>("/rest/v1/rpc/house_operation_totals", account.session.auth, { target_casino: house.id }),
  ]);
  const active = house.status === "active";
  const balance = totals?.balance_cents ?? 0;
  const playerCount = totals?.players ?? 0;
  return <div className={`flex flex-col gap-5 ${kairo ? "kairo-dashboard-bold" : ""}`} data-screen="admin-resumen">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><div className="mb-2 flex items-center gap-2"><span className={`text-[10px] tracking-[0.16em] text-slate-400 uppercase ${kairo ? "font-black" : "font-semibold"}`}>Mi casino / Resumen</span><span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] ${active ? "bg-emerald-400/10 text-emerald-300" : "bg-amber-400/10 text-amber-300"} ${kairo ? "font-black" : ""}`}><span className="size-1 rounded-full bg-current" />{active ? "Activo" : "Suspendido"}</span></div><h1 className={`text-2xl tracking-tight ${kairo ? "font-black" : "font-semibold"}`}>Tu casa, de un vistazo</h1><p className={`mt-2 text-xs leading-5 text-slate-400 ${kairo ? "font-extrabold" : ""}`}>Administrá {house.name} y prepará la experiencia de tus jugadores.</p></div>
      <a href={surfaceOrigin("casa", slug, root)} className={`rounded-lg border border-white/15 bg-white/[0.03] px-4 py-2.5 text-xs text-slate-200 transition hover:bg-white/10 ${kairo ? "font-extrabold" : "font-medium"}`}>Abrir mi casa ↗</a>
    </header>
    <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[
        { label: "Jugadores", value: number(playerCount), detail: "Registrados en esta casa", href: "/jugadores" },
        { label: "Saldo de jugadores", value: new Intl.NumberFormat("es-PY", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(balance / 100), detail: "Saldo según el historial de fichas", href: "/jugadores" },
        { label: "Juegos habilitados", value: number(games.length), detail: "Selección de tu casino", href: "/juegos" },
        { label: "Dominio de la casa", value: slug, detail: "Ver direcciones de acceso", href: "/dominio" },
      ].map((item) => <div key={item.label} className={`${card} px-4 py-3`}><dt className={`text-[11px] text-slate-400 ${kairo ? "font-extrabold" : "font-medium"}`}>{item.label}</dt><dd className={`mt-2 truncate text-xl tracking-tight text-slate-100 tabular-nums ${kairo ? "font-black" : "font-semibold"}`}>{item.value}</dd><p className={`mt-2 text-[10px] text-slate-400 ${kairo ? "font-bold" : ""}`}>{item.detail}</p><Link href={item.href} className={`mt-2 inline-block text-[10px] text-slate-300 hover:text-sky-300 ${kairo ? "font-extrabold" : ""}`}>Ver detalle →</Link></div>)}
    </dl>
    <section className={`${card} p-5`}><p className={`text-[10px] tracking-wider text-slate-400 uppercase ${kairo ? "font-extrabold" : ""}`}>Tu casa pública</p><h2 className={`mt-3 text-lg ${kairo ? "font-black" : "font-semibold"}`}>{house.name}</h2><p className={`mt-2 text-xs leading-6 text-slate-400 ${kairo ? "font-bold" : ""}`}>Revisá cómo se presenta tu casino a los jugadores.</p><a href={surfaceOrigin("casa", slug, root)} className={`mt-4 inline-block text-xs text-sky-200 hover:text-sky-100 ${kairo ? "font-extrabold" : ""}`}>Visitar casa ↗</a></section>
  </div>;
}
export default function AdminOverviewPage({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{(slug) => <Overview slug={slug} />}</HouseGate>;
}
