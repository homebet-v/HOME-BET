"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { saveCashierAccess, setCashierSuspension } from "@/lib/cashier-actions";
import { cashierEvents, cashierModes, cashierStatus, type Cashier, type CashierEvent, type CashierMode } from "@/lib/cashiers";
import { NavIcon } from "./nav-icon";

const card = "house-admin-card min-w-0 rounded-xl border border-white/10 bg-[#142440]";
const input = "min-h-11 w-full min-w-0 rounded-lg border border-slate-500/50 bg-[#0b152c] px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#233454] px-3 py-2 text-sm font-semibold text-slate-100 hover:bg-[#30456b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:opacity-60";
const primary = button + " border-[#6250e0] bg-[#4530cb] hover:bg-[#5340d8]";
const numericLimit = { type: "number", min: 1, max: 999999999999, step: 1 } as const;
const quantities = new Intl.NumberFormat("es-PY");
const dates = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion" });
const displayDate = (value: string | null) => value ? dates.format(new Date(value)) : "—";
const chips = (value: number | null) => value === null ? "Sin configurar" : quantities.format(value) + " fichas";
const sections = ["Resumen", "Acceso y permisos", "Actividad"] as const;
type Section = (typeof sections)[number];

function Status({ cashier }: { cashier: Cashier }) {
  const status = cashierStatus(cashier);
  const tone = { Activo: "bg-emerald-950 text-emerald-200", Suspendido: "bg-rose-950 text-rose-200", Pendiente: "bg-amber-950 text-amber-200" }[status];
  return <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{status}</span>;
}

function PasswordFields({ initial }: { initial: boolean }) {
  return <div className="grid gap-3 sm:grid-cols-2">
    <label className="grid content-start gap-1.5 text-sm">
      {initial ? "Contraseña inicial" : "Nueva contraseña"}
      <input className={input} required type="password" name="password" autoComplete="new-password" minLength={8} maxLength={72} />
      <span className="text-xs text-slate-400">Entre 8 y 72 caracteres.</span>
    </label>
    <label className="grid content-start gap-1.5 text-sm">
      Confirmar contraseña
      <input className={input} required type="password" name="confirmation" autoComplete="new-password" minLength={8} maxLength={72} />
    </label>
  </div>;
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0">
    <dt className="text-xs text-slate-400">{label}</dt>
    <dd className="mt-0.5 text-sm font-medium wrap-break-word">{value}</dd>
  </div>;
}

