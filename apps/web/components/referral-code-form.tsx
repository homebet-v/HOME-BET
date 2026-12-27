"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { applyReferralCode } from "@/lib/referral-actions";

/** Lets a player who has not made a deposit yet enter who invited them. */
export function ReferralCodeForm({ extra }: { extra: string | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    try {
      const result = await applyReferralCode(new FormData(event.currentTarget));
      setMessage(result.message);
      if (result.ok) router.refresh();
    } catch {
      setMessage("No se pudo conectar. Volvé a intentar.");
    } finally {
      setPending(false);
    }
  }

  return <form onSubmit={submit} className="space-y-3 rounded-xl border border-white/10 bg-white/5 p-4 text-sm">
    <div>
      <h2 className="font-semibold">¿Te recomendó alguien?</h2>
      <p className="mt-1 text-white/75">
        Poné su código antes de tu primera carga.{extra ? ` En esa carga recibís ${extra} de regalo.` : ""}
      </p>
    </div>
    <div className="flex gap-2">
      <label className="min-w-0 flex-1">
        <span className="sr-only">Código de recomendador</span>
        <input name="referral" required autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={12} placeholder="Ej. 7F3K9Q"
          className="w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2.5 uppercase tracking-widest text-white" />
      </label>
      <button disabled={pending} className="min-h-11 shrink-0 rounded-lg bg-violet-600 px-4 font-semibold text-white hover:bg-violet-500 disabled:opacity-50">
        {pending ? "Guardando…" : "Usar código"}
      </button>
    </div>
    {message && <p role="status" className="text-white/90">{message}</p>}
  </form>;
}
