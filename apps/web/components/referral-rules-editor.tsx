"use client";

import { useState } from "react";
import { saveReferralRules } from "@/lib/referral-actions";
import type { ReferralRules, RewardMode } from "@/lib/referrals";

const input = "w-full rounded-lg border border-slate-500/40 bg-[#0b152c] px-3 py-2.5 text-sm text-slate-100";
const amountText = (cents: number | null) => cents === null ? "" : String(cents / 100);

function RewardFields({ prefix, title, help, mode: initialMode, value, cap }: {
  prefix: "referrer" | "referred"; title: string; help: string; mode: RewardMode; value: number; cap: number | null;
}) {
  const [mode, setMode] = useState<RewardMode>(initialMode);
  return <fieldset className="grid gap-3 rounded-lg border border-white/10 p-3">
    <legend className="px-1 text-sm font-semibold">{title}</legend>
    <p className="text-xs text-slate-300">{help}</p>
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={`Tipo de ${title.toLowerCase()}`}>
      {(["fixed", "percentage"] as const).map((option) => <label key={option}
        className={`flex cursor-pointer items-center justify-center rounded-lg border px-3 py-2 text-xs ${mode === option ? "border-sky-400 bg-sky-400/10 text-sky-200" : "border-white/10"}`}>
        <input type="radio" name={`${prefix}Mode`} value={option} checked={mode === option} onChange={() => setMode(option)} className="sr-only" />
        {option === "fixed" ? "Monto fijo" : "Porcentaje de la carga"}
      </label>)}
    </div>
    {mode === "fixed"
      ? <label className="grid gap-1 text-sm">Fichas<input key="fixed" className={input} name={`${prefix}Value`} type="number" min="0" max="1000000" step="0.01" required
        defaultValue={initialMode === "fixed" ? amountText(value) : ""} /><span className="text-xs text-slate-300">0 deja esta parte sin premio.</span></label>
      : <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Porcentaje (%)<input key="percentage" className={input} name={`${prefix}Value`} type="number" min="0.01" max="100" step="0.01" required
          defaultValue={initialMode === "percentage" ? String(value / 100) : ""} /></label>
        <label className="grid gap-1 text-sm">Tope (fichas)<input className={input} name={`${prefix}Cap`} type="number" min="0.01" max="1000000" step="0.01" required
          defaultValue={initialMode === "percentage" ? amountText(cap) : ""} /></label>
      </div>}
  </fieldset>;
}

export function ReferralRulesEditor({ rules }: { rules: ReferralRules }) {
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState("");
  return <form className="house-admin-card space-y-4 rounded-xl border border-violet-400/25 bg-[#142440] p-5" onSubmit={async (event) => {
    event.preventDefault();
    setPending(true);
    setNote(await saveReferralRules(new FormData(event.currentTarget)));
    setPending(false);
  }}>
    <h2 className="font-semibold">Recomendados</h2>
    <p className="text-sm text-slate-300">
      Cuando la casa aprueba la primera carga de un recomendado que alcance el mínimo, se acreditan solos el premio de quien recomendó y el extra del recomendado. Las fichas sirven para jugar: solo los premios ganados se retiran.
    </p>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={rules.enabled} /> Activo para nuevos códigos</label>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="grid gap-1 text-sm">Carga mínima (fichas)<input className={input} name="minDeposit" type="number" min="0.01" max="1000000" step="0.01" required defaultValue={amountText(rules.min_deposit_cents)} /></label>
      <label className="grid gap-1 text-sm">Plazo para cargar (días)<input className={input} name="days" type="number" min="1" max="365" required defaultValue={rules.expiry_days} /></label>
      <label className="grid gap-1 text-sm">Tope por mes<input className={input} name="monthlyLimit" type="number" min="0" max="1000" placeholder="Sin tope" defaultValue={rules.monthly_limit ?? ""} />
        <span className="text-xs text-slate-300">Premios por recomendador. Vacío: sin tope.</span></label>
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      <RewardFields prefix="referrer" title="Premio para quien recomienda" help="Se acredita cuando su recomendado hace la primera carga."
        mode={rules.referrer_mode} value={rules.referrer_value} cap={rules.referrer_cap_cents} />
      <RewardFields prefix="referred" title="Extra para el recomendado" help="Se suma a su primera carga, aparte de cualquier bono de carga."
        mode={rules.referred_mode} value={rules.referred_value} cap={rules.referred_cap_cents} />
    </div>
    <p className="text-xs text-slate-300">Los cambios valen para los códigos que se pongan desde ahora. Los recomendados ya registrados conservan sus condiciones.</p>
    <button disabled={pending} className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold disabled:opacity-50">{pending ? "Guardando…" : "Guardar recomendados"}</button>
    {note && <p role="status" className="text-sm">{note}</p>}
  </form>;
}
