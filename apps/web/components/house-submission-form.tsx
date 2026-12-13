"use client";

import { useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";

export function HouseSubmissionForm({ action, label, children, rememberRequest = false, formClassName, fieldsetClassName, buttonClassName, buttonStyle, onSuccess, buttonContent }: {
  action: (data: FormData) => Promise<{ ok: boolean; message: string }>; label: string; children: ReactNode; rememberRequest?: boolean;
  formClassName?: string; fieldsetClassName?: string; buttonClassName?: string; buttonStyle?: CSSProperties; onSuccess?: () => void; buttonContent?: ReactNode;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lastRequest = useRef<{ key: string; id: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    try {
      const data = new FormData(form);
      if (rememberRequest) {
        const receipt = data.get("receipt");
        const attachment = data.get("attachment");
        const key = JSON.stringify([data.get("amount"), data.get("bonus"), data.get("destination"), data.get("method"),
          data.get("body"), data.get("playerId"), data.get("alias"), data.get("holder"), data.get("bank"), data.get("account"), data.get("identity"),
          attachment instanceof File ? [attachment.name, attachment.size, attachment.lastModified] : null,
          receipt instanceof File ? [receipt.name, receipt.size, receipt.lastModified] : null]);
        if (lastRequest.current?.key !== key) lastRequest.current = { key, id: crypto.randomUUID() };
        data.set("requestId", lastRequest.current.id);
      }
      const response = await action(data);
      setMessage(response.message);
      if (response.ok) {
        lastRequest.current = null;
        form.reset();
        if (onSuccess) onSuccess();
        else router.refresh();
      }
    } catch {
      setMessage("No se pudo enviar el formulario.");
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit} className={formClassName ?? "space-y-4 rounded-xl border border-white/10 bg-black/30 p-4"}>
    <fieldset disabled={busy} className={fieldsetClassName ?? "space-y-3"}>{children}</fieldset>
    <button disabled={busy} aria-label={buttonContent ? (busy ? "Enviando…" : label) : undefined} className={buttonClassName ?? "rounded-lg bg-sky-400 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50"} style={buttonStyle}>{busy ? "Enviando…" : buttonContent ?? label}</button>
    {message && <p role="status" className="text-sm">{message}</p>}
  </form>;
}
