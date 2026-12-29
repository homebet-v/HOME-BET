"use client";

import { useState, useTransition } from "react";
import type { HouseHomeSettings } from "@/lib/game-showcase";
import { saveHomeOption } from "@/lib/house-lobby-banner-actions";

type Option = "timer" | "providers";
const options: { id: Option; key: keyof HouseHomeSettings; label: string; hint: string }[] = [
  { id: "providers", key: "showProviders", label: "Mostrar los proveedores en el inicio", hint: "La página de Juegos los muestra siempre." },
  { id: "timer", key: "showTimer", label: "Mostrar la barra de tiempo debajo de Juegos nuevos", hint: "Juegos nuevos y Próximamente cambian solos cada 10 segundos, de 2 en 2." },
];

/** `settings` is undefined while they cannot be read (migration 0098 not applied). */
export function HomeSettings({ settings, canEdit }: { settings: HouseHomeSettings | undefined; canEdit: boolean }) {
  const [values, setValues] = useState<HouseHomeSettings>(settings ?? { showTimer: false, showProviders: false });
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const disabled = pending || !canEdit || settings === undefined;

  function change(option: (typeof options)[number], next: boolean) {
    setValues(current => ({ ...current, [option.key]: next }));
    setMessage(null);
    start(async () => {
      const result = await saveHomeOption(option.id, next).catch(() => ({ ok: false as const, message: "No se pudo conectar." }));
      if (!result.ok) setValues(current => ({ ...current, [option.key]: !next }));
      setMessage({ ok: result.ok, text: result.message });
    });
  }

  return <section aria-labelledby="home-settings-title" className="house-admin-card mt-6 rounded-xl border border-white/10 p-4">
    <h2 id="home-settings-title" className="font-semibold">Inicio de la casa</h2>
    <p className="mt-1 text-sm text-white/70">Elegí qué más se muestra en la página de inicio. Todo empieza apagado.</p>
    <div className="mt-3 flex flex-col gap-1">
      {options.map(option => <label key={option.id} className={`flex min-h-11 items-start gap-3 py-2 text-sm ${disabled ? "opacity-60" : "cursor-pointer"}`}>
        <input type="checkbox" role="switch" checked={values[option.key]} disabled={disabled} onChange={event => change(option, event.target.checked)} className="mt-0.5 size-5 shrink-0 accent-violet-500" />
        <span className="flex flex-col gap-0.5"><span>{option.label}</span><span className="text-xs text-white/60">{option.hint}</span></span>
      </label>)}
    </div>
    {settings === undefined && <p className="mt-2 text-xs text-amber-200">Estas opciones se activan cuando Home aplique la actualización pendiente.</p>}
    {message && <p role="status" className={`mt-2 text-xs ${message.ok ? "text-emerald-300" : "text-amber-200"}`}>{message.text}</p>}
  </section>;
}
