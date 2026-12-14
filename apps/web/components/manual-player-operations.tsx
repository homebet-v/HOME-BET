"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { NavIcon } from "@/components/nav-icon";
import { formatChips, parseHouseChipAssignment } from "@/lib/house-chips";
import { recordManualPlayerOperation } from "@/lib/house-operations-actions";
import type { PlayerRequestKind } from "@/lib/house-operations";

const actions = {
  deposit: { title: "Carga manual", icon: "/cargas", confirm: "Acreditar fichas" },
  withdrawal: { title: "Retiro manual", icon: "/retiros", confirm: "Registrar retiro" },
} as const;

export function ManualPlayerOperations({ playerId, playerName, withdrawableCents, actionClassName, onSaved }: {
  playerId: string;
  playerName: string;
  withdrawableCents: number;
  actionClassName: string;
  onSaved: () => void;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const references = useRef<Partial<Record<PlayerRequestKind, { cents: number; id: string }>>>({});
  const [kind, setKind] = useState<PlayerRequestKind>("deposit");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const action = actions[kind];

  function open(operation: PlayerRequestKind) {
    setKind(operation);
    setResult(null);
    dialog.current?.showModal();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = new FormData(event.currentTarget);
    let cents: number;
    try {
      cents = parseHouseChipAssignment(String(form.get("amount") ?? ""));
    } catch {
      setResult({ ok: false, message: "Ingresá un monto válido en fichas." });
      return;
    }

    let reference = references.current[kind];
    if (reference?.cents !== cents) {
      reference = { cents, id: crypto.randomUUID() };
      references.current[kind] = reference;
    }
    form.set("reference", reference.id);
    form.set("playerId", playerId);
    form.set("operation", kind);
    busy.current = true;
    setPending(true);
    setResult(null);
    try {
      const response = await recordManualPlayerOperation(form);
      setResult(response);
      if (response.ok) {
        delete references.current[kind];
        onSaved();
      }
    } catch {
      setResult({ ok: false, message: "No se pudo confirmar la operación. Reintentá con el mismo monto." });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return <>
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap [&>button]:min-h-[2.475rem] [&>button]:min-w-0 [&>button]:max-w-full sm:[&>button]:w-[154px]">
      <button type="button" aria-haspopup="dialog" className={actionClassName} onClick={() => open("deposit")}>
        <NavIcon href={actions.deposit.icon} className="size-4" />{actions.deposit.title}
      </button>
      <button type="button" aria-haspopup="dialog" className={actionClassName} onClick={() => open("withdrawal")}>
        <NavIcon href={actions.withdrawal.icon} className="size-4" />{actions.withdrawal.title}
      </button>
    </div>
    <dialog ref={dialog} aria-labelledby={titleId}
      onCancel={(event) => { if (busy.current) event.preventDefault(); }}
      onClose={() => dialog.current?.querySelector("form")?.reset()}
      className="fixed inset-0 m-auto max-h-[calc(100dvh_-_1.5rem)] w-[calc(100%_-_1.5rem)] max-w-md overflow-y-auto rounded-2xl border border-white/15 bg-[#101c35] p-5 text-white backdrop:bg-black/75">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={titleId} className="font-semibold">{action.title}</h3>
          <p className="mt-1 text-sm wrap-break-word text-slate-300">{playerName}</p>
        </div>
        <button type="button" disabled={pending} onClick={() => dialog.current?.close()}
          className="min-h-11 shrink-0 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold enabled:hover:bg-white/10 disabled:opacity-50">Cerrar</button>
      </header>
      {!result?.ok && <form className="space-y-4" onSubmit={submit}>
        {kind === "withdrawal" ? (
          <div className="space-y-1 text-sm text-slate-300">
            <p>Disponible para retirar <strong className="tabular-nums text-white">{formatChips(withdrawableCents)} fichas</strong></p>
            <p>Confirmá el retiro después de pagarle al jugador.</p>
          </div>
        ) : <p className="text-sm text-slate-300">Las fichas se descuentan de la tesorería y se acreditan en el saldo para jugar.</p>}
        <label className="grid gap-1 text-sm text-slate-200">
          Monto en fichas
          <input name="amount" inputMode="decimal" autoComplete="off" maxLength={13} required readOnly={pending}
            className="min-h-11 rounded-lg border border-white/15 bg-[#17223a] px-3 text-white" />
        </label>
        <button type="submit" disabled={pending} className={`${actionClassName} disabled:opacity-50`}>
          {pending ? "Registrando…" : action.confirm}
        </button>
      </form>}
      {result && <p role="status" className={`mt-3 text-sm ${result.ok ? "text-emerald-200" : "text-rose-200"}`}>{result.message}</p>}
    </dialog>
  </>;
}
