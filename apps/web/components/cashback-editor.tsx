"use client";

import { useState, type FormEvent } from "react";
import { saveCashbackRules } from "@/lib/cashback-actions";
import type { CashbackRules } from "@/lib/cashback";

const input = "min-h-11 min-w-0 rounded-lg border border-slate-500/60 bg-[#0b152c] px-3 py-2 text-sm text-white disabled:opacity-50";
const label = "grid gap-1.5 text-sm font-medium text-slate-200";
const button = "min-h-11 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white enabled:hover:bg-indigo-800 disabled:opacity-50";

export function CashbackEditor({ rules }: { rules?: CashbackRules }) {
  const [minimumEnabled, setMinimumEnabled] = useState(rules?.minimum_stake_cents != null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setResult(null);
    try {
      setResult(await saveCashbackRules(form));
    } catch {
      setResult({ ok: false, message: "No se pudo confirmar el cambio. Volvé a intentar." });
    } finally {
      setPending(false);
    }
  }

  return <form onSubmit={submit} className="house-admin-card max-w-3xl space-y-5 rounded-xl border border-white/10 bg-[#142440] p-5">
    <fieldset disabled={pending} className="space-y-5">
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" name="enabled" defaultChecked={rules?.enabled} className="size-4 accent-indigo-500" />
        Activar cashback
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>Porcentaje sobre la pérdida neta
          <input className={input} type="number" name="rate" required min="0.01" max="100" step="0.01"
            defaultValue={rules ? rules.rate_bps / 100 : undefined} />
        </label>
        <label className={label}>Frecuencia
          <select className={input} name="cadence" defaultValue={rules?.cadence ?? "weekly"}>
            <option value="weekly">Semanal</option>
            <option value="monthly">Mensual</option>
          </select>
        </label>
        <label className={label}>Inicio del primer ciclo
          <input className={input} type="datetime-local" name="starts" required defaultValue={rules?.starts_at.slice(0, 16)} />
        </label>
        <label className={label}>Cierre del programa (opcional)
          <input className={input} type="datetime-local" name="ends" defaultValue={rules?.ends_at?.slice(0, 16)} />
        </label>
        <label className={label}>Hora para habilitar el reclamo
          <input className={input} type="time" name="release" required defaultValue={rules?.release_time.slice(0, 5) ?? "09:00"} />
        </label>
      </div>
      <p className="text-sm text-slate-300">Los ciclos cierran cada semana o mes desde el inicio indicado. Los cambios guardados durante un ciclo se aplican al siguiente. El reclamo se habilita a la hora indicada tras el cierre, en horario de Paraguay.</p>
      <div className="space-y-3 border-t border-white/10 pt-4">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" name="requireMinimum" checked={minimumEnabled}
            onChange={(event) => setMinimumEnabled(event.currentTarget.checked)} className="size-4 accent-indigo-500" />
          Exigir un mínimo apostado por período
        </label>
        <label className={`${label} max-w-xs`}>Mínimo total apostado (fichas)
          <input className={input} type="number" name="minimum" min="0" max="100000" step="0.01"
            required={minimumEnabled} disabled={!minimumEnabled} defaultValue={(rules?.minimum_stake_cents ?? 0) / 100} />
        </label>
        <p className="text-sm text-slate-300">Se suman todas las apuestas del período, incluidas las jugadas con bonos y cashback. Con el mínimo desactivado o en 0, cualquier pérdida neta puede generar cashback.</p>
      </div>
    </fieldset>
    <div className="flex flex-wrap items-center gap-3">
      <button type="submit" className={button} disabled={pending}>{pending ? "Guardando…" : "Guardar reglas"}</button>
      {result && <p role="status" className={`text-sm ${result.ok ? "text-emerald-200" : "text-rose-200"}`}>{result.message}</p>}
    </div>
  </form>;
}
