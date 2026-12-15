import Image from "next/image";
import Link from "next/link";
import { HouseGate } from "@/components/house-gate";
import { NavIcon } from "@/components/nav-icon";
import { formatChips } from "@/lib/house-chips";
import { houseChipBalance, operationsSession, publicHouseCatalog } from "@/lib/platform";
import { supabaseRequest } from "@/lib/supabase";
import { surfaceOrigin } from "@/lib/tenant";

const card = "house-admin-card min-w-0 rounded-2xl border border-white/10 bg-[#142440]";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300";
const quantity = new Intl.NumberFormat("es-PY");
const playerChips = new Intl.NumberFormat("es-PY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const month = new Intl.DateTimeFormat("es-PY", { month: "long", year: "numeric", timeZone: "America/Asuncion" });

type MonthlyResults = {
  month_start: string;
  game_net_cents: string;
  paid_withdrawal_cents: string;
  deposit_bonus_cents: string;
};

function MonthlyResultsCards({ results, kairo }: { results: MonthlyResults | undefined; kairo: boolean }) {
  const net = results ? BigInt(results.game_net_cents) : null;
  const metrics = [
    { label: "Ganancia neta de la casa", cents: net, detail: "Apuestas menos premios de jugadas cerradas", icon: "/fichas", showMascot: kairo,
      color: net === null || net === BigInt(0) ? "text-slate-100" : net > BigInt(0) ? "text-[#22d66a]" : "text-[#ff555f]" },
    { label: "Retiros netos del mes", cents: results ? BigInt(results.paid_withdrawal_cents) : null,
      detail: "Total de retiros pagados", icon: "/retiros", color: "text-[#ff555f]" },
    { label: "Bonos otorgados", cents: results ? BigInt(results.deposit_bonus_cents) : null,
      detail: "Fichas de bono acreditadas en cargas", icon: "/bonos", color: "text-slate-100" },
  ];

  return <section aria-labelledby="house-monthly-title" className="space-y-3">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="house-monthly-title" className="font-semibold">Resultados del mes</h2>
      {results && <time dateTime={results.month_start} className="text-sm text-slate-300 capitalize">
        {month.format(new Date(results.month_start))}
      </time>}
    </div>
    <dl className={`grid gap-3 ${kairo ? "lg:grid-cols-3" : "md:grid-cols-3"}`}>
      {metrics.map(({ label, cents, detail, icon, color, showMascot }) => <div key={label}
        className={`${card} p-4 ${showMascot ? "relative min-h-38 py-6 [--net-mascot-offset:clamp(0px,calc(48%-10.5rem),9rem)] pr-[calc(clamp(7.5rem,39vw,13.5rem)+var(--net-mascot-offset))] lg:[--net-mascot-offset:0px] lg:pr-32 xl:pr-39" : ""}`}>
        <dt className="flex items-start justify-between gap-2 text-sm font-semibold text-slate-200">
          {label}<NavIcon href={icon} className={`text-sky-300 ${showMascot ? "absolute top-4 right-4" : ""}`} />
        </dt>
        <dd className={`mt-2 text-2xl font-bold tracking-tight wrap-break-word tabular-nums ${color}`}>
          {cents === null ? <span className="text-sm text-slate-300">No disponible</span>
            : <>{formatChips(cents)} <span className="block text-xs font-medium tracking-normal text-slate-300">fichas</span></>}
        </dd>
        <dd className="mt-1 text-xs text-slate-400">{detail}</dd>
        {showMascot && <Image src="/images/kairobet/anubis-net-gains.webp" width={480} height={456} alt="" unoptimized
          className="pointer-events-none absolute right-[calc(0.5rem+var(--net-mascot-offset))] bottom-0 h-[calc(100%+3rem)] w-[clamp(6.5rem,37vw,12.5rem)] select-none object-contain object-bottom-right drop-shadow-[0_0_10px_#0008] lg:w-28 xl:w-35" />}
      </div>)}
    </dl>
  </section>;
}

async function Overview({ slug }: { slug: string }) {
  const account = await operationsSession(slug);
  if (!account) return null;
  const { casino: house, session } = account;
  if (account.cashier) {
    const [available, used] = await Promise.all([
      houseChipBalance(slug),
      supabaseRequest<number | null>("/rest/v1/rpc/cashier_credits_today", session.auth, { target_casino: house.id }),
    ]);
    const metrics = [
      { label: "Disponible en la casa", cents: available },
      { label: "Acreditado hoy", cents: used },
    ];
    return <section className="space-y-4">
      <header>
        <p className="text-sm text-slate-300">Cajero de la casa · {house.name}</p>
        <h1 className="text-2xl font-bold sm:text-3xl">Caja de {account.cashier.name}</h1>
      </header>
      <dl className="grid gap-3 sm:grid-cols-2">
        {metrics.map(({ label, cents }) => <div key={label} className={`${card} p-3 sm:p-4`}>
          <dt className="text-xs text-slate-300">{label}</dt>
          <dd className="mt-1 font-bold wrap-break-word tabular-nums">{cents === null ? "Saldo no disponible" : formatChips(cents) + " fichas"}</dd>
        </div>)}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Link href="/cargas" className={`rounded-lg bg-sky-400 px-4 py-2.5 text-sm font-bold text-slate-950 ${focus}`}>Ir a Cargas</Link>
        <Link href="/retiros" className={`${card} px-4 py-2.5 text-sm font-semibold ${focus}`}>Ir a Retiros</Link>
      </div>
    </section>;
  }
  const [games, [totals], available, [monthlyResults]] = await Promise.all([
    publicHouseCatalog(slug),
    supabaseRequest<{ players: number; balance_cents: number }[]>(
      "/rest/v1/rpc/house_operation_totals", session.auth, { target_casino: house.id },
    ),
    houseChipBalance(slug),
    supabaseRequest<MonthlyResults[]>("/rest/v1/rpc/house_monthly_results", session.auth, { target_casino: house.id }).catch(() => []),
  ]);
  const active = house.status === "active";
  const kairo = slug.toLowerCase().includes("kairo");
  const metrics = [
    { label: "Jugadores", value: quantity.format(totals?.players ?? 0), href: "/jugadores" },
    { label: "Saldo de jugadores", value: playerChips.format((totals?.balance_cents ?? 0) / 100), href: "/jugadores" },
    { label: "Juegos habilitados", value: quantity.format(games.length), href: "/juegos" },
    { label: "Dominio de la casa", value: house.slug, href: "/dominio" },
  ];

  return <div className={`flex flex-col gap-4 ${kairo ? "kairo-dashboard-bold" : ""}`} data-screen="admin-resumen">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          <p className="text-[11px] font-semibold tracking-[0.13em] text-slate-400 uppercase">Mi casino / Resumen</p>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${active ? "bg-emerald-400/10 text-emerald-300" : "bg-amber-400/10 text-amber-200"}`}>
            <span className="size-1 rounded-full bg-current" aria-hidden="true" />{active ? "Activo" : "Suspendido"}
          </span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight wrap-break-word sm:text-3xl">{house.name}</h1>
      </div>
      <a href={surfaceOrigin("casa", slug, process.env.NEXT_PUBLIC_ROOT_DOMAIN)} className={`rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold hover:bg-white/10 ${focus}`}>
        Abrir mi casa <span aria-hidden="true">↗</span>
      </a>
    </header>

    <section aria-labelledby="house-chip-title" className={`${card} items-end gap-4 bg-linear-to-br from-sky-500/12 via-sky-500/4 to-transparent p-4 sm:p-5 ${kairo
      ? "grid grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_auto_auto]"
      : "flex flex-wrap justify-between"}`}>
      <div className="flex min-w-0 items-start gap-3 sm:gap-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-400/15 text-sky-200 sm:size-12">
          <NavIcon href="/fichas" className="size-5 sm:size-6" />
        </span>
        <div className="min-w-0">
          <h2 id="house-chip-title" className="text-sm font-semibold text-sky-200">Fichas de la casa</h2>
          <p className="mt-1 text-2xl font-bold tracking-tight wrap-break-word tabular-nums text-white sm:text-3xl">
            {available === null ? "Saldo no disponible" : <><span className="text-[#f2c66c]">{formatChips(available)}</span> <span className="text-sm font-medium tracking-normal text-slate-300">fichas</span></>}
          </p>
          {available !== null && <p className="mt-1 text-xs text-slate-300">
            {active ? (available === 0 ? "Home puede asignar fichas a esta casa." : "Disponibles para acreditar a jugadores.") : "Saldo de la cuenta de la casa suspendida."}
          </p>}
        </div>
      </div>
      {kairo && <div className="pointer-events-none relative col-start-2 row-span-2 row-start-1 w-[clamp(5.5rem,35vw,15rem)] self-stretch select-none lg:row-span-1 lg:w-48 xl:w-56">
        <Image src="/images/kairobet/anubis-dashboard.webp" width={480} height={403} alt="" unoptimized
          className="absolute right-0 -bottom-4 h-[calc(100%+3.25rem)] w-full object-contain object-bottom-right drop-shadow-[0_0_10px_#0008] sm:-bottom-5 sm:h-[calc(100%+3.75rem)]" />
      </div>}
      <Link href="/cargas" className={`justify-self-start rounded-xl border border-sky-400/25 bg-sky-400/10 px-4 py-2.5 text-sm font-semibold text-sky-100 hover:bg-sky-400/20 ${focus}`}>
        Ir a Cargas <span aria-hidden="true">→</span>
      </Link>
    </section>

    <MonthlyResultsCards results={monthlyResults} kairo={kairo} />

    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {metrics.map(({ label, value, href }) => <Link key={label} href={href} className={`${card} group flex flex-col gap-2 px-3 py-3 hover:bg-sky-600/10 sm:px-4 ${focus}`}>
        <span className="flex items-start justify-between gap-1 text-xs font-semibold text-slate-300">
          {label}<span className="shrink-0 text-sky-300 group-hover:text-sky-100" aria-hidden="true">→</span>
        </span>
        <span className="text-lg font-bold tracking-tight wrap-break-word tabular-nums text-slate-100 sm:text-xl">{value}</span>
      </Link>)}
    </div>
  </div>;
}

export default function AdminOverviewPage({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{(slug) => <Overview slug={slug} />}</HouseGate>;
}
