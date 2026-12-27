"use client";

import { useState } from "react";

/** The player's code, with buttons to copy it or share the sign-up link. */
export function ReferralShare({ code, link, houseName }: { code: string; link: string; houseName: string }) {
  const [notice, setNotice] = useState("");

  async function copy(value: string, done: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(done);
    } catch {
      setNotice("No se pudo copiar. Copialo a mano.");
    }
  }

  async function share() {
    const text = `Registrate en ${houseName} con mi código ${code}.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: houseName, text, url: link });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copy(`${text} ${link}`, "Link copiado.");
  }

  return <div className="space-y-3">
    <p className="rounded-lg border border-dashed border-white/25 bg-black/30 py-3 text-center font-mono text-3xl font-bold tracking-[0.3em]" aria-label={`Tu código: ${code.split("").join(" ")}`}>{code}</p>
    <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={() => void copy(code, "Código copiado.")} className="min-h-11 rounded-lg border border-white/15 font-semibold hover:bg-white/5">Copiar código</button>
      <button type="button" onClick={() => void share()} className="min-h-11 rounded-lg bg-violet-600 font-semibold hover:bg-violet-500">Compartir link</button>
    </div>
    <p role="status" className="min-h-5 text-center text-xs text-white/75">{notice}</p>
  </div>;
}