export function CashierEditor({ cashiers, events, active }: { cashiers: Cashier[]; events: CashierEvent[]; active: boolean }) {
  const [view, setView] = useState<"list" | "create" | "profile">("list");
  const [selectedId, setSelectedId] = useState("");
  const [section, setSection] = useState<Section>("Resumen");
  const [mode, setMode] = useState<CashierMode>("internal");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [editingPassword, setEditingPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState({ ok: true, message: "" });
  const title = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);
  const cashier = cashiers.find((item) => item.id === selectedId);
  const modeDetails = cashierModes[cashier?.mode ?? mode];
  const term = search.trim().toLocaleLowerCase("es-PY");
  const listed = cashiers.filter((item) =>
    (!filter || cashierStatus(item) === filter) &&
    [item.name, item.email, item.business_name].some((value) => value?.toLocaleLowerCase("es-PY").includes(term)),
  );

  useEffect(() => {
    if (mounted.current) title.current?.focus();
    mounted.current = true;
  }, [view, selectedId]);

  function navigate(next: typeof view, id = "", tab: Section = "Resumen") {
    setFeedback({ ok: true, message: "" });
    setEditingPassword(false);
    setMode("internal");
    setSelectedId(id);
    setSection(tab);
    setView(next);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setFeedback({ ok: true, message: "" });
    try {
      const result = await saveCashierAccess(data);
      if (result.id) navigate("profile", result.id, "Acceso y permisos");
      setFeedback(result);
    } catch {
      setFeedback({ ok: false, message: "No se pudo conectar. Volvé a intentar." });
    } finally {
      setPending(false);
    }
  }

  async function changeStatus(target: Cashier) {
    setPending(true);
    setFeedback({ ok: true, message: "" });
    try {
      setFeedback(await setCashierSuspension(target.id, !target.suspended_at));
    } catch {
      setFeedback({ ok: false, message: "No se pudo conectar. Volvé a intentar." });
    } finally {
      setPending(false);
    }
  }

  const feedbackView = feedback.message && <p role={feedback.ok ? "status" : "alert"}
    className={`rounded-lg border px-3 py-2 text-sm ${feedback.ok ? "border-emerald-400/25 bg-emerald-950 text-emerald-200" : "border-rose-400/25 bg-rose-950 text-rose-200"}`}>{feedback.message}</p>;

  return <section className="grid min-w-0 gap-3 sm:gap-4" data-screen="admin-cajeros">
    {view !== "list" && <button type="button" disabled={pending} onClick={() => navigate("list")}
      className="min-h-10 w-fit pr-2 text-sm font-semibold text-sky-200 hover:text-white">← Volver a Cajeros</button>}
    <header className="flex min-w-0 flex-wrap items-center justify-between gap-2 sm:gap-3">
      <div className="min-w-0">
        <h1 ref={title} tabIndex={-1} className="text-2xl font-bold tracking-tight wrap-break-word sm:text-3xl">
          {view === "create" ? "Crear cajero" : view === "profile" ? cashier?.name ?? "Perfil del cajero" : "Cajeros"}
        </h1>
        <p className="mt-1 text-sm text-slate-300">
          {view === "create" ? "Asigná el correo de acceso y la contraseña desde el panel." : view === "profile" ? cashier && modeDetails.label : "Equipo de la casa"}
        </p>
      </div>
      {view === "list" && active && <button type="button" className={primary} onClick={() => navigate("create")}>
        <NavIcon className="size-4" href="/admin/cajeros" /> Crear cajero
      </button>}
      {view === "profile" && cashier && <Status cashier={cashier} />}
    </header>
    {!active && <p className="text-sm text-amber-200">La casa está suspendida. Podés consultar los perfiles.</p>}

    {view === "list" && <section className={card + " overflow-hidden"}>
      <div className="grid gap-2 border-b border-white/10 bg-white/5 p-2.5 sm:grid-cols-[minmax(0,1fr)_11rem_auto] sm:items-center sm:px-3">
        <input className={input} type="search" aria-label="Buscar cajeros" placeholder="Nombre, correo o comercio"
          value={search} onChange={(event) => setSearch(event.target.value)} />
        <select className={input} aria-label="Estado de acceso" value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="">Todos los estados</option><option>Activo</option><option>Pendiente</option><option>Suspendido</option>
        </select>
        <p role="status" className="px-1 text-xs text-slate-300">{listed.length} de {cashiers.length}</p>
      </div>
      {listed.length ? <ul className="divide-y divide-white/10">
        {listed.map((item) => <li key={item.id} className="house-admin-list-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-3 py-2.5 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,.8fr)_auto] sm:gap-x-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold wrap-break-word">{item.name}</p>
            <p className="text-xs wrap-break-word text-slate-400">{item.email}</p>
          </div>
          <div className="order-3 min-w-0 sm:order-0">
            <p className="text-xs font-medium text-slate-200 sm:text-sm">{cashierModes[item.mode].label}</p>
            <p className="text-xs text-slate-400">{item.last_login_at ? "Último ingreso " + displayDate(item.last_login_at) : "Sin ingresos"}</p>
          </div>
          <div className="justify-self-end sm:justify-self-start"><Status cashier={item} /></div>
          <button type="button" className={button + " order-4 justify-self-end sm:order-0"}
            aria-label={`Ver perfil de ${item.name}`} onClick={() => navigate("profile", item.id)}>Ver perfil <span aria-hidden="true">›</span></button>
        </li>)}
      </ul> : <p className="p-4 text-sm text-slate-300">{cashiers.length ? "No hay cajeros para esa búsqueda." : "Todavía no hay cajeros en esta casa."}</p>}
    </section>}

    {view === "create" && active && <form className={card + " grid gap-4 p-3 sm:p-4"} onSubmit={save}>
      <label className="grid gap-1.5 text-sm sm:max-w-sm">
        Tipo de cajero
        <select name="mode" className={input} value={mode} onChange={(event) => setMode(event.target.value as CashierMode)}>
          {Object.entries(cashierModes).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
        </select>
      </label>
      <dl className="grid gap-3 rounded-lg border border-white/10 bg-white/5 p-3 sm:grid-cols-2">
        <Detail label="Fondos para operar" value={modeDetails.funds} />
        <Detail label="Responsable de pagos" value={modeDetails.payer} />
      </dl>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid content-start gap-1.5 text-sm">Nombre completo<input name="name" required maxLength={80} className={input} /></label>
        <label className="grid gap-1.5 text-sm">Correo de acceso
          <input name="email" type="email" required maxLength={254} className={input} placeholder="cajero01@casa.example" autoComplete="off" />
          <span className="text-xs text-slate-400">Se usa como usuario. Puede ser un correo inventado.</span>
        </label>
        <label className="grid gap-1.5 text-sm">Teléfono (opcional)<input name="phone" type="tel" maxLength={32} className={input} /></label>
        {modeDetails.limit && <label className="grid gap-1.5 text-sm">{modeDetails.limit} (fichas)<input name="limit" {...numericLimit} required className={input} /></label>}
      </div>
      {mode === "affiliate" && <div className="grid gap-3 border-t border-white/10 pt-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm">Nombre comercial<input name="business" required maxLength={60} className={input} /></label>
        <label className="grid gap-1.5 text-sm">Precio de acceso (PYG, opcional)<input name="price" {...numericLimit} className={input} /></label>
        <label className="grid gap-1.5 text-sm sm:col-span-2">Referencia del acuerdo (opcional)<input name="agreement" maxLength={120} className={input} /></label>
      </div>}
      <div className="border-t border-white/10 pt-3"><PasswordFields initial /></div>
      {feedbackView}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primary} disabled={pending}>{pending ? "Guardando…" : "Crear cuenta activa"}</button>
        <button type="button" className={button} disabled={pending} onClick={() => navigate("list")}>Cancelar</button>
      </div>
    </form>}

    {view === "profile" && cashier && <>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Secciones del perfil">
        {sections.map((item) => <button key={item} type="button" aria-pressed={item === section}
          disabled={pending} className={item === section ? primary : button}
          onClick={() => { setEditingPassword(false); setFeedback({ ok: true, message: "" }); setSection(item); }}>{item}</button>)}
      </div>
      {feedbackView}
      <section className={card + " grid gap-3 p-3 sm:p-4"}>
        {section === "Resumen" && <>
          <h2 className="font-semibold">Ficha del cajero</h2>
          <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            <Detail label="Correo de acceso" value={cashier.email} />
            <Detail label="Teléfono" value={cashier.phone || "Sin registrar"} />
            <Detail label="Alta" value={displayDate(cashier.created_at)} />
            <Detail label="Jugadores asignables" value={modeDetails.scope} />
            <Detail label="Fondos para operar" value={modeDetails.funds} />
            <Detail label="Responsable de pagos" value={modeDetails.payer} />
            {modeDetails.limit && <Detail label={modeDetails.limit} value={chips(cashier.chip_limit)} />}
            {cashier.mode === "affiliate" && <>
              <Detail label="Nombre comercial" value={cashier.business_name || "Sin registrar"} />
              <Detail label="Referencia del acuerdo" value={cashier.agreement || "Sin registrar"} />
              <Detail label="Precio de acceso" value={cashier.access_price_pyg ? quantities.format(cashier.access_price_pyg) + " PYG" : "Sin cargo configurado"} />
            </>}
          </dl>
        </>}
        {section === "Acceso y permisos" && <>
          <h2 className="font-semibold">Acceso al panel</h2>
          <dl className="grid gap-3 sm:grid-cols-2">
            <Detail label="Correo de acceso" value={cashier.email} />
            <Detail label="Último ingreso" value={cashier.last_login_at ? displayDate(cashier.last_login_at) : "Sin ingresos"} />
            <Detail label="Último cambio de contraseña" value={cashier.password_changed_at ? displayDate(cashier.password_changed_at) : "Sin cambios registrados"} />
          </dl>
          {!cashier.auth_user_id && <p className="text-sm text-amber-200">Definí una contraseña inicial para habilitar este perfil.</p>}
          {active && !editingPassword && <div className="flex flex-wrap gap-2">
            <button className={primary} type="button" disabled={pending} onClick={() => setEditingPassword(true)}>
              {cashier.auth_user_id ? "Cambiar contraseña" : "Habilitar acceso"}
            </button>
            {cashier.auth_user_id && <button className={button} type="button" disabled={pending} onClick={() => void changeStatus(cashier)}>
              {cashier.suspended_at ? "Reactivar acceso" : "Suspender acceso"}
            </button>}
          </div>}
          {active && editingPassword && <form className="grid gap-3 border-t border-white/10 pt-3" onSubmit={save}>
            <input type="hidden" name="cashierId" value={cashier.id} />
            <PasswordFields initial={!cashier.auth_user_id} />
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={primary} disabled={pending}>{pending ? "Guardando…" : "Guardar contraseña"}</button>
              <button type="button" className={button} disabled={pending} onClick={() => setEditingPassword(false)}>Cancelar</button>
            </div>
          </form>}
        </>}
        {section === "Actividad" && <>
          <h2 className="font-semibold">Actividad reciente de acceso</h2>
          <ul className="divide-y divide-white/10 text-sm">
            {events.filter((event) => event.cashier_id === cashier.id).map((event) => <li key={event.id} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2">
              <div><p className="font-semibold">{cashierEvents[event.kind]}</p><p className="text-xs text-slate-400">{event.actor_name}</p></div>
              <time dateTime={event.created_at} className="text-xs text-slate-300">{displayDate(event.created_at)}</time>
            </li>)}
          </ul>
          {!events.some((event) => event.cashier_id === cashier.id) && <p className="text-sm text-slate-300">No hay cambios de acceso recientes.</p>}
        </>}
      </section>
    </>}
  </section>;
}
