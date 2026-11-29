"use client";

import { useActionState, useRef } from "react";
import { resetHouseUserPassword } from "@/lib/platform-actions";

const field = "w-full rounded-lg border border-white/15 bg-slate-950 px-3 py-2";

export function HousePasswordReset({ users }: { users: { id: string; name: string; role: string; detail: string }[] }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [result, action, pending] = useActionState(
    async (_previous: { ok: boolean; message: string }, data: FormData) => {
      const next = await resetHouseUserPassword(data);
      if (next.ok) {
        for (const name of ["password", "confirmation"]) {
          const input = formRef.current?.elements.namedItem(name);
          if (input instanceof HTMLInputElement) input.value = "";
        }
      }
      return next;
    },
    { ok: false, message: "" },
  );

  if (!users.length) return null;

  return <form ref={formRef} action={action} className="grid max-w-md gap-3 rounded-2xl border border-white/10 p-4">
    <h2 className="font-semibold">Nueva contraseña</h2>
    <label className="grid gap-1 text-sm">Usuario
      <select name="userId" required defaultValue="" className={field}>
        <option value="" disabled>Elegí un usuario</option>
        {users.map((user) => <option key={user.id} value={user.id}>{user.detail ? `${user.name} · ${user.detail}` : `${user.name} · ${user.role}`}</option>)}
      </select>
    </label>
    <label className="grid gap-1 text-sm">Contraseña
      <input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} className={field} />
    </label>
    <label className="grid gap-1 text-sm">Confirmar contraseña
      <input name="confirmation" type="password" autoComplete="new-password" required minLength={8} maxLength={72} className={field} />
    </label>
    <p className="text-sm text-slate-300">Entre 8 y 72 caracteres. La sesión anterior del usuario se cierra.</p>
    <button className="justify-self-start rounded-lg bg-sky-400 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50" disabled={pending}>
      {pending ? "Guardando…" : "Cambiar contraseña"}
    </button>
    {result.message ? <p role="status" className={result.ok ? "text-emerald-300" : "text-amber-200"}>{result.message}</p> : null}
  </form>;
}
