"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { claimWelcomePopup } from "@/lib/house-welcome-popup-actions";

export function WelcomePopupDialog({ imageUrl, alt, trigger, popup }: {
  imageUrl: string;
  alt: string;
  trigger?: ReactNode;
  popup?: { id: string; version: string };
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const id = popup?.id;
  const version = popup?.version;
  useEffect(() => {
    const banner = image.current;
    if (!id || !version || !banner) return;
    let requested = false;
    const openForPlayer = () => {
      if (requested) return;
      requested = true;
      void claimWelcomePopup(id, version).then((shown) => {
        if (shown && dialog.current && !dialog.current.open) dialog.current.showModal();
      }).catch(() => {});
    };
    banner.addEventListener("load", openForPlayer);
    if (banner.complete && banner.naturalWidth > 0) openForPlayer();
    return () => banner.removeEventListener("load", openForPlayer);
  }, [id, version]);

  return <>
    {trigger && <button type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}
      className="rounded-md border border-white/20 px-3 py-2 text-sm font-semibold hover:bg-white/10">
      {trigger}
    </button>}
    <dialog ref={dialog} aria-label={popup ? "Anuncio de bienvenida" : "Vista previa del anuncio"}
      className="fixed inset-0 m-auto w-fit max-w-[min(92vw,40rem)] overflow-visible rounded-xl border-0 bg-transparent p-0 text-white shadow-2xl backdrop:bg-black/75">
      <button type="button" aria-label="Cerrar anuncio" onClick={() => dialog.current?.close()}
        className="absolute top-2 right-2 grid size-11 place-items-center rounded-full bg-[#151a2b] text-2xl leading-none text-white shadow-md hover:bg-[#2a3250] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
        <span aria-hidden="true">×</span>
      </button>
      {/* Uploaded artwork controls its own aspect ratio and uses a signed or local preview URL. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={image} src={imageUrl} alt={alt || "Anuncio de bienvenida"}
        className="block max-h-[calc(100dvh-3rem)] max-w-full rounded-xl object-contain" />
    </dialog>
  </>;
}
