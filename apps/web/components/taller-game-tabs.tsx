"use client";

import { useState, type ReactNode } from "react";

export type TallerTab = "resumen" | "probabilidades" | "apariencia" | "sonido" | "publicacion";
const labels: [TallerTab, string][] = [
  ["resumen", "Resumen"], ["probabilidades", "Probabilidades"], ["apariencia", "Apariencia"], ["sonido", "Sonido"], ["publicacion", "Publicación"],
];

/** The game sheet's sections. Every panel stays mounted, so an unsaved odds table survives a tab change. */
export function TallerGameTabs({ panels, actions, initial = "resumen" }: { panels: Record<TallerTab, ReactNode>; actions: ReactNode; initial?: TallerTab }) {
  const [tab, setTab] = useState<TallerTab>(initial);
  return <div className="flex flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2c263b]">
      <div role="tablist" aria-label="Secciones del juego" className="flex flex-wrap gap-1">
        {labels.map(([id, label]) => <button key={id} id={`tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls={`panel-${id}`} onClick={() => setTab(id)}
          className={`min-h-11 border-b-2 px-4 text-sm font-semibold ${tab === id ? "border-violet-400 text-white" : "border-transparent text-[#b9b3c9] hover:text-white"}`}>{label}</button>)}
      </div>
      <div className="flex flex-wrap gap-2 pb-2">
        {actions}
        <button type="button" onClick={() => setTab("publicacion")} className="min-h-11 rounded-xl bg-[#7431ec] px-4 text-sm font-semibold text-white hover:bg-[#6526d6]">Revisar y publicar</button>
      </div>
    </div>
    {labels.map(([id]) => <div key={id} id={`panel-${id}`} role="tabpanel" aria-labelledby={`tab-${id}`} hidden={tab !== id}>{panels[id]}</div>)}
  </div>;
}
