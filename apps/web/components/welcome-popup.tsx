"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { claimWelcomePopup } from "@/lib/house-welcome-popup-actions";

export function WelcomePopupDialog({ imageUrl, alt, trigger, popup, children }: {
  imageUrl: string;
  alt: string;
  trigger?: ReactNode;
  popup?: { id: string; version: string };
  children?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const requested = useRef(false);
  const [finished, setFinished] = useState(false);
  const id = popup?.id;
  const version = popup?.version;
  useEffect(() => {
    const banner = image.current;
    if (!id || !version || !banner) return;
    const openForPlayer = () => {
      if (requested.current) return;
      requested.current = true;
      const modal = dialog.current;
      void claimWelcomePopup(id, version).then((shown) => {
        if (!modal || dialog.current !== modal) return;
        if (shown && !modal.open) modal.showModal();
        if (!shown) setFinished(true);
      }).catch(() => {
        if (dialog.current === modal) setFinished(true);
      });
    };
    const skipBrokenImage = () => setFinished(true);
    banner.addEventListener("load", openForPlayer);
    banner.addEventListener("error", skipBrokenImage);
    if (banner.complete) {
      if (banner.naturalWidth > 0) openForPlayer();
      else queueMicrotask(skipBrokenImage);
    }
    return () => {
      banner.removeEventListener("load", openForPlayer);
      banner.removeEventListener("error", skipBrokenImage);
    };
  }, [id, version]);

  if (popup && finished) return children;

  return <>
    {popup && <div aria-busy="true" className="min-h-dvh bg-[#0b0d16]" />}
    {trigger && <button type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}
      className="rounded-md border border-white/20 px-3 py-2 text-sm font-semibold hover:bg-white/10">
      {trigger}
    </button>}
    <dialog ref={dialog} aria-label={popup ? "Anuncio de bienvenida" : "Vista previa del anuncio"}
      onClose={popup ? () => setFinished(true) : undefined}
      className="fixed inset-0 m-auto w-fit max-w-[min(92vw,40rem)] overflow-visible rounded-xl border-0 bg-transparent p-0 text-white shadow-2xl backdrop:bg-black/75">
      <button type="button" aria-label="Cerrar anuncio" onClick={() => dialog.current?.close()}
        className="absolute top-2 right-2 grid size-11 place-items-center rounded-full bg-[#151a2b] text-2xl leading-none text-white shadow-md hover:bg-[#2a3250] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
        <span aria-hidden="true">×</span>
      </button>
      {/* Uploaded artwork controls its own aspect ratio and uses a signed or local preview URL. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={image} src={imageUrl} alt={alt || "Anuncio de bienvenida"} fetchPriority={popup ? "high" : undefined}
        className="block max-h-[calc(100dvh-3rem)] max-w-full rounded-xl object-contain" />
    </dialog>
  </>;
}
