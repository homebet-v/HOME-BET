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
  const [approved, setApproved] = useState(!popup);
  const [loaded, setLoaded] = useState(!popup);
  const id = popup?.id;
  const version = popup?.version;
  const ready = approved && loaded;

  useEffect(() => {
    const banner = image.current;
    const modal = dialog.current;
    if (!id || !version || !banner || !modal || requested.current) return;
    if (banner.complete && !banner.naturalWidth) {
      setFinished(true);
      return;
    }
    requested.current = true;
    if (banner.complete) setLoaded(true);

    // Begin the eligibility request while the browser downloads the artwork.
    // The native dialog immediately keeps the lobby in the background.
    if (!modal.open) modal.showModal();
    void claimWelcomePopup(id, version).then((shown) => {
      if (dialog.current !== modal || !modal.open) return;
      if (shown) setApproved(true);
      else modal.close();
    }).catch(() => {
      if (dialog.current === modal && modal.open) modal.close();
    });
  }, [id, version]);

  return <>
    {trigger && <button type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}
      className="rounded-md border border-white/20 px-3 py-2 text-sm font-semibold hover:bg-white/10">
      {trigger}
    </button>}
    {(!popup || !finished) && <dialog ref={dialog} aria-label={popup ? "Anuncio de bienvenida" : "Vista previa del anuncio"}
      onClose={popup ? () => setFinished(true) : undefined}
      className={`fixed inset-0 m-auto max-w-[min(92vw,40rem)] overflow-visible rounded-xl border-0 bg-transparent p-0 text-white shadow-2xl backdrop:bg-black/30 backdrop:backdrop-blur-sm ${ready ? "w-fit" : "w-[min(92vw,40rem)]"}`}>
      {!ready && <div role="status" className="grid aspect-[2/1] place-items-center rounded-xl border border-violet-400/30 bg-[#1b102a]">
        <span className="size-8 animate-spin rounded-full border-2 border-violet-200/25 border-t-violet-200 motion-reduce:animate-none" aria-label="Cargando anuncio" />
      </div>}
      <img ref={image} src={imageUrl} alt={alt || "Anuncio de bienvenida"} fetchPriority={popup ? "high" : undefined}
        onLoad={() => setLoaded(true)}
        onError={popup ? () => { dialog.current?.close(); setFinished(true); } : undefined}
        className={`max-h-[calc(100dvh-3rem)] max-w-full rounded-xl object-contain ${ready ? "block" : "pointer-events-none invisible absolute inset-0"}`} />
      <button type="button" aria-label="Cerrar anuncio" onClick={() => dialog.current?.close()}
        className="absolute top-2 right-2 grid size-11 place-items-center rounded-full bg-[#151a2b] text-2xl leading-none text-white shadow-md hover:bg-[#2a3250] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
        <span aria-hidden="true">×</span>
      </button>
    </dialog>}
    {children}
  </>;
}
