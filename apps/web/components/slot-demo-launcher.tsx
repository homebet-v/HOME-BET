"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { defaultSlotTheme, slotThemes, type SlotGame } from "@homebet/proveedores/catalog";

import { usePlayerSession } from "@/components/player-session";
import { readGameSounds } from "@/lib/game-sound-actions";
import { emptyGameSounds, type GameSoundSet } from "@/lib/game-sound-files";
import { loadHouseSlot, pickHouseCashJackpotCell, playHouseSlot, settleHouseSlotBonus } from "@/lib/house-play-actions";
import { preloadGameImage } from "@/lib/preload-game-image";
import { slotStartupImages, slotVisualProfile } from "@/lib/slot-visual-profile";

const SlotPlayer = dynamic(() => import("@/components/slot-player"), { ssr: false, loading: () => <p className="p-8 text-center text-sm text-slate-400">Preparando el motor…</p> });

export function SlotDemoLauncher({ game, duplicate = false, label = "Probar con fichas demo", className = "", autoOpen = false, hideTrigger = false, house = false }: { game: SlotGame; duplicate?: boolean; label?: string; className?: string; autoOpen?: boolean; hideTrigger?: boolean; house?: boolean }) {
  const router = useRouter();
  const account = usePlayerSession();
  const firstHouseLoad = useRef<Promise<Awaited<ReturnType<typeof loadHouseSlot>>> | null>(null);
  const cash = useMemo(() => house ? {
    load: () => {
      const request = firstHouseLoad.current ?? loadHouseSlot(game.slug);
      firstHouseLoad.current = request;
      return request.finally(() => {
        if (firstHouseLoad.current === request) firstHouseLoad.current = null;
      });
    },
    spin: (roundId: string, betCents: number, iceChoice?: number) => playHouseSlot(game.slug, roundId, betCents, iceChoice),
    bonus: (roundId: string) => settleHouseSlotBonus(game.slug, roundId),
    pickJackpot: (roundId: string, cell: number) => pickHouseCashJackpotCell(game.slug, roundId, cell),
  } : undefined, [house, game.slug]);
  const [open, setOpen] = useState(autoOpen);
  const [sounds, setSounds] = useState<GameSoundSet>(emptyGameSounds);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    dialog.current?.showModal();
    let alive = true;
    void readGameSounds(game.slug).then((next) => { if (alive) setSounds(next); }).catch(() => { if (alive) setSounds(emptyGameSounds); });
    return () => { alive = false; document.documentElement.style.overflow = previous; };
  }, [open, game.slug]);
  function prepare() {
    const theme = slotThemes[game.themeSlug ?? game.slug] ?? defaultSlotTheme;
    void Promise.allSettled(slotStartupImages(game, slotVisualProfile(game, theme)).map(preloadGameImage));
    void import("@/components/slot-player").catch(() => {});
  }
  function closeGame() {
    firstHouseLoad.current = null;
    dialog.current?.close();
    setOpen(false);
    if (house) router.refresh();
  }
  function openGame() {
    if (house && !firstHouseLoad.current) {
      const request = loadHouseSlot(game.slug);
      void request.catch(() => {});
      firstHouseLoad.current = request;
    }
    prepare();
    setOpen(true);
  }
  return <>
    {!hideTrigger && <button type="button" tabIndex={duplicate ? -1 : undefined} onPointerDown={prepare} onClick={openGame} className={className || "mt-3 w-full rounded-lg border border-amber-300/25 bg-amber-300/10 px-3 py-2.5 text-xs font-bold text-amber-100 hover:bg-amber-300/20"}>{label}</button>}
    {open && <dialog ref={dialog} aria-label={house ? game.name : `Demo de ${game.name}`} onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); closeGame(); }} className="slot-demo-dialog fixed inset-0 m-auto h-dvh max-h-dvh w-screen max-w-4xl overflow-y-auto rounded-none sm:h-[calc(100dvh-24px)] sm:max-h-[calc(100dvh-24px)] sm:w-[calc(100vw-24px)] border border-white/15 bg-[#070a13] p-0 text-white shadow-2xl backdrop:bg-black/85"><SlotPlayer game={game} house={cash} initialHouseBalance={account?.balanceCents ?? null} sounds={sounds} onExit={closeGame} /></dialog>}
  </>;
}

