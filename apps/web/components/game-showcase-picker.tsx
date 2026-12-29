"use client";

import { useState, useTransition } from "react";
import { setGameShowcase } from "@/lib/game-showcase-actions";

type Kind = "new" | "soon" | null;
const options: { value: Kind; label: string; hint: string }[] = [
  { value: null, label: "No mostrar", hint: "El juego no aparece en esas filas." },
  { value: "new", label: "Juegos nuevos", hint: "Se ve en las casas que ya lo tienen activo, de 2 en 2." },
  { value: "soon", label: "Próximamente", hint: "Cartel difuminado, sin nombre, en las casas que todavía no lo tienen." },
];

/** `current` is undefined while migration 0098 is not applied. */
export function GameShowcasePicker({ slug, current }: { slug: string; current: Kind | undefined }) {
  const [value, setValue] = useState<Kind>(current ?? null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const unavailable = current === undefined;

  function pick(next: Kind) {
    const previous = value;
    setValue(next);
    setMessage(null);
    start(async () => {
      const result = await setGameShowcase(slug, next).catch(() => ({ ok: false, message: "No se pudo conectar." }));
      if (!result.ok) setValue(previous);
      setMessage({ ok: result.ok, text: result.message });
    });
  }

  return <fieldset className="flex flex-col gap-2.5" disabled={pending || unavailable}>
    <legend className="mb-1 text-sm font-semibold">Inicio de las casas</legend>
    {options.map(option => <label key={String(option.value)} className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${value === option.value ? "border-violet-400 bg-violet-500/10" : "border-[#2c263b] hover:bg-white/5"} ${unavailable ? "cursor-not-allowed opacity-60" : ""}`}>
      <input type="radio" name={`showcase-${slug}`} checked={value === option.value} onChange={() => pick(option.value)} className="mt-0.5 size-4 accent-violet-400" />
      <span className="flex flex-col gap-0.5"><span className="font-semibold">{option.label}</span><span className="text-xs text-[#b9b3c9]">{option.hint}</span></span>
    </label>)}
    {unavailable && <p className="text-xs text-amber-200">Disponible cuando se aplique la migración 0098.</p>}
    {message && <p role="status" className={`text-xs ${message.ok ? "text-emerald-300" : "text-amber-200"}`}>{message.text}</p>}
  </fieldset>;
}
