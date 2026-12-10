"use client";

import { useActionState } from "react";
import { resetHouseUserPassword } from "@/lib/platform-actions";

const field = "w-full rounded-lg border border-white/15 bg-slate-950 px-3 py-2";

type PasswordResetProps =
  | { users: { id: string; name: string; role: string; detail: string }[]; playerId?: never }
  | { playerId: string; users?: never };

export function HousePasswordReset({ users, playerId }: PasswordResetProps) {
  const [result, action, pending] = useActionState(
    async (_previous: { ok: boolean; message: string }, data: FormData) => {
      try {
        return await resetHouseUserPassword(data);
      } catch {
        return { ok: false, message: "No se pudo confirmar el cambio. Volvé a intentar." };
      }
    },
    { ok: false, message: "" },
  );

  if (users?.length === 0) return null;

  return <form action={action} className={`grid max-w-md gap-3 ${users ? "rounded-2xl border border-white/10 p-4" : ""}`}>
    {playerId ? <input type="hidden" name="userId" value={playerId} /> : <>
      <h2 className="font-semibold">Nueva contraseña</h2>
      <label className="grid gap-1 text-sm">Usuario
        <select name="userId" required defaultValue="" className={field}>
          <option value="" disabled>Elegí un usuario</option>
          {users?.map((user) => <option key={user.id} value={user.id}>{user.detail ? `${user.name} · ${user.detail}` : `${user.name} · ${user.role}`}</option>)}
        </select>
      </label>
    </>}
    <label className="grid gap-1 text-sm">Nueva contraseña
      <input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} className={field} />
    </label>
    <label className="grid gap-1 text-sm">Confirmar contraseña
      <input name="confirmation" type="password" autoComplete="new-password" required minLength={8} maxLength={72} className={field} />
    </label>
    <p className="text-sm text-slate-300">Entre 8 y 72 caracteres.{playerId ? " El jugador usa su CI y la nueva contraseña para ingresar." : ""}</p>
    <button type="submit" className="min-h-11 justify-self-start rounded-lg bg-sky-400 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50" disabled={pending}>
      {pending ? "Guardando…" : "Cambiar contraseña"}
    </button>
    {result.message ? <p role="status" className={result.ok ? "text-emerald-300" : "text-amber-200"}>{result.message}</p> : null}
  </form>;
}
