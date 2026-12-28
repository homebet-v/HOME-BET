"use client";

import { useState, type ReactNode } from "react";

/** Tabs for a Home sheet. Every panel stays mounted, so a half-filled form survives a tab change. */
export function PanelTabs<T extends string>({ tabs, panels, label, initial, actions }: {
  tabs: readonly (readonly [T, string])[];
  panels: Record<T, ReactNode>;
  label: string;
  initial: T;
  actions?: ReactNode;
}) {
  const [tab, setTab] = useState<T>(initial);
  return <div className="flex flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2c263b]">
      <div role="tablist" aria-label={label} className="flex flex-wrap gap-1">
        {tabs.map(([id, text]) => <button key={id} id={`tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls={`panel-${id}`} onClick={() => setTab(id)}
          className={`min-h-11 border-b-2 px-4 text-sm font-semibold ${tab === id ? "border-violet-400 text-white" : "border-transparent text-[#b9b3c9] hover:text-white"}`}>{text}</button>)}
      </div>
      {actions && <div className="flex flex-wrap gap-2 pb-2">{actions}</div>}
    </div>
    {tabs.map(([id]) => <div key={id} id={`panel-${id}`} role="tabpanel" aria-labelledby={`tab-${id}`} hidden={tab !== id}>{panels[id]}</div>)}
  </div>;
}
