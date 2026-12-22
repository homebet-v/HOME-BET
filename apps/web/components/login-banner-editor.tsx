"use client";

import { useEffect, useState } from "react";
import type { LoginBanner } from "@/lib/appearance";
import { LoginBannerCard } from "./login-banner-card";
import { saveLoginBanner } from "@/lib/house-lobby-banner-actions";

export function LoginBannerEditor({ initialBanner, fallback, canPublish }: {
  initialBanner: LoginBanner | null;
  fallback?: string;
  canPublish: boolean;
}) {
  const [saved, setSaved] = useState(initialBanner);
  const [info, setInfo] = useState(initialBanner?.info ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!file) { setDraft(null); return; }
    const url = URL.createObjectURL(file);
    setDraft(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function publish(remove = false) {
    if (!canPublish || pending || (!remove && !file && (!saved || saved.info === info))) return;
    const form = new FormData();
    form.set("info", info);
    if (remove) form.set("remove", "true");
    else if (file) form.set("image", file);
    setPending(true);
    setMessage("");
    try {
      const result = await saveLoginBanner(form);
      setMessage(result.message);
      if (result.ok) {
        setSaved(result.banner);
        setInfo(result.banner?.info ?? "");
        setFile(null);
      }
    } catch {
      setMessage("No se pudo publicar el banner. Volvé a intentar.");
    } finally {
      setPending(false);
    }
  }

  const image = draft ?? saved?.image;
  return <section className="house-admin-card space-y-3 rounded-xl border border-white/10 p-4">
    <h2 className="text-sm font-semibold">Banner de ingreso y registro</h2>
    <p className="text-xs text-slate-400">Imagen de la pantalla de acceso. PNG, JPG o WebP de hasta 3 MB. Recomendado 1600 × 828 px.</p>
    {image ? <LoginBannerCard banner={{ image, info }} /> : <div className="aspect-[400/207] overflow-hidden rounded-lg border border-violet-400/40 bg-[#25113c]">
      {fallback && <img src={fallback} alt="Vista previa del banner predeterminado" className="h-full w-full object-cover" />}
    </div>}
    <label className="grid gap-2 text-xs text-slate-300">Información del reverso
      <textarea value={info} maxLength={3000} rows={4} disabled={!canPublish || pending}
        onChange={event => { setInfo(event.target.value); setMessage(""); }}
        className="w-full rounded-lg border border-white/15 bg-black/25 p-2 text-sm"
        placeholder="Escribí la información que se mostrará al tocar la i." />
    </label>
    <label className="grid gap-2 text-xs text-slate-300">
      {saved ? "Reemplazar imagen" : "Subir imagen"}
      <input type="file" accept="image/png,image/jpeg,image/webp" disabled={!canPublish || pending}
        className="w-full text-xs file:mr-2 file:rounded file:border-0 file:bg-white/10 file:px-2 file:py-2"
        onChange={event => {
          const selected = event.target.files?.[0];
          event.target.value = "";
          if (!selected) return;
          if (!["image/png", "image/jpeg", "image/webp"].includes(selected.type) || selected.size > 3 * 1024 * 1024 || !selected.size) {
            setMessage("Elegí una imagen PNG, JPG o WebP de hasta 3 MB.");
            return;
          }
          setMessage("");
          setFile(selected);
        }} />
    </label>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={!canPublish || pending || (!file && (!saved || saved.info === info))} onClick={() => void publish()}
        className="rounded-md bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-600 disabled:opacity-50">
        {pending ? "Publicando…" : "Publicar banner de ingreso"}
      </button>
      {file && <button type="button" disabled={pending} className="text-xs text-slate-300 underline" onClick={() => setFile(null)}>Cancelar cambio</button>}
      {saved && <button type="button" disabled={!canPublish || pending} className="text-xs text-rose-300 underline" onClick={() => void publish(true)}>Restaurar predeterminado</button>}
    </div>
    <p role="status" className="text-xs text-slate-300">{canPublish ? message : "La publicación no está disponible en esta casa."}</p>
  </section>;
}
