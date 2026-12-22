import type { WelcomeBonus } from "@/lib/welcome-bonus";

const format = (cents: number) => (cents / 100).toLocaleString("es-PY", { maximumFractionDigits: 2 });
const statuses = { active: "Activo", ready: "Pendiente de acreditación", completed: "Canjeado", expired: "Vencido", exhausted: "Agotado" };

export function WelcomeBonusCard({ bonus }: { bonus: WelcomeBonus }) {
  const percent = Math.min(100, Math.floor(bonus.played_cents / bonus.target_cents * 100));
  return <section className="space-y-3 rounded-xl border border-violet-400/40 bg-[#20162f] p-4 text-sm text-white">
    <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Bono de bienvenida</h2><span className="text-xs text-violet-200">{statuses[bonus.status]}</span></div>
    <p className="text-2xl font-bold text-amber-300">{format(bonus.balance_cents)} fichas de bono</p>
    <div className="flex justify-between gap-2 text-xs"><span>Rollover</span><span>{percent}%</span></div>
    <progress className="block h-2 w-full accent-violet-500" max={100} value={percent} />
    <dl className="grid grid-cols-[1fr_auto] gap-2">
      <dt>Apostado válido</dt><dd>{format(bonus.played_cents)}</dd>
      <dt>Meta</dt><dd>{format(bonus.target_cents)}</dd>
      <dt>Restante</dt><dd>{format(Math.max(0, bonus.target_cents - bonus.played_cents))}</dd>
      {bonus.max_wager_cents != null && <><dt>Apuesta máxima válida</dt><dd>{format(bonus.max_wager_cents)}</dd></>}
      <dt>Canje máximo</dt><dd>{format(bonus.max_credit_cents)}</dd>
      <dt>Vencimiento</dt><dd>{new Date(bonus.expires_at).toLocaleDateString("es-PY", { timeZone: "America/Asuncion" })}</dd>
      {bonus.status === "completed" && <><dt>Fichas acreditadas</dt><dd>{format(bonus.credited_cents)}</dd></>}
    </dl>
    {bonus.status === "active" && bonus.max_wager_cents != null && <p className="text-xs text-slate-300">Las apuestas superiores a {format(bonus.max_wager_cents)} fichas suman cero al rollover.</p>}
    {bonus.status === "active" && <p className="text-xs text-slate-300">Al completar la meta, tu saldo restante se acredita como fichas reales no retirables, hasta el máximo de canje.</p>}
  </section>;
}
