"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

export function MessageRefresh({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <button type="button" disabled={pending} onClick={() => startTransition(() => router.refresh())}
    aria-label={pending ? "Actualizando mensajes" : "Actualizar mensajes"} title="Actualizar mensajes"
    className="rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-50">
    {compact ? <span aria-hidden="true" className={pending ? "inline-block motion-safe:animate-spin" : "inline-block"}>↻</span> : pending ? "Actualizando…" : "Actualizar"}
  </button>;
}
