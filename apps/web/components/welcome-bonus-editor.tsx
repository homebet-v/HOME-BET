"use client";

import { useState } from "react";
import { saveWelcomeBonus } from "@/lib/house-operations-actions";
import type { WelcomeBonusRules } from "@/lib/welcome-bonus";

const input = "w-full rounded-lg border border-slate-500/40 bg-[#0b152c] px-3 py-2.5 text-sm text-slate-100";

export function WelcomeBonusEditor({ rules }: { rules: WelcomeBonusRules }) {
  const [amount, setAmount] = useState(rules.amount_cents / 100);
  const [rollover, setRollover] = useState(rules.rollover_multiplier);
  const [maxCredit, setMaxCredit] = useState(rules.max_credit_multiplier);
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState("");
  const format = (value: number) => value.toLocaleString("es-PY", { maximumFractionDigits: 2 });
  return <form className="house-admin-card space-y-4 rounded-xl border border-violet-400/25 bg-[#142440] p-5" onSubmit={async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setNote(await saveWelcomeBonus(form));
    setPending(false);
  }}>
    <h2 className="font-semibold">Bono de bienvenida</h2>
    <p className="text-sm text-slate-300">Se acredita una sola vez al aprobar la verificación de un jugador.</p>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={rules.enabled} /> Activo para nuevas verificaciones</label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">Fichas iniciales<input className={input} name="amount" type="number" min="0.01" max="1000000" step="0.01" required value={amount} onChange={e => setAmount(Number(e.target.value))} /></label>
      <label className="grid gap-1 text-sm">Rollover (×)<input className={input} name="rollover" type="number" min="1" max="1000" required value={rollover} onChange={e => setRollover(Number(e.target.value))} /></label>
      <label className="grid gap-1 text-sm">Tope de canje (×)<input className={input} name="maxCredit" type="number" min="1" max="100" required value={maxCredit} onChange={e => setMaxCredit(Number(e.target.value))} /></label>
      <label className="grid gap-1 text-sm">Apuesta máxima por jugada (fichas)
        <input className={input} name="maxWager" type="number" min="0.01" max="1000000" step="0.01" required defaultValue={rules.max_wager_cents / 100} />
        <span className="text-xs text-slate-300">Las apuestas superiores a este límite suman cero al rollover.</span>
      </label>
      <label className="grid gap-1 text-sm">Vencimiento (días)<input className={input} name="days" type="number" min="1" max="365" required defaultValue={rules.expiry_days} /></label>
    </div>
    <div className="grid gap-1 rounded-lg bg-white/5 p-3 text-sm">
      <span>Meta de apuestas <strong>{format(amount * rollover)} fichas</strong></span>
      <span>Canje máximo <strong>{format(amount * maxCredit)} fichas</strong></span>
      <span className="text-slate-300">Al completar la meta, se canjea el saldo de bono restante hasta ese tope y se cierra el bono.</span>
    </div>
    <button disabled={pending} className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold disabled:opacity-50">{pending ? "Guardando…" : "Guardar bono de bienvenida"}</button>
    {note && <p role="status" className="text-sm">{note}</p>}
  </form>;
}
