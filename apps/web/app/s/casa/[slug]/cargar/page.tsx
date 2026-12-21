import Link from "next/link";
import { DepositWizard } from "@/components/deposit-wizard";
import { HouseGate } from "@/components/house-gate";
import { HouseDepositSkeleton } from "@/components/house-skeletons";
import type { HouseDepositAccount } from "@/lib/deposit-account";
import { submitDeposit } from "@/lib/house-operations-actions";
import { houseBonuses } from "@/lib/house-operations";
import { portalAccount, portalPlayer } from "@/lib/player-support";
import { portalPath } from "@/lib/support-path";
import { supabaseRequest } from "@/lib/supabase";

export default function LoadPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ bono?: string | string[] }>;
}) {
  return <HouseGate params={params} fallback={<HouseDepositSkeleton />}>{async (slug) => {
    const account = await portalAccount(slug);
    if (!account) return <Link className="inline-block p-4 underline" href={portalPath("/cuenta", (await portalPlayer(slug))?.base)}>Ingresá con una cuenta verificada para solicitar una carga</Link>;
    const { auth } = account.session;
    const [bonuses, destination] = await Promise.all([
      auth === "service" ? [] : houseBonuses(account.casino.id, auth),
      auth === "service" ? [] : supabaseRequest<{ holder_name: string; identity_number: string; alias: string; bank_name: string }[]>(
        `/rest/v1/house_deposit_accounts?select=holder_name,identity_number,alias,bank_name&casino_id=eq.${account.casino.id}&limit=1`,
        account.session.auth,
      ),
    ]);
    const transfer: HouseDepositAccount | null = destination[0] ? {
      holderName: destination[0].holder_name,
      identityNumber: destination[0].identity_number,
      alias: destination[0].alias,
      bankName: destination[0].bank_name,
    } : null;
    const { bono } = await searchParams;
    const selectedBonus = bonuses.find((bonus) => bonus.id === bono)?.id ?? "";
    const showWizard = !account.restrictions.deposit_blocked && !account.base;
    return <section className={showWizard ? "mx-auto flex h-[calc(100dvh-10.5rem)] max-w-lg flex-col px-3 pt-2 text-white" : "mx-auto max-w-lg space-y-4 p-4 text-white"}>
      {showWizard ? null : <h1 className="text-xl font-semibold">Cargar fichas</h1>}
      {account.restrictions.deposit_blocked ? <p role="status" className="rounded-lg border border-amber-400/30 bg-black p-4 text-sm text-amber-200">Las cargas están bloqueadas para esta cuenta.</p> : null}
      {showWizard ? <DepositWizard key={selectedBonus} action={submitDeposit} account={transfer} bonuses={bonuses}
        initialBonus={selectedBonus} themeCard={slug === "kairobet"} /> : null}
    </section>;
  }}</HouseGate>;
}
