"use client";

import { RouletteLoadScreen } from "./roulette-load-screen";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { loadHouseRoulette, playHouseRoulette } from "@/lib/house-play-actions";
import type { RouletteTheme } from "@homebet/proveedores/roulette-catalog";

export function RouletteDemoLauncher({ theme, duplicate = false, house = false, className }: {
  theme: RouletteTheme;
  duplicate?: boolean;
  house?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [openingBalance, setOpeningBalance] = useState<number | null>(null);
  const [loadError, setLoadError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  function close() {
    setOpen(false);
    if (house) router.refresh();
  }

  useEffect(() => {
    const modal = dialog.current;
    if (!open || !modal) return;
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    if (!modal.open) modal.showModal();
    return () => {
      if (modal.open) modal.close();
      document.documentElement.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    if (house) {
      setOpeningBalance(null);
      setLoadError("");
      void loadHouseRoulette(theme.slug).then((result) => {
        if (!active) return;
        if (!result.ok) setLoadError(result.message);
        else setOpeningBalance(result.state.balanceCents);
      }).catch(() => { if (active) setLoadError("No se pudo leer el saldo."); });
    }
    return () => { active = false; };
  }, [open, theme, house]);

  return <>
    <button type="button" tabIndex={duplicate ? -1 : undefined}
      onClick={() => { setLoadError(""); setOpeningBalance(null); setOpen(true); }}
      className={className ?? "mt-3 w-full rounded-lg border border-amber-300/25 bg-amber-300/10 px-3 py-2.5 text-xs font-bold text-amber-100 hover:bg-amber-300/20"}>
      {house ? "Jugar" : "Jugar demo"}
    </button>
    {open && <dialog ref={dialog} aria-label={house ? theme.name : `Demo de ${theme.name}`}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        close();
      }}
      className="rg-demo-dialog fixed inset-0 m-auto h-dvh max-h-dvh w-screen max-w-[480px] overflow-y-auto border border-white/15 bg-[#071015] p-0 text-white shadow-2xl backdrop:bg-black/90">
      {loadError
        ? <p role="alert" className="p-8 text-center text-amber-100">{loadError} <button onClick={close}>Salir</button></p>
        : <RouletteLoadScreen key={theme.slug} waitingForBalance={house && openingBalance === null} theme={theme} openingBalance={house ? openingBalance ?? undefined : undefined} play={house ? async (roundId, bets) => {
            const result = await playHouseRoulette(theme.slug, roundId, bets);
            if (!result.ok) throw new Error(result.message);
            return result.state;
          } : undefined} onExit={close} />}
    </dialog>}
  </>;
}
