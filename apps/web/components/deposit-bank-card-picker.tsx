"use client";

import { useState } from "react";
import type { BankCardArtwork, ConfiguredDepositAccount } from "@/lib/deposit-account";

export function DepositBankCardPicker({ cards, account }: { cards: readonly BankCardArtwork[]; account?: ConfiguredDepositAccount }) {
  const [selected, setSelected] = useState(cards.find(card => card.image && card.image === account?.cardImage)?.id ?? "");
  const [bank, setBank] = useState(account?.bankName ?? "");
  const card = cards.find(item => item.id === selected);
  const field = "w-full rounded-lg border border-white/15 bg-[#0c1730] px-3 py-2";

  return <div className="grid gap-3">
    <label className="grid gap-1 text-sm">Tarjeta de la bóveda
      <select name="bankCardId" value={selected} onChange={event => {
        const id = event.target.value;
        setSelected(id);
        const match = cards.find(item => item.id === id);
        if (match) setBank(match.bankName);
      }} className={field}>
        <option value="">Tarjeta predeterminada del banco</option>
        {cards.map(item => <option key={item.id} value={item.id}>{item.bankName}</option>)}
      </select>
    </label>
    {card?.image && <img src={card.image} alt={card.bankName} className="mx-auto h-40 max-w-full rounded-lg border border-white/15 object-contain" />}
    <label className="grid gap-1 text-sm">Banco
      <input name="bank" value={bank} onChange={event => setBank(event.target.value)} readOnly={Boolean(card)} required className={field} />
    </label>
  </div>;
}
