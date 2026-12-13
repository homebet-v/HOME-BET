import { adminPageSession, HouseGate } from "@/components/house-gate";
import { CashierEditor } from "@/components/cashier-editor";
import type { Cashier, CashierEvent } from "@/lib/cashiers";
import { supabaseRequest } from "@/lib/supabase";

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{async (slug) => {
    const account = await adminPageSession(slug);
    if (!account) return null;
    const { casino, session } = account;
    try {
      const [cashiers, events] = await Promise.all([
        supabaseRequest<Cashier[]>(
          `/rest/v1/cashier_plans?select=id,name,email,mode,phone,business_name,agreement,access_price_pyg,chip_limit,created_at,auth_user_id,suspended_at,last_login_at,password_changed_at&casino_id=eq.${casino.id}&order=created_at.desc`, session.auth,
        ),
        supabaseRequest<CashierEvent[]>(
          `/rest/v1/cashier_access_events?select=id,cashier_id,kind,actor_name,created_at&casino_id=eq.${casino.id}&order=created_at.desc,id.desc&limit=100`, session.auth,
        ),
      ]);
      return <CashierEditor cashiers={cashiers} events={events} active={casino.status === "active"} />;
    } catch {
      return <section className="space-y-3">
        <h1 className="text-2xl font-bold">Cajeros</h1>
        <p role="status" className="house-admin-card rounded-xl border border-white/10 p-4 text-sm text-slate-300">No se pudo cargar el equipo de cajeros. Volvé a intentar.</p>
      </section>;
    }
  }}</HouseGate>;
}
