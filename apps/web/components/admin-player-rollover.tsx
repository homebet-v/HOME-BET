import { formatChips } from "@/lib/house-chips";
import type { WelcomeBonus } from "@/lib/welcome-bonus";

const statuses: Record<WelcomeBonus["status"], { label: string; tone: string }> = {
  active: { label: "En curso", tone: "border-violet-400/40 text-violet-200" },
  ready: { label: "Completo · esperando fichas de la casa", tone: "border-amber-400/40 text-amber-200" },
  completed: { label: "Completado", tone: "border-emerald-400/40 text-emerald-200" },
  expired: { label: "Vencido", tone: "border-white/15 text-slate-300" },
  exhausted: { label: "Agotado", tone: "border-white/15 text-slate-300" },
};
const day = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion" });

/** The welcome bonus rollover as the player sees it, for the house panel. */
export function AdminPlayerRollover({ bonus }: { bonus: WelcomeBonus | null }) {
  if (!bonus) return <p className="text-xs text-slate-400">Sin bono de bienvenida.</p>;
  const percent = bonus.target_cents > 0 ? Math.min(100, Math.floor(bonus.played_cents / bonus.target_cents * 100)) : 0;
  const status = statuses[bonus.status];
  const missing = Math.max(0, bonus.target_cents - bonus.played_cents);
  return <div className="space-y-2 border-t border-white/10 pt-3 text-xs">
    <div className="flex items-center justify-between gap-2">
      <h4 className="text-sm font-semibold">Rollover del bono de bienvenida</h4>
      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${status.tone}`}>{status.label}</span>
    </div>
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-slate-300">{formatChips(bonus.played_cents)} de {formatChips(bonus.target_cents)} fichas</span>
      <strong className="text-sm tabular-nums">{percent}%</strong>
    </div>
    <div className="h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Progreso del rollover"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <div className="h-full rounded-full bg-violet-500" style={{ width: `${percent}%` }} />
    </div>
    <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1">
      <dt className="text-slate-400">Bono entregado</dt><dd className="tabular-nums">{formatChips(bonus.amount_cents)}</dd>
      {bonus.status === "active" && <><dt className="text-slate-400">Le falta apostar</dt><dd className="tabular-nums">{formatChips(missing)}</dd></>}
      {bonus.status === "active" && <><dt className="text-slate-400">Saldo de bono</dt><dd className="tabular-nums">{formatChips(bonus.balance_cents)}</dd></>}
      {bonus.max_wager_cents != null && <><dt className="text-slate-400">Apuesta máxima válida</dt><dd className="tabular-nums">{formatChips(bonus.max_wager_cents)}</dd></>}
      <dt className="text-slate-400">Canje máximo</dt><dd className="tabular-nums">{formatChips(bonus.max_credit_cents)}</dd>
      {bonus.status === "completed" && <><dt className="text-slate-400">Acreditado</dt><dd className="tabular-nums">{formatChips(bonus.credited_cents)}</dd></>}
      <dt className="text-slate-400">{bonus.status === "active" ? "Vence" : "Vencimiento"}</dt><dd className="tabular-nums">{day.format(new Date(bonus.expires_at))}</dd>
    </dl>
  </div>;
}
