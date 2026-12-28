import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AssignHouseAdminForm } from "@/components/assign-house-admin-form";
import { DataSkeleton } from "@/components/data-skeleton";
import { CasinoChipTab, CasinoStatusForm } from "@/components/home-casino-sheet";
import { chipStatuses } from "@/components/home-chip-accounts";
import { PanelTabs } from "@/components/panel-tabs";
import { homeCasinoAdmins, homeCasinoRows } from "@/lib/home-casinos";
import { houseChipAssignments } from "@/lib/house-chip-actions";
import { formatChips as chips } from "@/lib/house-chips";
import { homeSession } from "@/lib/platform";

type Tab = "resumen" | "fichas" | "admins" | "dominios" | "estado";
const tabs = [["resumen", "Resumen"], ["fichas", "Fichas"], ["admins", "Administradores"], ["dominios", "Dominios"], ["estado", "Estado"]] as const;
const card = "rounded-2xl border border-[#2c263b] bg-[#191823]";
const day = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeZone: "America/Asuncion" });
const moment = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion" });

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return { title: `${(await params).slug} · Casinos · Homebet` };
}

async function HouseSheet({ slug, tab }: { slug: string; tab?: string }) {
  const session = await homeSession();
  if (!session) return null;
  const house = (await homeCasinoRows(session.auth)).find(row => row.slug === slug);
  if (!house) notFound();
  const [admins, history] = await Promise.all([
    homeCasinoAdmins(house.id).catch(() => null),
    houseChipAssignments(house.id).catch(() => null),
  ]);
  const active = house.status === "active";
  const lowChips = house.chipStatus === "low" || house.chipStatus === "empty";
  const initial = tabs.find(([id]) => id === tab)?.[0] ?? "resumen";

  const domains = <dl className="grid grid-cols-[minmax(0,130px)_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-sm">
    <dt className="text-[#a5a0b9]">Casa de jugadores</dt><dd><a href={house.casaUrl} className="break-all text-violet-200 hover:text-white">{house.casa}</a></dd>
    <dt className="text-[#a5a0b9]">Panel</dt><dd><a href={house.panelUrl} className="break-all text-violet-200 hover:text-white">{house.panel}</a></dd>
  </dl>;

  const summary = <div className="flex flex-col gap-4">
    {lowChips && active && <p role="status" className="rounded-xl border border-amber-300/35 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">
      {chipStatuses[house.chipStatus].label}: le quedan {chips(house.availableCents)} fichas para cargar a jugadores.
    </p>}
    <section aria-label="Datos clave" className="flex flex-wrap gap-3">
      <Stat label="Fichas disponibles" value={chips(house.availableCents)} hint="para cargar a jugadores" warn={lowChips && active} />
      <Stat label="Asignado por Home" value={chips(house.assignedCents)} hint="en total" />
      <Stat label="En jugadores" value={chips(house.playerCents)} hint="saldo de sus jugadores" />
      <Stat label="Juegos activos" value={String(house.games)} hint="del catálogo de Home" />
    </section>
    <div className="flex flex-wrap items-start gap-4">
      <section aria-labelledby="sum-domains" className={`${card} flex min-w-0 flex-[1_1_380px] flex-col gap-3 p-5`}>
        <h2 id="sum-domains" className="font-semibold">Dominios</h2>{domains}
      </section>
      <section aria-labelledby="sum-chips" className={`${card} flex min-w-0 flex-[1_1_380px] flex-col gap-3 p-5`}>
        <h2 id="sum-chips" className="font-semibold">Últimas asignaciones de Home</h2>
        {history?.length ? <ol className="flex flex-col gap-2.5 text-sm">
          {history.slice(0, 4).map(entry => <li key={entry.id} className="flex flex-wrap justify-between gap-x-3">
            <span className="tabular-nums">+{chips(entry.amount_cents)} fichas</span>
            <span className="min-w-0 text-[#a5a0b9] wrap-break-word">{moment.format(new Date(entry.created_at))} · {entry.reason}</span>
          </li>)}
        </ol> : <p className="text-sm text-[#b9b3c9]">{history ? "Todavía no hay asignaciones." : "No se pudieron consultar las asignaciones."}</p>}
      </section>
    </div>
  </div>;

  const adminsPanel = <div className="flex flex-wrap items-start gap-4">
    <section aria-labelledby="admins-title" className={`${card} flex min-w-0 flex-[2_1_460px] flex-col gap-3 p-5`}>
      <h2 id="admins-title" className="font-semibold">Administradores del panel</h2>
      {admins === null ? <p className="text-sm text-amber-200">No se pudieron consultar los administradores.</p>
        : admins.length ? <ul className="divide-y divide-[#2c263b] text-sm">
          {admins.map(admin => <li key={admin.id} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-3">
            <span className="break-all">{admin.email}</span><span className="text-[#a5a0b9]">Desde {day.format(new Date(admin.since))}</span>
          </li>)}
        </ul> : <p className="text-sm text-[#b9b3c9]">Esta casa todavía no tiene administradores.</p>}
    </section>
    <div className="min-w-0 flex-[1_1_340px]"><AssignHouseAdminForm house={{ id: house.id, name: house.name }} title="Sumar administrador" /></div>
  </div>;

  return <div className="flex flex-col gap-5">
    <header className="flex flex-wrap items-center gap-4">
      <div aria-hidden="true" className="grid size-16 shrink-0 place-items-center rounded-2xl bg-[#2b1d47] text-2xl font-bold text-violet-200">{house.name.slice(0, 1).toUpperCase()}</div>
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-3xl font-bold wrap-break-word">{house.name}</h1>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${active ? "border-emerald-300/35 text-emerald-300" : "border-white/20 text-[#c9c3d6]"}`}>
            <span aria-hidden="true" className={`size-1.5 rounded-full ${active ? "bg-emerald-300" : "bg-[#8d87a0]"}`} />{active ? "Activa" : "Suspendida"}
          </span>
        </div>
        <p className="text-[13px] text-[#b9b3c9]">Slug <strong className="font-semibold text-white">{house.slug}</strong> · creada el {day.format(new Date(house.createdAt))}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <a href={house.casaUrl} className="inline-flex min-h-11 items-center rounded-xl border border-[#3a3350] px-4 text-sm hover:bg-white/5">Ver casa</a>
        <a href={house.panelUrl} className="inline-flex min-h-11 items-center rounded-xl border border-[#3a3350] px-4 text-sm hover:bg-white/5">Abrir panel</a>
      </div>
    </header>
    <PanelTabs<Tab> label="Secciones del casino" tabs={tabs} initial={initial} panels={{
      resumen: summary,
      fichas: <CasinoChipTab house={house} />,
      admins: adminsPanel,
      dominios: <section aria-labelledby="domains-title" className={`${card} flex max-w-3xl flex-col gap-3 p-5`}>
        <h2 id="domains-title" className="font-semibold">Dominios</h2>
        <p className="text-[13px] leading-6 text-[#b9b3c9]">El dominio es del casino, no de un juego. La casa de jugadores y el panel son dos direcciones del mismo nivel.</p>
        {domains}
      </section>,
      estado: <CasinoStatusForm key={house.status} house={house} />,
    }} />
  </div>;
}

function Stat({ label, value, hint, warn = false }: { label: string; value: string; hint: string; warn?: boolean }) {
  return <div className={`flex min-w-0 flex-[1_1_200px] flex-col gap-1 rounded-2xl border bg-[#191823] p-4 ${warn ? "border-amber-300/35" : "border-[#2c263b]"}`}>
    <span className="text-xs text-[#a5a0b9]">{label}</span>
    <strong className={`text-2xl font-bold break-words tabular-nums ${warn ? "text-amber-200" : ""}`}>{value}</strong>
    <span className="text-xs text-[#b9b3c9]">{hint}</span>
  </div>;
}

export default async function HouseSheetPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ pestana?: string | string[] }> }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  return <div className="flex flex-col gap-4" data-screen="home-casino">
    <nav aria-label="Ruta" className="flex gap-2 text-xs text-[#a5a0b9]">
      <Link href="/casas" className="text-violet-200 hover:text-white">Casinos</Link><span aria-hidden="true">/</span><span aria-current="page" className="text-white">{slug}</span>
    </nav>
    <Suspense fallback={<DataSkeleton label="Cargando casino" />}><HouseSheet slug={slug} tab={typeof query.pestana === "string" ? query.pestana : undefined} /></Suspense>
  </div>;
}
