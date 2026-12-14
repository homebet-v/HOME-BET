"use client";

import { useState } from "react";
import { updateAdminPlayerRestriction } from "@/lib/house-operations-actions";
import type { HousePlayerRestrictions, Restriction } from "@/lib/player-restrictions";

const options = [
  { key: "deposit", label: "Ban de carga", field: "deposit_blocked" },
  { key: "withdrawal", label: "Ban de retiro", field: "withdrawal_blocked" },
  { key: "permanent", label: "Ban permanente", field: "permanently_blocked" },
  { key: "ip", label: "Ban por IP", field: "ip_blocked" },
] as const;

export function PlayerRestrictionControls({ playerId, initial }: { playerId: string; initial: HousePlayerRestrictions }) {
  const [settings, setSettings] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function toggle(key: Restriction, enable: boolean) {
    if (key === "ip" && enable && !window.confirm("¿Bloquear la última IP del jugador en esta casa? Otras personas que utilicen esa misma conexión también quedarán bloqueadas.")) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await updateAdminPlayerRestriction(playerId, key, enable);
      if (result.settings) setSettings(result.settings);
      setMessage(result.message);
    } catch {
      setMessage("No se pudo confirmar el cambio. Volvé a intentar.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-2 border-t border-white/10 pt-3">
    <h4 id={`restriction-title-${playerId}`} className="text-sm font-semibold">Bloqueos de la cuenta</h4>
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" aria-labelledby={`restriction-title-${playerId}`}>
      {options.map(({ key, label, field }) => {
        const active = settings[field];
        const missingIp = key === "ip" && !settings.has_ip && !active;
        return <button key={key} type="button" aria-pressed={active} disabled={busy || missingIp}
          title={active ? `Levantar ${label.toLowerCase()}` : undefined}
          aria-describedby={missingIp ? `restriction-ip-${playerId}` : undefined}
          onClick={() => void toggle(key, !active)}
          className={`min-h-9 min-w-0 max-w-full rounded-[5px] px-2 py-2 text-[11px] font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:cursor-not-allowed disabled:opacity-55 sm:w-[154px] ${active ? "bg-red-700 enabled:hover:bg-red-800" : "bg-indigo-700 enabled:hover:bg-indigo-800"}`}>
          {label}{active ? " · Activo" : ""}
        </button>;
      })}
    </div>
    {!settings.has_ip && <p id={`restriction-ip-${playerId}`} className="text-xs text-slate-300">
      El bloqueo por IP se habilita cuando se registra una IP de ingreso del jugador.
    </p>}
    {message && <p role="status" className="text-xs text-sky-200">{message}</p>}
  </div>;
}
