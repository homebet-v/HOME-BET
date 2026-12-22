"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useRef, useState } from "react";
import { loadPlayerMessages } from "@/lib/house-message-actions";
import { publicPath } from "@/lib/public-path";
import { useHouseMessageRealtime } from "./house-message-realtime";
import { HouseMessageThread } from "./house-message-thread";
import { NavIcon } from "./nav-icon";
import { usePlayerSession } from "./player-session";
import "./player-chat-bubble.css";

type Conversation = NonNullable<Awaited<ReturnType<typeof loadPlayerMessages>>>;

export function PlayerChatBubble({ houseName, slug }: { houseName: string; slug: string }) {
  const titleId = useId();
  const pathname = usePathname();
  const account = usePlayerSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef(0);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    const current = ++request.current;
    setLoading(true);
    setError("");
    try {
      const next = await loadPlayerMessages();
      if (request.current !== current) return;
      setConversation(next);
      if (!next) setError("Volvé a ingresar a tu cuenta para seguir conversando.");
    } catch {
      if (request.current === current) setError("No se pudo cargar el chat. Cerralo y volvé a abrirlo.");
    } finally {
      if (request.current === current) setLoading(false);
    }
  }

  const fullHistory = publicPath(pathname || "/").replace(/\/$/, "") === "/mensajes";
  useHouseMessageRealtime({ enabled: open && Boolean(account) && !fullHistory, onMessage: () => void refresh() });
  if (fullHistory) return null;
  return <>
    <button type="button" aria-label="Abrir chat de atención" aria-haspopup="dialog" title="Chat de atención"
      className="player-chat-launch fixed right-[max(1rem,env(safe-area-inset-right))] z-40 grid size-12 place-items-center rounded-full border bg-[#12111e] text-white shadow-lg ring-4 ring-black/20 hover:brightness-125 focus-visible:outline-2 focus-visible:outline-offset-4"
      onClick={() => { dialog.current?.showModal(); setOpen(true); if (account) void refresh(); }}>
      <NavIcon href="/mensajes" className="player-chat-launch-icon size-5" />
      <span className="player-chat-launch-typing" aria-hidden="true"><i></i><i></i><i></i></span>
    </button>

    <dialog ref={dialog} aria-labelledby={titleId}
      onClose={() => { request.current++; setOpen(false); setLoading(false); }}
      className="player-chat-dialog fixed inset-auto m-0 overflow-hidden rounded-2xl border p-0 text-slate-100 shadow-2xl">
      <div className="flex h-full min-h-0 flex-col">
        <header className="player-chat-header flex shrink-0 items-center gap-3 p-3">
          <span className="player-chat-avatar grid size-10 shrink-0 place-items-center overflow-hidden rounded-full">
            {slug === "kairobet" ? <img src="/images/kairobet/support-avatar.webp" alt="" className="size-full object-cover" /> : <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 14v-2a8 8 0 0 1 16 0v2M4 13a2 2 0 0 1 2-2h1v7H6a2 2 0 0 1-2-2zm16 0a2 2 0 0 0-2-2h-1v7h1a2 2 0 0 0 2-2zm-2 5a4 4 0 0 1-4 3h-2" /></svg>}
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-sm font-semibold">Soporte {houseName}</h2>
            <p className="truncate text-xs text-slate-300">Atención al jugador</p>
          </div>
          <button type="button" aria-label="Cerrar chat" className="player-chat-header-button text-xl"
            onClick={() => dialog.current?.close()}>×</button>
        </header>

        {!account ? <div className="grid flex-1 content-center justify-items-start gap-3 p-5 text-sm">
          <p>Ingresá a tu cuenta para escribirle al equipo de {houseName}.</p>
          <Link href="/cuenta" onClick={() => dialog.current?.close()} className="rounded-lg bg-white/10 px-3 py-2 font-semibold hover:bg-white/15">Ir a mi cuenta</Link>
        </div> : <>
          {error && <p role="alert" className="border-b border-white/10 px-3 py-2 text-xs text-amber-200">{error}</p>}
          {conversation ? <HouseMessageThread docked side="player" canWrite messages={conversation.messages} status={conversation.status}
            historyKey="player-chat" onSent={() => void refresh()}
            beforeComposer={<nav aria-label="Accesos rápidos" className="player-chat-shortcuts">
              {[{ href: "/cargar", label: "Cargas", icon: "/cargar" }, { href: "/retiros", label: "Retiros", icon: "/retiros" }, { href: "/mensajes", label: "Historial", icon: "/historial" }].map(item =>
                <Link key={item.href} href={item.href} onClick={() => dialog.current?.close()}>
                  <NavIcon href={item.icon} className="size-4" />{item.label}
                </Link>)}
            </nav>}
          /> : loading && <p role="status" className="p-4 text-sm text-slate-300">Cargando conversación…</p>}
        </>}
      </div>
    </dialog>
  </>;
}
