"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { HouseChipPanel } from "@/components/home-chip-accounts";
import type { HomeCasinoRow } from "@/lib/home-casinos";
import type { HomeChipAccount } from "@/lib/platform";
import { setCasinoStatus } from "@/lib/platform-actions";

export function CasinoChipTab({ house }: { house: HomeCasinoRow }) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const account: HomeChipAccount = {
    casino_id: house.id, casino_name: house.name, casino_slug: house.slug, casino_status: house.status,
    credited_cents: house.creditedCents, player_balance_cents: house.playerCents, net_play_cents: house.netPlayCents,
    available_cents: house.availableCents, assigned_cents: house.assignedCents,
  };
  return <section aria-labelledby="chips-title" className="flex max-w-2xl flex-col gap-3 rounded-2xl border border-[#2c263b] bg-[#191823] p-5">
    <h2 id="chips-title" className="font-semibold">Cuenta de fichas</h2>
    {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
    <HouseChipPanel house={account} onAssigned={() => { setNotice(`Fichas asignadas a ${house.name}.`); router.refresh(); }} />
  </section>;
}

export function CasinoStatusForm({ house }: { house: Pick<HomeCasinoRow, "id" | "name" | "status"> }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [result, action, pending] = useActionState(
    async (_previous: { ok: boolean; message: string }, data: FormData) => setCasinoStatus(data),
    { ok: false, message: "" },
  );
  useEffect(() => { if (result.ok) router.refresh(); }, [result, router]);
  const suspend = house.status === "active";

  return <section aria-labelledby="status-title" className={`flex max-w-2xl flex-col gap-3 rounded-2xl border bg-[#191823] p-5 ${suspend ? "border-rose-400/35" : "border-emerald-300/35"}`}>
    <h2 id="status-title" className="font-semibold">{suspend ? "Suspender casino" : "Reactivar casino"}</h2>
    <p className="text-sm leading-6 text-[#b9b3c9]">{suspend
      ? "Mientras esté suspendido, el sitio de jugadores muestra que la casa está suspendida, el panel queda solo para consultar y Home no puede asignarle fichas. No se borra nada: jugadores, saldos y movimientos quedan guardados."
      : "La casa está suspendida. Al reactivarla, el sitio y el panel vuelven a funcionar y los jugadores conservan su saldo."}</p>
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="casino" value={house.id} />
      <input type="hidden" name="status" value={suspend ? "suspended" : "active"} />
      {suspend && <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={confirm} onChange={event => setConfirm(event.target.checked)} className="size-4 accent-rose-400" />
        Confirmo que quiero suspender {house.name}
      </label>}
      <button type="submit" disabled={pending || (suspend && !confirm)}
        className={`min-h-11 rounded-xl px-4 text-sm font-semibold disabled:opacity-50 ${suspend ? "border border-rose-400 text-rose-100 hover:bg-rose-400/10" : "bg-emerald-600 text-white hover:bg-emerald-500"}`}>
        {pending ? "Guardando…" : suspend ? `Suspender ${house.name}` : `Reactivar ${house.name}`}
      </button>
    </form>
    {result.message && <p role="status" className={`text-sm ${result.ok ? "text-emerald-300" : "text-amber-200"}`}>{result.message}</p>}
  </section>;
}
