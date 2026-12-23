"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { useRouter } from "next/navigation";
import { chatImageAccept } from "@/lib/chat-attachment";
import { sendHouseMessage } from "@/lib/house-message-actions";
import { compressIdentityImage } from "@/lib/identity-image";
import { HouseSubmissionForm } from "./house-submission-form";

function Paperclip() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m8 13 6-6a2.2 2.2 0 1 1 3.1 3.1l-8 8a3.8 3.8 0 0 1-5.4-5.4l8-8m-3 9.6 6-6" /></svg>;
}

export function HouseMessageComposer({ side, playerId, docked, onSent, attachRef, allowAttachment = true }: {
  side: "house" | "player";
  playerId?: string;
  docked: boolean;
  onSent?: () => void;
  attachRef: MutableRefObject<(file: File) => void>;
  allowAttachment?: boolean;
}) {
  const router = useRouter();
  const compact = side === "house" || docked;
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [pickerKey, setPickerKey] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  attachRef.current = (file: File) => {
    const input = fileRef.current;
    if (!input) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    setPhoto(file);
  };
  useEffect(() => {
    if (!photo) { setPreview(""); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  async function send(form: FormData) {
    const attachment = form.get("attachment");
    if (attachment instanceof File && attachment.size) {
      try {
        form.set("attachment", await compressIdentityImage(attachment));
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : "No se pudo preparar la foto." };
      }
    }
    return sendHouseMessage(form);
  }

  return <HouseSubmissionForm action={send} label={docked ? "Enviar" : side === "house" ? "Enviar respuesta" : "Enviar mensaje"} rememberRequest
    onSuccess={() => { setPhoto(null); if (onSent) onSent(); else router.refresh(); }}
    formClassName={compact ? `grid shrink-0 grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-white/10 p-3 [&>p]:col-span-2 ${docked ? "player-chat-form items-end [&>fieldset]:min-w-0" : "items-center bg-[#171125] [&>fieldset]:contents [&>fieldset]:space-y-0"}` : undefined}
    buttonClassName={docked ? "player-chat-send" : compact ? "min-h-10 rounded-[5px] bg-emerald-400 px-4 text-sm font-semibold text-slate-950 hover:bg-emerald-300 disabled:opacity-50" : undefined}
    buttonContent={docked ? <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m21 3-7 18-4-7-7-4 18-7ZM21 3 10 14" /></svg> : undefined}>
    {playerId && <input type="hidden" name="playerId" value={playerId} />}
    {photo && <div className="col-span-2 flex min-w-0 items-center gap-2 rounded-lg bg-white/10 p-2 text-xs">
      {preview && <img src={preview} alt="" className="size-10 shrink-0 rounded object-cover" />}
      <span className="flex-1 truncate">{photo.name}</span>
      <button type="button" aria-label="Quitar imagen" className="shrink-0 rounded px-2 py-1 hover:bg-white/15"
        onClick={() => { setPhoto(null); setPickerKey(key => key + 1); }}>×</button>
    </div>}
    <div className={side === "player" ? "flex min-w-0 items-center gap-1 rounded-2xl border border-white/20 bg-black/20 px-1 focus-within:border-white/50" : "flex min-w-0 items-center gap-2"}>
      {allowAttachment && <label className={side === "player" ? "relative grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-slate-200 hover:bg-white/10 focus-within:outline-2" : "relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-[5px] border border-[#4a3d5c] bg-[#211930] text-slate-200 hover:bg-[#302440] focus-within:outline-2"} title="Adjuntar imagen">
        <input ref={fileRef} key={pickerKey} className="sr-only" aria-label="Adjuntar imagen" type="file" name="attachment"
          accept={chatImageAccept} onChange={event => setPhoto(event.currentTarget.files?.[0] ?? null)} />
        <Paperclip />
      </label>}
      <label className="grid min-w-0 flex-1 gap-2 text-sm">
        <span className="sr-only">{side === "house" ? "Tu respuesta" : "Tu mensaje"}</span>
        <textarea name="body" rows={docked ? 1 : compact ? 2 : 3} placeholder={side === "house" ? "Escribí una respuesta…" : "Escribí tu mensaje…"} maxLength={2000} required={!photo}
          className={side === "house" ? "w-full resize-y rounded-[5px] border border-white/20 bg-slate-950/60 px-3 py-2 text-sm text-white" : "min-h-10 w-full resize-none bg-transparent py-2 pr-2 text-base text-white outline-none sm:text-sm"} />
      </label>
    </div>
  </HouseSubmissionForm>;
}
