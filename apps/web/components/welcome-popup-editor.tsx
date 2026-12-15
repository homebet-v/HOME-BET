"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { HouseSubmissionForm } from "@/components/house-submission-form";
import { WelcomePopupDialog } from "@/components/welcome-popup";
import { saveWelcomePopup } from "@/lib/house-welcome-popup-actions";
import type { WelcomePopup } from "@/lib/house-welcome-popups";

type EditablePopup = Omit<WelcomePopup, "image_path"> & { imageUrl: string | null };
const input = "w-full rounded-md border border-white/15 bg-[#101a2d] px-3 py-2 text-sm";
const field = "grid gap-1 text-sm text-slate-200";

export function WelcomePopupEditor({ popup }: { popup?: EditablePopup }) {
  const router = useRouter();
  const initialSchedule = popup?.starts_at || popup?.ends_at ? "scheduled" : "manual";
  const [schedule, setSchedule] = useState(initialSchedule);
  const [preview, setPreview] = useState<string | null>(null);
  const [alt, setAlt] = useState(popup?.image_alt ?? "");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const imageUrl = preview ?? popup?.imageUrl;
  return <HouseSubmissionForm action={saveWelcomePopup} label={popup ? "Guardar cambios" : "Crear anuncio"}
    formClassName="space-y-4 p-4" fieldsetClassName="grid gap-4 sm:grid-cols-2"
    buttonClassName="rounded-md bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-600 disabled:opacity-60"
    onSuccess={() => {
      setPreview(null);
      setAlt(popup?.image_alt ?? "");
      setSchedule(initialSchedule);
      router.refresh();
    }}>
    {popup && <><input type="hidden" name="id" value={popup.id} /><input type="hidden" name="version" value={popup.version} /></>}
    <label className={field}>Nombre interno
      <input name="name" className={input} required maxLength={80} defaultValue={popup?.name} />
    </label>
    <label className={field}>Imagen del anuncio
      <input type="file" name="image" accept="image/jpeg,image/png,image/webp" required={!popup}
        className={input} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          setPreview(file ? URL.createObjectURL(file) : null);
        }} />
      <span className="text-xs text-slate-400">JPG, PNG o WebP · hasta 3 MB</span>
    </label>
    <label className={`${field} sm:col-span-2`}>Texto alternativo (opcional)
      <input name="alt" className={input} maxLength={500} value={alt} onChange={(event) => setAlt(event.target.value)}
        placeholder="Resumí el mensaje para lectores de pantalla" />
    </label>
    <label className={field}>Mostrar
      <select name="frequency" className={input} defaultValue={popup?.frequency ?? "once"}>
        <option value="once">Una vez por jugador</option>
        <option value="login">En cada inicio de sesión</option>
      </select>
    </label>
    <label className={field}>Prioridad
      <input type="number" name="priority" className={input} min={0} max={100} step={1} required defaultValue={popup?.priority ?? 0} />
      <span className="text-xs text-slate-400">El número más alto se muestra primero.</span>
    </label>
    <label className={`${field} sm:col-span-2`}>Vigencia
      <select name="schedule" className={input} value={schedule}
        onChange={(event) => setSchedule(event.target.value === "scheduled" ? "scheduled" : "manual")}>
        <option value="manual">Hasta que lo desactive</option>
        <option value="scheduled">Programar fechas</option>
      </select>
    </label>
    <fieldset hidden={schedule !== "scheduled"} disabled={schedule !== "scheduled"} className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
      <label className={field}>Inicio (hora de Paraguay)
        <input type="datetime-local" name="starts" className={input} defaultValue={popup?.starts_at?.slice(0, 16)} />
      </label>
      <label className={field}>Cierre (hora de Paraguay)
        <input type="datetime-local" name="ends" className={input} defaultValue={popup?.ends_at?.slice(0, 16)} />
      </label>
    </fieldset>
    <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="enabled" defaultChecked={popup?.enabled} className="size-4 accent-indigo-500" />
        Habilitar anuncio
      </label>
      {imageUrl && <WelcomePopupDialog imageUrl={imageUrl} alt={alt.trim()} trigger="Vista previa" />}
    </div>
  </HouseSubmissionForm>;
}
