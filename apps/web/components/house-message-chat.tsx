"use client";

import { useRef, useState, type ClipboardEvent, type DragEvent, type ReactNode } from "react";
import { chatDropDecision, chatImageType } from "@/lib/chat-attachment";
import { HouseMessageComposer } from "./house-message-composer";

function transferredFiles(data: DataTransfer) {
  const files = [...data.files];
  for (let index = 0; index < data.items.length; index += 1) {
    const item = data.items[index];
    if (!item || item.kind !== "file") continue;
    const file = item.getAsFile();
    if (!file) continue;
    const seen = files.some(existing => existing === file || (existing.name === file.name && existing.size === file.size && existing.type === file.type && existing.lastModified === file.lastModified));
    if (!seen) files.push(file);
  }
  return files;
}

function asChatImage(file: File) {
  const type = chatImageType(file);
  if (!type || file.size <= 0) return null;
  if (file.type === type) return file;
  const fallback = type === "image/png" ? "captura.png" : type === "image/webp" ? "captura.webp" : "captura.jpg";
  return new File([file], file.name || fallback, { type, lastModified: file.lastModified });
}

export function HouseMessageChat({ children, beforeComposer, compact, canWrite, side, playerId, resolved, docked, onSent, allowAttachment = true }: {
  children: ReactNode;
  beforeComposer?: ReactNode;
  compact: boolean;
  canWrite: boolean;
  side: "house" | "player";
  playerId?: string;
  resolved: boolean;
  docked: boolean;
  onSent?: () => void;
  allowAttachment?: boolean;
}) {
  const attachRef = useRef<(file: File) => void>(() => {});
  const [over, setOver] = useState(false);
  const [notice, setNotice] = useState("");

  function draggingFiles(event: DragEvent<HTMLDivElement>) {
    return [...(event.dataTransfer?.types ?? [])].includes("Files");
  }

  function attachFrom(data: DataTransfer) {
    const files = transferredFiles(data);
    const decision = chatDropDecision(files);
    if (decision === "ignore") return false;
    if (!canWrite || !allowAttachment) {
      setNotice("No podés adjuntar una imagen en esta vista.");
      return true;
    }
    if (decision === "reject") {
      setNotice("Solo podés adjuntar una imagen JPG, PNG o WebP.");
      return true;
    }
    const file = files.map(asChatImage).find(item => item !== null);
    if (!file) return false;
    setNotice("");
    attachRef.current(file);
    return true;
  }

  function onDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!draggingFiles(event)) return;
    event.preventDefault();
    if (canWrite && allowAttachment) setOver(true);
  }

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    if (!draggingFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = canWrite && allowAttachment ? "copy" : "none";
  }

  function onDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!draggingFiles(event)) return;
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    setOver(false);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    if (!draggingFiles(event)) return;
    event.preventDefault();
    setOver(false);
    attachFrom(event.dataTransfer);
  }

  function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    if (!attachFrom(event.clipboardData)) return;
    event.preventDefault();
  }

  return <div tabIndex={-1} className={`${compact ? "relative flex min-h-0 flex-1 flex-col" : "relative space-y-4"} outline-none`}
    onMouseDown={event => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest("a, button, input, textarea, label, select")) return;
      event.currentTarget.focus({ preventScroll: true });
    }}
    onDragEnter={onDragEnter} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop} onPaste={onPaste}>
    {resolved && canWrite && <p role="status" className="mx-3 mt-3 flex shrink-0 items-start gap-2 rounded-lg border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-xs leading-5 text-amber-100">
      <span aria-hidden="true">ⓘ</span>
      Enviar un mensaje vuelve a abrir esta conversación.
    </p>}
    {children}
    {notice && <p role="status" className="shrink-0 px-3 pb-1 text-xs text-amber-200">{notice}</p>}
    {beforeComposer && <div className="shrink-0">{beforeComposer}</div>}
    {canWrite && <HouseMessageComposer side={side} playerId={playerId} docked={docked} onSent={onSent} attachRef={attachRef} allowAttachment={allowAttachment} />}
    {over && <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-slate-950/70 p-6 text-center">
      <p className="rounded-xl border border-dashed border-sky-300/80 bg-sky-400/15 px-4 py-3 text-sm font-medium text-sky-100">Soltá la imagen para adjuntarla</p>
    </div>}
  </div>;
}
