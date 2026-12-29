"use client";

import { useState, useTransition } from "react";
import { saveShowcaseTimer } from "@/lib/house-lobby-banner-actions";

/** `showTimer` is undefined while the setting cannot be read (migration 0098 not applied). */
export function ShowcaseSettings({ showTimer, canEdit }: { showTimer: boolean | undefined; canEdit: boolean }) {
  const [value, setValue] = useState(showTimer ?? false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const disabled = pending || !canEdit || showTimer === undefined;

  function change(next: boolean) {
    setValue(next);
    setMessage(null);
    start(async () => {
      const result = await saveShowcaseTimer(next).catch(() => ({ ok: false as const, message: "No se pudo conectar." }));
      if (!result.ok) setValue(!next);
      setMessage({ ok: result.ok, text: result.message });
    });
  }

  return <section aria-labelledby="showcase-settings-title" className="house-admin-card mt-6 rounded-xl border border-white/10 p-4">
    <h2 id="showcase-settings-title" className="font-semibold">Cintas del inicio</h2>
    <p className="mt-1 text-sm text-white/70">Juegos nuevos y Próximamente cambian solos cada 10 segundos, de 2 en 2.</p>
    <label className={`mt-4 flex min-h-11 items-center gap-3 text-sm ${disabled ? "opacity-60" : "cursor-pointer"}`}>
      <input type="checkbox" role="switch" checked={value} disabled={disabled} onChange={event => change(event.target.checked)} className="size-5 accent-violet-500" />
      <span>Mostrar la barra de tiempo debajo de Juegos nuevos</span>
    </label>
    {showTimer === undefined && <p className="mt-2 text-xs text-amber-200">Esta opción se activa cuando Home aplique la actualización pendiente.</p>}
    {message && <p role="status" className={`mt-2 text-xs ${message.ok ? "text-emerald-300" : "text-amber-200"}`}>{message.text}</p>}
  </section>;
}
