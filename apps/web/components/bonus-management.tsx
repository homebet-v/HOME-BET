"use client";

import { useState } from "react";
import type { DepositBonus } from "@/lib/deposits";
import { changeDepositBonusStatus } from "@/lib/house-operations-actions";
import { BonusEditor } from "./bonus-editor";

const button = "inline-flex min-h-10 items-center justify-center rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold hover:bg-white/10 disabled:opacity-55";

export function BonusManagement({ bonus }: { bonus: DepositBonus & { enabled: boolean } }) {
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function change(action: "activate" | "deactivate" | "delete") {
    if (action === "delete" && !window.confirm(`¿Eliminar el bono «${bonus.name}»?`)) return;
    setPending(true);
    setMessage("");
    try {
      const result = await changeDepositBonusStatus(bonus.id, action);
      setMessage(result.message);
    } catch {
      setMessage("No se pudo actualizar el bono.");
    } finally {
      setPending(false);
    }
  }

  return <div className="w-full space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={button} disabled={pending} aria-expanded={editing}
        onClick={() => { setEditing(!editing); setMessage(""); }}>
        {editing ? "Cerrar edición" : "Editar reglas"}
      </button>
      <button type="button" className={`${button} ${bonus.enabled ? "text-amber-200" : "text-emerald-200"}`}
        disabled={pending || editing} onClick={() => void change(bonus.enabled ? "deactivate" : "activate")}>
        {bonus.enabled ? "Desactivar" : "Activar"}
      </button>
      <button type="button" className={`${button} text-rose-300`} disabled={pending || editing}
        onClick={() => void change("delete")}>Eliminar</button>
      {message && <p role="status" className="text-xs text-slate-200">{message}</p>}
    </div>
    {editing && <BonusEditor bonus={bonus} onSaved={() => { setEditing(false); setMessage("Bono guardado."); }} />}
  </div>;
}
