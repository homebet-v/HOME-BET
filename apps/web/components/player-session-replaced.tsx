"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { endSession } from "@/lib/platform-actions";

/** Says why the player was signed out after their account was opened on another device. */
export function PlayerSessionReplaced() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  async function acknowledge() {
    setLeaving(true);
    try {
      await endSession();
    } finally {
      router.refresh();
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="player-session-replaced-title" aria-describedby="player-session-replaced-body"
      onCancel={(event) => { event.preventDefault(); void acknowledge(); }}
      className="fixed inset-0 m-auto w-[min(92vw,24rem)] rounded-2xl border border-white/15 bg-[#151422] p-5 text-white shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm">
      <h2 id="player-session-replaced-title" className="text-lg font-semibold">Tu cuenta se abrió en otro dispositivo</h2>
      <p id="player-session-replaced-body" className="mt-2 text-sm text-slate-300">
        Por seguridad, tu cuenta queda abierta en un solo dispositivo y cerramos la sesión acá. Si no fuiste vos, avisale a la casa por el chat de soporte.
      </p>
      <button type="button" disabled={leaving} onClick={() => void acknowledge()}
        className="mt-5 min-h-11 w-full rounded-xl bg-violet-600 px-4 text-sm font-semibold hover:bg-violet-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300 disabled:opacity-60">
        Entendido
      </button>
    </dialog>
  );
}
