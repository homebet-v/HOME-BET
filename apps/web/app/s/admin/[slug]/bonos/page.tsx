import { WelcomeBonusEditor } from "@/components/welcome-bonus-editor";
import { welcomeBonusDefaults, type WelcomeBonusRules } from "@/lib/welcome-bonus";
import { supabaseRequest } from "@/lib/supabase";
import { adminPageSession, HouseGate } from "@/components/house-gate";
import { BonusEditor } from "@/components/bonus-editor";
import { BonusManagement } from "@/components/bonus-management";
import { BonusCardEditor } from "@/components/bonus-card-editor";
import { houseBonusCards } from "@/lib/house-operations";

const date = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion" });

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{async (slug) => {
    const account = await adminPageSession(slug);
    if (!account) return null;
    const [bonuses, [rules]] = await Promise.all([
      houseBonusCards(account.casino.id, account.session.auth),
      supabaseRequest<WelcomeBonusRules[]>(`/rest/v1/welcome_bonus_rules?casino_id=eq.${account.casino.id}`, account.session.auth),
    ]);
    const now = Date.now();
    return <section className="space-y-4">
      <h1 className="text-xl font-semibold">Bonos</h1>
      {account.casino.status === "active" && <WelcomeBonusEditor rules={rules ?? welcomeBonusDefaults} />}
      <h2 className="font-semibold">Bonos de carga</h2>
      {account.casino.status === "active" && <BonusEditor />}
      <h2 className="font-semibold">Promociones guardadas</h2>
      {bonuses.length ? <ul className="house-admin-card divide-y divide-white/10 rounded-xl border border-white/10 bg-[#142440] px-4">
        {bonuses.map((bonus) => {
          const status = !bonus.enabled ? "Desactivado" : bonus.startsAt && Date.parse(bonus.startsAt) > now ? "Programado" : bonus.endsAt && Date.parse(bonus.endsAt) <= now ? "Vencido" : "Activo";
          return <li key={bonus.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
          <div className="grid min-w-0 gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="wrap-anywhere">{bonus.name}</strong>
              <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${status === "Activo" ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200" : "border-white/15 text-slate-300"}`}>{status}</span>
            </div>
            <span>{bonus.amount / 100}{bonus.kind === "percentage" ? "%" : " fichas"} · Tope {bonus.capCents / 100} fichas</span>
            <span className="text-slate-300">{bonus.startsAt ? `Desde ${date.format(new Date(bonus.startsAt))}` : "Sin fecha de inicio"} · {bonus.endsAt ? `Hasta ${date.format(new Date(bonus.endsAt))}` : "Sin vencimiento"}</span>
          </div>
          {account.casino.status === "active" && <BonusCardEditor bonus={bonus} />}
          {account.casino.status === "active" && <BonusManagement bonus={bonus} />}
        </li>;})}
      </ul> : <p>Todavía no hay promociones guardadas.</p>}
    </section>;
  }}</HouseGate>;
}
