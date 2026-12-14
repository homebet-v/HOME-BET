import { CashbackEditor } from "@/components/cashback-editor";
import { adminPageSession, HouseGate } from "@/components/house-gate";
import { formatCashbackLocalDate, type CashbackRules } from "@/lib/cashback";
import { supabaseRequest } from "@/lib/supabase";

export default function CashbackPage({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{async (slug) => {
    const account = await adminPageSession(slug);
    if (!account) return null;
    const casinoId = account.casino.id;
    const rules = await supabaseRequest<CashbackRules[]>(
      `/rest/v1/cashback_rules?select=id,enabled,cadence,rate_bps,minimum_stake_cents,starts_at,ends_at,release_time,effective_from&casino_id=eq.${casinoId}&order=effective_from.desc&limit=1`,
      account.session.auth,
    ).catch(() => null);
    const latest = rules?.[0];
    return <section className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-xl font-semibold">Cashback</h1>
        <p className="text-sm text-slate-300">Devolvé un porcentaje de la pérdida neta del período en fichas para jugar.</p>
        {latest && <p className="text-sm text-slate-300">Última configuración {latest.enabled ? "activada" : "desactivada"} · Vigente desde {formatCashbackLocalDate(latest.effective_from)}</p>}
      </header>
      {rules === null ? <p role="status" className="text-sm text-slate-300">No se pudo cargar la configuración de cashback.</p>
        : account.casino.status === "active" && <CashbackEditor rules={latest} />}
    </section>;
  }}</HouseGate>;
}
