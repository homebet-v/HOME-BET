"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RoadPlayer } from "./road-player";

export function RoadLauncher({ slug, name, className, duplicate = false }: { slug: string; name: string; className?: string; duplicate?: boolean }) {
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
    {open && <dialog ref={dialog} aria-label={name} onCancel={event => {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      close();
    }} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-[#0b1615] p-0 text-white backdrop:bg-[#0b1615]">
      <RoadPlayer slug={slug} name={name} onExit={close} />
    </dialog>}
  </>;
}
