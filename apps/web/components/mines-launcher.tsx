"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { MinesSessionView } from "@homebet/proveedores/mines-engine";
import { loadHouseMines } from "@/lib/house-play-actions";
import { demoChipArt } from "@/lib/demo-chip-assets";
import { preloadGameImage } from "@/lib/preload-game-image";

const cover = "/images/games/minas.png?v=2";
const startupImages = [
  cover,
  "/images/engine-demos/minas-cristal-scene.webp",
  "/images/engine-demos/boveda-gema.webp",
  "/images/engine-demos/boveda-mina.webp",
  "/images/kairobet/logo-falcon.webp?v=2",
  ...demoChipArt,
];

function MinesLoadingGame({ onExit }: { onExit: () => void }) {
  const [loaded, setLoaded] = useState<{ Player: typeof import("./mines-demo").MinesDemo; session: MinesSessionView } | null>(null);
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let completed = 0;
    const total = startupImages.length + 2;
    async function track<T>(task: Promise<T>): Promise<T> {
      const result = await task;
      completed++;
      if (active) setPercent(Math.floor(completed * 100 / total));
      return result;
    }

    const engine = track(import("./mines-demo"));
    const session = track(loadHouseMines().then(result => {
      if (!result.ok) throw new Error(result.message);
      return result.state;
    }));
    const images = Promise.all(startupImages.map(src => track(preloadGameImage(src))));
    void Promise.all([engine, session, images]).then(([module, state]) => {
      if (active) setLoaded({ Player: module.MinesDemo, session: state });
    }).catch(() => {
      if (active) setError("No se pudo completar la carga del juego. Reintentá en unos segundos.");
      active = false;
    });
    return () => { active = false; };
  }, [attempt]);

  if (loaded) return <loaded.Player onExit={onExit} house initialSession={loaded.session} />;

  return <div className="flex h-full w-full flex-col items-center justify-center gap-6 bg-[radial-gradient(ellipse_at_center,#30204b_0%,#160e22_50%,#0a0610_100%)] px-7 text-center">
    <img src={cover} alt="Minas de Cristal" className="w-full max-w-sm rounded-xl border border-amber-300/40 shadow-[0_0_40px_#793dcc50]" />
    <div className="w-full max-w-xs">
      <div className="mb-3 flex items-center justify-between text-sm font-semibold text-amber-100">
        <span>Cargando juego</span><span className="tabular-nums text-cyan-200">{percent}%</span>
      </div>
      <div role="progressbar" aria-label="Carga de Minas de Cristal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-3 overflow-hidden rounded-full border border-amber-300/40 bg-black/50">
        <div className="h-full rounded-full bg-gradient-to-r from-violet-600 via-fuchsia-400 to-cyan-300 transition-[width] duration-200" style={{ width: `${percent}%` }} />
      </div>
      {error ? <div className="mt-4 space-y-3">
        <p role="alert" className="text-sm text-amber-100">{error}</p>
        <button type="button" className="rounded-full border border-cyan-300/50 bg-cyan-300/10 px-6 py-2 text-sm font-semibold text-cyan-100" onClick={() => { setError(""); setPercent(0); setAttempt(n => n + 1); }}>Reintentar</button>
      </div> : <p role="status" className="mt-3 text-xs text-violet-200/80">Preparando recursos y cuenta…</p>}
    </div>
    <button type="button" onClick={onExit} className="rounded-full border border-white/20 px-5 py-2 text-sm text-white/80">Volver</button>
  </div>;
}

export function MinesLauncher({ className, duplicate = false }: { className?: string; duplicate?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    dialog.current?.showModal();
    return () => { document.documentElement.style.overflow = previous; };
  }, [open]);
  function close() {
    dialog.current?.close();
    setOpen(false);
    router.refresh();
  }
  return <>
    <button type="button" tabIndex={duplicate ? -1 : undefined} className={className ?? "mt-3 w-full rounded-lg border border-amber-300/25 bg-amber-300/10 px-3 py-2.5 text-xs font-bold text-amber-100"} onClick={() => setOpen(true)}>Jugar</button>
    {open && <dialog ref={dialog} aria-label="Minas de Cristal" onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); close(); }} className="slot-demo-dialog fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden rounded-none border-0 bg-[#0a0610] p-0 text-white backdrop:bg-[#0a0610]">
      <div className="flex h-full min-h-0 justify-center"><MinesLoadingGame onExit={close} /></div>
    </dialog>}
  </>;
}
