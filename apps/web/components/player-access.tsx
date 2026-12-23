"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { LoginBannerCard } from "./login-banner-card";
import { PlatformLogin } from "@/components/platform-login";
import { palettes, type Appearance, type LoginBanner } from "@/lib/appearance";

export function PlayerAccess({ appearance, bannerImage, open, onClose }: { appearance: Appearance; bannerImage?: LoginBanner | null; open: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const palette = palettes[appearance.palette];
  const kairo = appearance.palette === "kairo";

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);

  return <dialog
    ref={dialog}
    data-player-access-dialog
    aria-labelledby="player-access-title"
    onClose={onClose}
    onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}
    className={`fixed inset-0 m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-[420px] overflow-y-auto rounded-3xl border border-[color:var(--access-line)] p-0 text-white shadow-2xl backdrop:bg-black/75 ${kairo ? "kairo-player-access" : ""}`}
    style={{
      backgroundColor: kairo ? "#160d26" : palette.ink,
      "--access-accent": kairo ? "#bd83ff" : palette.accent,
      "--access-ink": kairo ? "#fff" : palette.ink,
      "--access-line": kairo ? "#9353c999" : `color-mix(in srgb, ${palette.accent} 35%, transparent)`,
    } as CSSProperties}
  >
    {bannerImage ? <div className="relative overflow-hidden border-b border-[color:var(--access-line)]">
      <LoginBannerCard banner={bannerImage} reserveCloseButton />
      <h2 id="player-access-title" className="sr-only">Acceso de jugadores</h2>
      <button type="button" aria-label="Cerrar acceso" onClick={() => dialog.current?.close()} className="absolute top-2 right-2 z-10 grid size-10 place-items-center rounded-full border border-white/20 bg-black/70 text-xl">×</button>
    </div> : <div className={`relative isolate grid min-h-36 place-items-center overflow-hidden border-b border-[color:var(--access-line)] px-12 py-6 ${kairo ? "kairo-access-heading" : "bg-[color:var(--access-ink)]"}`}>
      {appearance.backgroundImage && <img src={appearance.backgroundImage} alt="" className="pointer-events-none absolute inset-0 -z-20 size-full object-cover" />}
      <div className="pointer-events-none absolute inset-0 -z-10 bg-linear-to-b from-black/25 to-[color:var(--access-ink)]" />
      <button type="button" aria-label="Cerrar acceso" onClick={() => dialog.current?.close()}
        className="absolute top-2 right-2 grid size-10 place-items-center rounded-full border border-white/20 bg-black/50 text-xl hover:border-[color:var(--access-accent)]">×</button>
      <div className="grid justify-items-center gap-3 text-center">
        {appearance.logoImage && <img src={appearance.logoImage} alt={appearance.brand} className="h-12 w-44 object-contain" />}
        <h2 id="player-access-title" className="text-xl font-bold">{appearance.logoImage ? "Acceso de jugadores" : appearance.brand}</h2>
      </div>
    </div>}
    <div className="p-5 sm:p-6">
      <PlatformLogin player />
    </div>
  </dialog>;
}
