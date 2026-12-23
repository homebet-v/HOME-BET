import Link from "next/link";
import { MessageHistoryScroll } from "./message-history-scroll";
import { HouseMessageEdit } from "./house-message-edit";
import { HouseMessageChat } from "./house-message-chat";
import type { ReactNode } from "react";
import type { HouseMessage, MessageStatus } from "@/lib/house-messages";
import { portalPath } from "@/lib/support-path";

const dateTime = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion" });
export function messageDate(date: string) {
  return dateTime.format(new Date(date));
}

export const messageStatusLabel = { open: "Abierta", resolved: "Resuelta" } as const;

export function HouseMessageThread({ messages, side, status, playerId, olderHref, newerHref, canWrite, historyKey = "", docked = false, onSent, beforeComposer, supportBase, allowAttachment = true, guest = false }: {
  messages: readonly HouseMessage[];
  side: "house" | "player";
  status?: MessageStatus;
  playerId?: string;
  olderHref?: string;
  newerHref?: string;
  canWrite: boolean;
  historyKey?: string;
  docked?: boolean;
  onSent?: () => void;
  beforeComposer?: ReactNode;
  supportBase?: string;
  allowAttachment?: boolean;
  guest?: boolean;
}) {
  const compact = side === "house" || docked;
  const history = <>
    {(olderHref || newerHref) && <nav aria-label="Historial de mensajes" className="flex flex-wrap gap-4 text-sm text-sky-300">
      {olderHref && <Link href={olderHref}>Mensajes anteriores</Link>}
      {newerHref && <Link href={newerHref}>Mensajes más recientes</Link>}
    </nav>}
    {messages.length ? <ol className="flex flex-col gap-3" aria-label="Conversación">
      {messages.map(message => {
        const own = message.author_side === side;
        const alignment = own ? "self-end" : "self-start";
        const bubble = side === "house"
          ? (own ? "border-[#346087] bg-[#173454] shadow-sm shadow-black/40" : "border-[#60497a] bg-[#35254d] shadow-sm shadow-black/40")
          : (own ? "border-sky-400/25 bg-sky-400/10" : "border-white/10 bg-white/5");
        const dockedStyle = docked ? (own ? "player-chat-message-own" : "player-chat-message-staff") : "";
        return <li key={message.id} className={`max-w-[90%] border px-3 py-2 sm:max-w-[82%] ${side === "house" ? "rounded-[5px]" : "rounded-xl"} ${alignment} ${bubble} ${dockedStyle}`}>
          <p className="flex flex-wrap items-baseline gap-x-3 text-[11px] text-slate-300">
            <strong>{own ? (side === "house" ? "Equipo de la casa" : "Vos") : (side === "house" ? guest ? "Desconocido" : "Jugador" : "Equipo de la casa")}</strong>
            <time dateTime={message.created_at} className={side === "house" ? "text-[10px] text-slate-300" : undefined}>{messageDate(message.created_at)}</time>
            {message.edited_at && <span title={messageDate(message.edited_at)}>Editado</span>}
          </p>
          {message.hasImage && <a href={portalPath(`/mensajes/imagen/${message.id}`, supportBase)} target="_blank" rel="noreferrer" aria-label="Abrir imagen adjunta" className={`mt-1.5 block w-fit max-w-full ${side === "house" ? "rounded-[5px] border border-white/20 bg-[#0e1625] p-0.5" : "rounded-lg"}`}>
            <img src={portalPath(`/mensajes/imagen/${message.id}`, supportBase)} alt="Imagen adjunta" loading="lazy" className={`block max-h-56 w-auto max-w-full object-contain ${side === "house" ? "rounded-[5px]" : "rounded-md"}`} />
          </a>}
          {message.canEdit && side === "house" ? <HouseMessageEdit message={message} />
            : message.body && <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{message.body}</p>}
        </li>;
      })}
    </ol> : <p className="text-sm text-slate-300">{newerHref ? "No hay más mensajes en esta página." : docked ? "¿En qué te podemos ayudar? Escribinos acá." : "Todavía no hay mensajes."}</p>}
  </>;
  return <HouseMessageChat key={playerId ?? "player"} compact={compact} canWrite={canWrite && !newerHref} side={side} playerId={playerId}
    resolved={status === "resolved"} docked={docked} onSent={onSent} beforeComposer={beforeComposer} allowAttachment={allowAttachment}>
    {compact ? <MessageHistoryScroll historyKey={historyKey} latestId={messages.at(-1)?.id} newest={!newerHref}>{history}</MessageHistoryScroll> : history}
  </HouseMessageChat>;
}
