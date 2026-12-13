"use client";

import { useState } from "react";
import { HouseSubmissionForm } from "@/components/house-submission-form";

const field = "w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-2";
const themedField = "w-full rounded-lg border border-white/20 bg-slate-950 px-2 py-1 text-center text-sm";
const kairoViolet = { background: "linear-gradient(180deg, #961aff 0%, #7a12e0 46%, #620dc0 100%)" };

export function WithdrawalRequest({ action, available, themeCard = false }: {
  action: (data: FormData) => Promise<{ ok: boolean; message: string }>;
  available: string;
  themeCard?: boolean;
}) {
  const [method, setMethod] = useState<"alias" | "bank">("alias");
  const control = themeCard ? themedField : field;
  const label = themeCard ? "grid gap-0.5 text-xs" : "grid gap-1 text-sm";
  const option = (value: "alias" | "bank") => method === value
    ? themeCard
      ? "rounded-[6px] px-3 py-1.5 text-sm font-semibold text-[#fff5ff]"
      : "rounded-[6px] bg-white px-3 py-2 text-sm font-semibold text-black"
    : "rounded-[6px] border border-white/15 px-3 py-1.5 text-sm text-white";

  return <HouseSubmissionForm action={action} label="Solicitar retiro" rememberRequest formClassName={themeCard ? "flex min-h-0 flex-1 flex-col gap-1" : "space-y-4 rounded-[6px] border border-white/10 bg-black p-4"} fieldsetClassName={themeCard ? "grid gap-1" : undefined} buttonClassName={themeCard ? "mx-auto block w-4/5 shrink-0 rounded-[6px] px-4 py-2.5 text-sm font-bold text-[#fff5ff] disabled:opacity-50" : "w-full rounded-[6px] bg-white px-4 py-3 text-sm font-bold text-black disabled:opacity-50"} buttonStyle={themeCard ? kairoViolet : undefined}>
    <input type="hidden" name="method" value={method} />
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className={option("alias")} style={themeCard && method === "alias" ? kairoViolet : undefined} aria-pressed={method === "alias"} onClick={() => setMethod("alias")}>Alias</button>
      <button type="button" className={option("bank")} style={themeCard && method === "bank" ? kairoViolet : undefined} aria-pressed={method === "bank"} onClick={() => setMethod("bank")}>Cuenta bancaria</button>
    </div>
    {method === "alias" ? <label className={label}>CI, RUC, teléfono o correo<input name="alias" className={control} required placeholder="Un solo dato" /></label> : <div className={themeCard ? "grid grid-cols-2 gap-x-2 gap-y-1 text-left" : "grid gap-4"}>
      <label className={label}>Nombre del titular<input name="holder" className={control} required /></label>
      <label className={label}>Entidad bancaria<input name="bank" className={control} required /></label>
      <label className={label}>Número de cuenta<input name="account" className={control} required inputMode="numeric" /></label>
      <label className={label}>Número de CI<input name="identity" className={control} required inputMode="numeric" /></label>
    </div>}
    <label className={label}>Monto a retirar<input name="amount" inputMode="decimal" className={control} required /></label>
    <p className={themeCard ? "text-xs leading-4 text-slate-300" : "text-xs text-slate-400"}>{themeCard ? `Hasta ${available} fichas.` : `Podés pedir hasta ${available} fichas. Al solicitar, ese monto sale de tu saldo. Si el cajero rechaza el pago, las fichas vuelven.`}</p>
  </HouseSubmissionForm>;
}
