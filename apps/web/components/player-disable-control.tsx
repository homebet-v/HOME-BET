"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { setAdminPlayerDisabled } from "@/lib/house-operations-actions";
import type { HousePlayerRestrictions } from "@/lib/player-restrictions";

/**
 * Disables an account without deleting it: the player can no longer get in,
 * and every record stays. The admin can enable it again.
 */
export function PlayerDisableControl({ playerId, playerName, restrictions, className, onChange }: {
  playerId: string; playerName: string; restrictions: HousePlayerRestrictions; className: string;
  onChange: (settings: HousePlayerRestrictions) => void;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [asking, setAsking] = useState(false);
  const disabled = Boolean(restrictions.disabled_at);

  async function change(disable: boolean, reason: string) {
    setBusy(true);
    setMessage("");
    try {
      const result = await setAdminPlayerDisabled(playerId, disable, reason);
      setMessage(result.message);
      if (result.ok && "settings" in result && result.settings) {
        onChange(result.settings);
        dialog.current?.close();
        router.refresh();
      }
    } catch {
      setMessage("No se pudo confirmar el cambio. Volvé a intentar.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" disabled={busy} aria-haspopup={disabled ? undefined : "dialog"}
      onClick={() => { if (disabled) { void change(false, ""); return; } setMessage(""); setAsking(true); dialog.current?.showModal(); }}
      className={`${className} ${disabled ? "" : "!border-red-500/50 !text-red-200 hover:!bg-red-500/10"}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className="size-4 shrink-0">
        <circle cx="12" cy="12" r="9" />{disabled ? <path d="m8 12 3 3 5-6" /> : <path d="m6 6 12 12" />}
      </svg>
      {busy ? "Guardando…" : disabled ? "Habilitar cuenta" : "Deshabilitar cuenta"}
    </button>
    {message && !asking && <p role="status" className="col-span-2 w-full text-xs text-sky-200">{message}</p>}
    <dialog ref={dialog} onClose={() => setAsking(false)} aria-labelledby={`disable-title-${playerId}`}
      className="m-auto w-[min(92vw,26rem)] rounded-xl border border-white/15 bg-[#0d1830] p-5 text-sm text-white backdrop:bg-black/70">
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        void change(true, String(new FormData(event.currentTarget).get("reason") ?? ""));
      }}>
        <h3 id={`disable-title-${playerId}`} className="text-base font-semibold">¿Deshabilitar la cuenta de {playerName}?</h3>
        <ul className="list-disc space-y-1 pl-5 text-slate-300">
          <li>No va a poder ingresar, jugar, cargar, retirar ni escribir al soporte.</li>
          <li>Si está conectado, se le cierra la sesión.</li>
          <li>No se borra nada: sus datos, saldo e historial quedan guardados.</li>
          <li>Sale de la lista de jugadores; la ves con el filtro &quot;Deshabilitadas&quot; y la podés habilitar cuando quieras.</li>
        </ul>
        <label className="grid gap-1">Motivo (opcional)
          <textarea name="reason" maxLength={300} rows={2} className="rounded-lg border border-white/15 bg-black/30 px-3 py-2" />
        </label>
        {message && <p role="status" className="text-xs text-amber-200">{message}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => dialog.current?.close()} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold hover:bg-white/10">Cancelar</button>
          <button type="submit" disabled={busy} className="rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold hover:bg-red-800 disabled:opacity-50">{busy ? "Guardando…" : "Deshabilitar"}</button>
        </div>
      </form>
    </dialog>
  </>;
}
