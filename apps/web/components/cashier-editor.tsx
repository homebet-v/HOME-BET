"use client";

import { saveCashierPlan } from "@/lib/house-operations-actions";
import { useState } from "react";

const modes = [
  { id: "internal", title: "Cajero de la casa", description: "Opera con la tesorería de la casa.", funds: "Tesorería de la casa", payments: "Casa, según permisos del cajero" },
  { id: "external", title: "Cajero externo", description: "Recibe fichas; la casa paga a los jugadores.", funds: "Disponible asignado al cajero", payments: "Casa" },
  { id: "affiliate", title: "Afiliado con banca propia", description: "Compra fichas y asume los pagos de su cartera.", funds: "Tesorería propia del afiliado", payments: "Afiliado" },
] as const;
const input = "w-full rounded-lg border border-slate-500/40 bg-[#0b152c] px-3 py-2.5 text-sm text-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-sky-400";

export function CashierEditor() {
  const [mode, setMode] = useState<(typeof modes)[number]["id"]>("internal");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const selected = modes.find((item) => item.id === mode)!;
  return <form className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_280px]" onChange={() => setNote("")} onSubmit={async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    try { setNote(await saveCashierPlan(data)); }
    catch { setNote("No se pudo guardar el perfil."); }
    finally { setPending(false); }
  }}>
    <div className="space-y-5">
      <section className="house-admin-card space-y-4 rounded-xl border border-sky-400/25 bg-[#142440] p-5"><h2 className="text-sm font-semibold">01 · Tipo de operador</h2><div className="space-y-2">{modes.map((item) => <label key={item.id} className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${mode === item.id ? "border-sky-300/50 bg-sky-400/10" : "border-white/10 bg-black/10"}`}><input type="radio" name="mode" value={item.id} checked={mode === item.id} onChange={() => { setMode(item.id); setNote(""); }} className="mt-1 accent-sky-400" /><span><span className="block text-sm font-medium">{item.title}</span><span className="mt-1 block text-xs leading-5 text-slate-400">{item.description}</span></span></label>)}</div></section>
      <section className="house-admin-card space-y-4 rounded-xl border border-white/10 bg-[#142440] p-5"><h2 className="text-sm font-semibold">02 · Datos de acceso</h2><div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-2 text-xs text-slate-300">Nombre completo<input required name="name" maxLength={80} className={input} autoComplete="name" /></label><label className="grid gap-2 text-xs text-slate-300">Correo electrónico<input required name="email" type="email" className={input} autoComplete="email" /></label></div><p className="text-xs leading-5 text-slate-400">Guardá la configuración del operador. El acceso de cajeros se habilita por separado.</p></section>
      {mode !== "internal" && <section key={mode} className="space-y-4 rounded-xl border border-violet-400/25 bg-[#1c2342] p-5"><h2 className="text-sm font-semibold">03 · {mode === "affiliate" ? "Acuerdo del afiliado" : "Asignación operativa"}</h2>{mode === "affiliate" && <><div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-2 text-xs text-slate-300">Nombre comercial<input required name="business-name" maxLength={60} className={input} /></label><label className="grid gap-2 text-xs text-slate-300">Precio de acceso al panel (PYG)<input required name="access-price" type="number" min="1" step="1" className={input} /></label></div><p className="rounded-lg border border-amber-300/15 bg-amber-300/5 p-3 text-xs leading-5 text-amber-200">El cobro por acceso al panel es un concepto comercial separado de las fichas y de los fondos para pagar a jugadores.</p><label className="grid gap-2 text-xs text-slate-300">Referencia del acuerdo<input name="agreement" maxLength={120} placeholder="Referencia interna del acuerdo" className={input} /></label></>}
      <label className="grid gap-2 text-xs text-slate-300">Límite operativo propuesto (fichas)<input required name="chip-limit" type="number" min="1" step="1" className={input} /></label><p className="text-xs leading-5 text-slate-400">Configurar un límite no acredita fichas. {mode === "affiliate" ? "Cada compra requiere verificar el pago anticipado y registrar una transferencia desde la casa." : "Las fichas se asignan mediante una transferencia registrada desde la casa."}</p></section>}
      <section className="house-admin-card space-y-4 rounded-xl border border-white/10 bg-[#142440] p-5"><h2 className="text-sm font-semibold">{mode === "internal" ? "03" : "04"} · Alcance del perfil</h2><ul className="space-y-2 text-xs leading-6 text-slate-300"><li>• {mode === "internal" ? "Atención a los jugadores de la casa según permisos." : "Acceso limitado a su cartera de jugadores."}</li><li>• Cargas y movimientos con identificación del responsable.</li><li>• {mode === "affiliate" ? "Retiros y premios a cargo de su banca, con tesorería separada." : "Retiros y premios a cargo de la casa."}</li><li>• Sin emisión de fichas ni acceso a apariencia, juegos o gestión de otros operadores.</li></ul><p className="text-[11px] leading-5 text-slate-400">Alcance previsto al habilitar el rol operativo.</p></section>
      <button type="submit" disabled={pending} className="rounded-lg bg-sky-400 px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-300">Guardar configuración</button><p role="status" className="text-xs leading-5 text-amber-200">{note}</p>
    </div>
    <aside className="house-admin-card space-y-4 rounded-xl border border-sky-400/25 bg-[#102d48] p-5 xl:sticky xl:top-5"><p className="text-[10px] tracking-widest text-sky-300 uppercase">Resumen del perfil</p><h2 className="text-lg font-semibold">{selected.title}</h2><dl className="space-y-4 text-xs"><div><dt className="text-slate-400">Fondos para operar</dt><dd className="mt-1 leading-5">{selected.funds}</dd></div><div><dt className="text-slate-400">Responsable de pagos</dt><dd className="mt-1 leading-5">{selected.payments}</dd></div><div><dt className="text-slate-400">Estado inicial previsto</dt><dd className="mt-1 leading-5">{mode === "affiliate" ? "Pendiente de verificación del pago de acceso" : "Pendiente de habilitación"}</dd></div></dl>{mode === "affiliate" && <div className="border-t border-white/10 pt-4 text-xs leading-6 text-slate-300"><p className="font-medium text-sky-200">Circuito de activación</p><ol className="mt-2 list-inside list-decimal space-y-2"><li>Verificar el pago del acceso.</li><li>Habilitar la cuenta del afiliado.</li><li>Verificar cada compra de fichas.</li><li>Transferir fichas a su disponible.</li></ol><p className="mt-3 text-[11px] text-slate-400">Sin crédito ni saldo negativo. Cobrar el panel no garantiza los pagos de los jugadores.</p></div>}<p className="border-t border-white/10 pt-3 text-[10px] leading-5 text-slate-400">Estado al guardar: pendiente de habilitación.</p></aside>
  </form>;
}
