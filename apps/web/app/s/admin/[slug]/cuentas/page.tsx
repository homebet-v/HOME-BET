import { HouseGate } from "@/components/house-gate";
import { HouseSubmissionForm } from "@/components/house-submission-form";
import { saveDepositAccount } from "@/lib/house-operations-actions";
import { configuredDepositAccount, type ConfiguredDepositAccount, type DepositAccountRow } from "@/lib/deposit-account";
import { operationsSession } from "@/lib/platform";
import { supabaseRequest } from "@/lib/supabase";

const field = "w-full rounded-lg border border-white/15 bg-[#0c1730] px-3 py-2";

function AccountEditor({ account }: { account?: ConfiguredDepositAccount }) {
  return <HouseSubmissionForm action={saveDepositAccount} label={account ? "Guardar cambios" : "Agregar cuenta"}
    formClassName="house-admin-card space-y-3 rounded-xl border border-white/10 bg-black/30 p-4">
    <input type="hidden" name="accountId" value={account?.id ?? ""} />
    <label className="grid gap-1 text-sm">Nombre del titular<input name="holder" defaultValue={account?.holderName ?? ""} required className={field} /></label>
    <label className="grid gap-1 text-sm">CI<input name="identity" defaultValue={account?.identityNumber ?? ""} inputMode="numeric" required className={field} /></label>
    <label className="grid gap-1 text-sm">Alias<input name="alias" defaultValue={account?.alias ?? ""} required className={field} /></label>
    <label className="grid gap-1 text-sm">Banco<input name="bank" defaultValue={account?.bankName ?? ""} required className={field} /></label>
    <label className="grid gap-2 text-sm">Tarjeta del banco
      {account?.cardImage && <img src={account.cardImage} alt="Tarjeta personalizada de la cuenta" className="h-36 w-full rounded-lg border border-white/15 object-contain" />}
      <input type="file" name="cardImage" accept="image/jpeg,image/png,image/webp" className={field} />
      <span className="text-xs text-slate-400">JPG, PNG o WebP de hasta 3 MB. Se mostrará en el paso de transferencia.</span>
    </label>
    {account?.cardImage && <label className="flex gap-2 text-sm"><input type="checkbox" name="removeCard" /> Usar tarjeta predeterminada</label>}
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" value="true" defaultChecked={account?.enabled ?? true} /> Cuenta activa para cargas</label>
  </HouseSubmissionForm>;
}

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{async (slug) => {
    const account = await operationsSession(slug);
    if (!account) return null;
    const rows = await supabaseRequest<DepositAccountRow[]>(
      `/rest/v1/house_deposit_accounts?select=id,enabled,holder_name,identity_number,alias,bank_name,card_image_path,updated_at&casino_id=eq.${account.casino.id}&order=created_at.asc,id.asc`,
      account.session.auth,
    );
    const accounts = rows.map(row => ({ ...configuredDepositAccount(row, account.casino.id), updatedAt: row.updated_at }));
    return <section className="max-w-2xl space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Cuentas de carga</h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">La casa asigna una cuenta activa automáticamente al jugador cuando va a transferir.</p>
      </div>
      {!account.cashier && <details className="house-admin-card rounded-xl border border-white/10">
        <summary className="cursor-pointer px-4 py-3 font-semibold">+ Agregar cuenta</summary>
        <AccountEditor />
      </details>}
      <h2 className="font-semibold">Cuentas guardadas · {accounts.filter(item => item.enabled).length} activas</h2>
      {accounts.map(item => <section key={`${item.id}:${item.updatedAt}`} className="house-admin-card overflow-hidden rounded-xl border border-white/10">
        <header className="flex items-center justify-between gap-3 p-4">
          <div className="min-w-0"><h3 className="font-semibold">{item.bankName}</h3><p className="truncate text-sm text-slate-300">{item.holderName} · {item.alias}</p></div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            <span className={`rounded-full border px-2 py-1 text-xs ${item.enabled ? "border-emerald-500/30 text-emerald-300" : "border-white/15 text-slate-400"}`}>{item.enabled ? "Activa" : "Desactivada"}</span>
            {!account.cashier && account.casino.status === "active" && <HouseSubmissionForm
              action={saveDepositAccount} label={item.enabled ? "Desactivar" : "Activar"}
              formClassName="text-right" fieldsetClassName="" buttonClassName="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold hover:bg-white/10 disabled:opacity-50">
              <input type="hidden" name="accountId" value={item.id} />
              <input type="hidden" name="holder" value={item.holderName} />
              <input type="hidden" name="identity" value={item.identityNumber} />
              <input type="hidden" name="alias" value={item.alias} />
              <input type="hidden" name="bank" value={item.bankName} />
              <input type="hidden" name="enabled" value={item.enabled ? "false" : "true"} />
            </HouseSubmissionForm>}
          </div>
        </header>
        {account.cashier ? <dl className="grid gap-2 px-4 pb-4 sm:grid-cols-2">
          <div><dt className="text-xs text-slate-400">CI</dt><dd>{item.identityNumber}</dd></div>
          <div><dt className="text-xs text-slate-400">Alias</dt><dd>{item.alias}</dd></div>
        </dl> : <details className="border-t border-white/10">
          <summary className="cursor-pointer px-4 py-3 text-sm">Editar cuenta y tarjeta</summary>
          <AccountEditor account={item} />
        </details>}
      </section>)}
      {!accounts.length && <p className="text-sm text-slate-400">Todavía no hay cuentas configuradas.</p>}
    </section>;
  }}</HouseGate>;
}
