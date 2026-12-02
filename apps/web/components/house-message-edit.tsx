"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { editHouseMessage } from "@/lib/house-message-actions";
import type { HouseMessage } from "@/lib/house-messages";
import { HouseSubmissionForm } from "./house-submission-form";

export function HouseMessageEdit({ message }: { message: HouseMessage }) {
  const [draft, setDraft] = useState<{ body: string; editedAt: string | null } | null>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const router = useRouter();

  function closeEditor() {
    setDraft(null);
    requestAnimationFrame(() => editButton.current?.focus({ preventScroll: true }));
  }

  if (!draft) return <>
    {message.body && <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{message.body}</p>}
    <button ref={editButton} type="button" onClick={() => setDraft({ body: message.body, editedAt: message.edited_at })}
      className="mt-1 rounded px-1 py-0.5 text-xs text-sky-200 hover:bg-white/10">
      Editar
    </button>
  </>;

  return <HouseSubmissionForm action={editHouseMessage} label="Guardar"
    onSuccess={() => { closeEditor(); router.refresh(); }}
    formClassName="mt-2 w-[min(19rem,55vw)] max-w-full space-y-2"
    buttonClassName="rounded-[5px] bg-sky-400 px-3 py-1.5 text-xs font-semibold text-slate-950 disabled:opacity-50">
    <input type="hidden" name="messageId" value={message.id} />
    <input type="hidden" name="editedAt" value={draft.editedAt ?? ""} />
    <label className="grid gap-1 text-xs text-slate-200">
      Editar mensaje
      <textarea autoFocus name="body" rows={3} maxLength={2000} defaultValue={draft.body} required={!message.hasImage}
        onPaste={event => event.stopPropagation()}
        className="w-full resize-y rounded-md border border-white/20 bg-slate-950/60 px-2 py-1.5 text-sm text-white" />
    </label>
    <button type="button" onClick={closeEditor} className="rounded-[5px] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10">Cancelar</button>
  </HouseSubmissionForm>;
}
