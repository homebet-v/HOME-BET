import { HouseGate } from "@/components/house-gate";
import { HouseSubmissionForm } from "@/components/house-submission-form";
import { DepositBankCardPicker } from "@/components/deposit-bank-card-picker";
import { addBankCard, saveDepositAccount, saveHouseCashRules } from "@/lib/house-operations-actions";
import { houseCashRules } from "@/lib/house-cash-rules";
import { formatChips } from "@/lib/house-chips";
import { bankCardImage, configuredDepositAccount, type BankCardArtwork, type BankCardRow, type ConfiguredDepositAccount, type DepositAccountRow } from "@/lib/deposit-account";
import { operationsSession } from "@/lib/platform";
import { supabaseRequest } from "@/lib/supabase";

const field = "w-full rounded-lg border border-white/15 bg-[#0c1730] px-3 py-2";

function AccountEditor({ account, cards }: { account?: ConfiguredDepositAccount; cards: readonly BankCardArtwork[] }) {
  return <HouseSubmissionForm action={saveDepositAccount} label={account ? "Guardar cambios" : "Agregar cuenta"}
    formClassName="house-admin-card space-y-3 rounded-xl border border-white/10 bg-black/30 p-4">
    <input type="hidden" name="accountId" value={account?.id ?? ""} />
    <label className="grid gap-1 text-sm">Nombre del titular<input name="holder" defaultValue={account?.holderName ?? ""} required className={field} /></label>
    <label className="grid gap-1 text-sm">CI<input name="identity" defaultValue={account?.identityNumber ?? ""} inputMode="numeric" required className={field} /></label>
    <label className="grid gap-1 text-sm">Alias<input name="alias" defaultValue={account?.alias ?? ""} required className={field} /></label>
    <DepositBankCardPicker cards={cards} account={account} />
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" value="true" defaultChecked={account?.enabled ?? true} /> Cuenta activa para cargas</label>
  </HouseSubmissionForm>;
}

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{async (slug) => {
    const account = await operationsSession(slug);
    if (!account) return null;
    const [rows, artwork, cashRules] = await Promise.all([
      supabaseRequest<DepositAccountRow[]>(
        `/rest/v1/house_deposit_accounts?select=id,enabled,holder_name,identity_number,alias,bank_name,card_image_path,updated_at&casino_id=eq.${account.casino.id}&order=created_at.asc,id.asc`, account.session.auth,
      ),
      account.cashier ? Promise.resolve([]) : supabaseRequest<BankCardRow[]>(
        `/rest/v1/house_bank_cards?select=id,bank_name,image_path&casino_id=eq.${account.casino.id}&order=bank_name.asc,created_at.asc,id.asc`, account.session.auth,
      ),
      houseCashRules(account.casino.id, account.session.auth),
    ]);
    const amount = (cents: number) => cents ? String(cents / 100) : "";
    const cards: BankCardArtwork[] = artwork.map(row => ({ id: row.id, bankName: row.bank_name, image: bankCardImage(row.image_path, account.casino.id) }));
    const accounts = rows.map(row => ({ ...configuredDepositAccount(row, account.casino.id), updatedAt: row.updated_at }));
    return <section className="max-w-2xl space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Cuentas de carga</h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">La casa asigna una cuenta activa automáticamente al jugador cuando va a transferir.</p>
      </div>
      {account.cashier ? <p className="house-admin-card rounded-xl border border-white/10 p-4 text-sm text-slate-300">
        Carga mínima: <strong className="text-white">{cashRules.min_deposit_cents ? `${formatChips(cashRules.min_deposit_cents)} fichas` : "sin mínimo"}</strong>
        {" · "}Para el primer retiro: <strong className="text-white">{cashRules.first_withdrawal_deposit_cents ? `${formatChips(cashRules.first_withdrawal_deposit_cents)} fichas cargadas` : "sin requisito"}</strong>
      </p> : <HouseSubmissionForm action={saveHouseCashRules} label="Guardar montos" formClassName="house-admin-card space-y-3 rounded-xl border border-white/10 p-4">
        <h2 className="font-semibold">Montos de cargas y retiros</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">Carga mínima (fichas)
            <input name="minDeposit" inputMode="decimal" defaultValue={amount(cashRules.min_deposit_cents)} placeholder="Sin mínimo" className={field} />
            <span className="text-xs text-slate-400">El jugador no puede pedir una carga menor.</span>
          </label>
          <label className="grid gap-1 text-sm">Cargado antes del primer retiro (fichas)
            <input name="withdrawalDeposit" inputMode="decimal" defaultValue={amount(cashRules.first_withdrawal_deposit_cents)} placeholder="Sin requisito" className={field} />
            <span className="text-xs text-slate-400">Suma de cargas aprobadas que necesita para pedir su primer retiro.</span>
          </label>
        </div>
        <p className="text-xs text-slate-400">Vacío o 0 lo desactiva. Las cargas y retiros manuales del cajero no tienen estos límites, y las cargas manuales cuentan para el requisito.</p>
      </HouseSubmissionForm>}
      {!account.cashier && <details open className="house-admin-card rounded-xl border border-white/10">
        <summary className="cursor-pointer px-4 py-3 font-semibold">Bóveda de tarjetas bancarias</summary>
        <div className="space-y-3 px-4 pb-4">
          {cards.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {cards.map(card => <div key={card.id} className="min-w-0 overflow-hidden rounded-lg border border-white/10 bg-black/25">
              {card.image && <img src={card.image} alt={card.bankName} className="aspect-[2/3] w-full object-contain" />}
              <p className="truncate px-2 py-2 text-center text-sm font-semibold">{card.bankName}</p>
            </div>)}
          </div> : <p className="text-sm text-slate-400">Todavía no hay tarjetas personalizadas.</p>}
          <HouseSubmissionForm action={addBankCard} label="Guardar tarjeta" formClassName="space-y-3 rounded-lg border border-white/10 p-3">
            <label className="grid gap-1 text-sm">Nombre del banco<input name="bank" required maxLength={60} className={field} /></label>
            <label className="grid gap-1 text-sm">Imagen de la tarjeta<input name="image" type="file" accept="image/jpeg,image/png,image/webp" required className={field} /></label>
            <p className="text-xs text-slate-400">Formato vertical recomendado 800 × 1200 px. Hasta 3 MB.</p>
          </HouseSubmissionForm>
        </div>
      </details>}
      {!account.cashier && <details className="house-admin-card rounded-xl border border-white/10">
        <summary className="cursor-pointer px-4 py-3 font-semibold">+ Agregar cuenta</summary>
        <AccountEditor cards={cards} />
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
          <AccountEditor account={item} cards={cards} />
        </details>}
      </section>)}
      {!accounts.length && <p className="text-sm text-slate-400">Todavía no hay cuentas configuradas.</p>}
    </section>;
  }}</HouseGate>;
}
