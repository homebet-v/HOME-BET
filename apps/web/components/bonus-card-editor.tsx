"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { BonusCardArtwork } from "@/components/bonus-card-artwork";
import { BonusCardInfo } from "@/components/bonus-card-info";
import {
  bonusAnimations, bonusButtonFontSize, bonusCardRanges, bonusImageTypes, bonusInfoInset,
  maxBonusImageSize, maxBonusTermsLength, type BonusCardDesign, type BonusCardDetails,
} from "@/lib/bonus-card";
import { saveDepositBonusCard } from "@/lib/bonus-card-actions";

const control = "min-h-10 rounded-md border border-white/15 bg-slate-950 px-3 py-2 text-sm text-white";
const button = "inline-flex min-h-10 items-center justify-center rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold hover:bg-white/10 disabled:opacity-55";
const sliderGroups = [
  { label: "Posición y tamaño del botón", fields: [
    ["x", "Posición horizontal", "%"], ["y", "Posición vertical", "%"], ["width", "Ancho del botón", "%"],
    ["height", "Alto del botón", " px"], ["fontSize", "Tamaño del texto", " px"],
  ] },
  { label: "Ícono de información", fields: [
    ["infoX", "Posición horizontal de la i", "%"], ["infoY", "Posición vertical de la i", "%"],
    ["infoSize", "Tamaño de la i", " px"],
  ] },
] as const;

type DragTarget = "acquire" | "info";

function position(value: number, space: number, current: number) {
  return space > 0 ? Math.round(Math.max(0, Math.min(100, value / space * 100))) : current;
}

export function BonusCardEditor({ bonus }: {
  bonus: BonusCardDetails & { id: string; card: BonusCardDesign; cardVersion: string | null; imageUrl: string | null };
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const drag = useRef<{ pointer: number; target: DragTarget; x: number; y: number; startX: number; startY: number } | null>(null);
  const suppressInfoClick = useRef(false);
  const preview = useRef<string | null>(null);
  const [design, setDesign] = useState(bonus.card);
  const [version, setVersion] = useState(bonus.cardVersion);
  const [savedImage, setSavedImage] = useState(bonus.imageUrl);
  const [terms, setTerms] = useState(bonus.terms);
  const [savedTerms, setSavedTerms] = useState(bonus.terms);
  const [imageUrl, setImageUrl] = useState(bonus.imageUrl);
  const [image, setImage] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => () => { if (preview.current) URL.revokeObjectURL(preview.current); }, []);

  function update<K extends keyof BonusCardDesign>(key: K, value: BonusCardDesign[K]) {
    setDesign((current) => ({ ...current, [key]: value }));
    setResult(null);
  }

  function replaceImage(file: File | null, url: string | null, remove: boolean) {
    if (preview.current) URL.revokeObjectURL(preview.current);
    preview.current = file ? URL.createObjectURL(file) : null;
    setImage(file);
    setImageUrl(preview.current ?? url);
    setRemoveImage(remove);
    if (!file && imageInput.current) imageInput.current.value = "";
  }

  function beginDrag(event: PointerEvent<HTMLButtonElement>, target: DragTarget) {
    const bounds = canvas.current?.getBoundingClientRect();
    if (!bounds || pending || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const controlBounds = event.currentTarget.getBoundingClientRect();
    drag.current = {
      pointer: event.pointerId, target,
      x: event.clientX - controlBounds.left, y: event.clientY - controlBounds.top,
      startX: event.clientX, startY: event.clientY,
    };
    if (target === "info") suppressInfoClick.current = false;
    else setDragging(true);
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const anchor = drag.current;
    const bounds = canvas.current?.getBoundingClientRect();
    if (!anchor || anchor.pointer !== event.pointerId || !bounds) return;
    const x = event.clientX - bounds.left - anchor.x;
    const y = event.clientY - bounds.top - anchor.y;
    if (anchor.target === "info") {
      if (!suppressInfoClick.current && Math.hypot(event.clientX - anchor.startX, event.clientY - anchor.startY) < 4) return;
      suppressInfoClick.current = true;
      setResult(null);
      setDesign((current) => ({
        ...current,
        infoX: position(x - bonusInfoInset, bounds.width - current.infoSize - 2 * bonusInfoInset, current.infoX),
        infoY: position(y - bonusInfoInset, bounds.height - current.infoSize - 2 * bonusInfoInset, current.infoY),
      }));
      return;
    }
    setResult(null);
    setDesign((current) => ({
      ...current,
      x: position(x, bounds.width * (1 - current.width / 100), current.x),
      y: position(y, bounds.height - current.height, current.y),
    }));
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.pointer !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
  }

  const dragHandlers = { onPointerMove: moveDrag, onPointerUp: endDrag, onPointerCancel: endDrag, onLostPointerCapture: endDrag };
  const colors = design.goldButton
    ? [["cardColor", "Fondo de la tarjeta"], ["goldInk", "Letras sobre el oro"]] as const
    : [["cardColor", "Fondo de la tarjeta"], ["buttonColor", "Fondo del botón"], ["textColor", "Texto del botón"]] as const;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData();
    data.set("bonusId", bonus.id);
    data.set("version", version ?? "");
    data.set("design", JSON.stringify(design));
    if (terms !== savedTerms) data.set("terms", terms);
    if (image) data.set("image", image);
    if (removeImage) data.set("removeImage", "true");
    setPending(true);
    setResult(null);
    try {
      const response = await saveDepositBonusCard(data);
      setResult(response);
      if (response.ok) {
        setDesign(response.design);
        setVersion(response.version);
        setSavedImage(response.imageUrl);
        if (response.terms !== null) {
          setSavedTerms(response.terms);
          setTerms(response.terms);
        }
        replaceImage(null, response.imageUrl, false);
      }
    } catch {
      setResult({ ok: false, message: "No se pudo confirmar el guardado. Volvé a intentar." });
    } finally {
      setPending(false);
    }
  }

  return <>
    <button type="button" aria-haspopup="dialog" className={button} onClick={() => dialog.current?.showModal()}>Editar tarjeta</button>
    <dialog ref={dialog} aria-labelledby={title}
      onCancel={(event) => { if (pending) event.preventDefault(); }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh_-_1.5rem)] w-[calc(100%_-_1.5rem)] max-w-5xl overflow-y-auto rounded-xl border border-white/15 bg-[#101c35] p-0 text-white shadow-2xl backdrop:bg-black/75">
      <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-white/10 bg-[#101c35] p-4">
        <div className="min-w-0">
          <h2 id={title} className="font-semibold">Editar tarjeta de bono</h2>
          <p className="text-sm wrap-anywhere text-slate-300">{bonus.name}</p>
        </div>
        <button type="button" className={button} disabled={pending} onClick={() => dialog.current?.close()}>Cerrar</button>
      </header>
      <div className="grid items-start gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section className="min-w-0 space-y-2 lg:sticky lg:top-[5.25rem] lg:order-2">
          <h3 className="text-sm font-semibold">Vista previa</h3>
          <div className="overflow-hidden rounded-xl border border-white/15">
            <BonusCardArtwork design={design} imageUrl={imageUrl} bonusName={bonus.name} canvasRef={canvas} dragging={dragging}
              info={<BonusCardInfo bonus={{ ...bonus, terms }} dragProps={{
                ...dragHandlers,
                onPointerDown: (event) => beginDrag(event, "info"),
                onClickCapture: (event) => {
                  if (!suppressInfoClick.current || event.detail === 0) return;
                  event.preventDefault();
                  event.stopPropagation();
                  suppressInfoClick.current = false;
                },
              }} />}
              dragProps={{ ...dragHandlers, onPointerDown: (event) => beginDrag(event, "acquire") }} />
          </div>
          <p className="text-xs text-slate-300">Arrastrá el botón o la «i» en la tarjeta, o ajustá su posición con los controles.</p>
        </section>
        <form className="min-w-0 space-y-4 lg:order-1" onSubmit={save}>
          <fieldset disabled={pending} className="space-y-4">
            <div className="space-y-1.5">
              <label className="grid gap-1 text-sm font-semibold">Reglas visibles para el jugador
                <textarea value={terms} maxLength={maxBonusTermsLength} rows={5}
                  onChange={(event) => { setTerms(event.currentTarget.value); setResult(null); }}
                  aria-describedby={`${title}-terms-help`} className={`${control} min-h-28 w-full`} />
              </label>
              <div className="flex flex-wrap justify-between gap-1 text-xs text-slate-300">
                <p id={`${title}-terms-help`}>Este texto aparece al tocar la «i» del bono.</p>
                <span className="tabular-nums">{terms.length} / {maxBonusTermsLength}</span>
              </div>
            </div>
            <div className="space-y-2">
              <label className="grid gap-1 text-sm font-semibold">Imagen de la tarjeta
                <input ref={imageInput} type="file" accept={bonusImageTypes}
                  className="w-full min-w-0 text-xs text-slate-300 file:mr-2 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-2 file:font-semibold file:text-white"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    if (!file) return;
                    if (!bonusImageTypes.split(",").includes(file.type) || file.size < 1 || file.size > maxBonusImageSize) {
                      setResult({ ok: false, message: "Elegí una imagen JPG, PNG o WebP de hasta 3 MB." });
                      event.currentTarget.value = "";
                      return;
                    }
                    replaceImage(file, null, false);
                    setResult(null);
                  }} />
              </label>
              <p className="text-xs text-slate-400">JPG, PNG o WebP de hasta 3 MB. Tamaño recomendado 1600 × 828 px.</p>
              <div className="flex flex-wrap gap-2">
                {imageUrl && <button type="button" className={button} onClick={() => { replaceImage(null, null, true); setResult(null); }}>Quitar imagen</button>}
                {savedImage && (image || removeImage) && <button type="button" className={button}
                  onClick={() => { replaceImage(null, savedImage, false); setResult(null); }}>Restaurar imagen guardada</button>}
              </div>
            </div>
            {sliderGroups.map((group) => <fieldset key={group.label} className="grid gap-2 border-t border-white/10 pt-3">
              <legend className="text-sm font-semibold">{group.label}</legend>
              {group.fields.map(([key, label, unit]) => <label key={key} className="grid gap-1 text-xs text-slate-200">
                <span className="flex justify-between gap-2">{label}<span className="tabular-nums">
                  {key === "fontSize" ? bonusButtonFontSize(design.fontSize).toLocaleString("es-PY") : design[key]}{unit}
                </span></span>
                <input type="range" min={bonusCardRanges[key][0]} max={bonusCardRanges[key][1]} value={design[key]}
                  onChange={(event) => update(key, Number(event.currentTarget.value))} className="w-full accent-indigo-400" />
              </label>)}
            </fieldset>)}
            <fieldset className="grid grid-cols-1 gap-2 border-t border-white/10 pt-3 sm:grid-cols-3">
              <legend className="text-sm font-semibold">Colores</legend>
              {colors.map(([key, label]) => <label key={key} className="grid min-w-0 gap-1 text-xs text-slate-200">
                {label}<input type="color" value={design[key]}
                  onChange={(event) => update(key, event.currentTarget.value)}
                  className="h-9 w-full rounded-md border border-white/15 bg-slate-950 p-1 disabled:opacity-50" />
              </label>)}
              <label className="flex items-center gap-2 text-xs text-slate-200 sm:col-span-3">
                <input type="checkbox" checked={design.goldButton} onChange={(event) => update("goldButton", event.currentTarget.checked)}
                  className="size-4 accent-amber-400" />
                Fondo dorado animado
              </label>
            </fieldset>
            <label className="grid gap-1 text-sm font-semibold">Animación del botón
              <select className={control} value={design.animation}
                onChange={(event) => update("animation", event.currentTarget.value as BonusCardDesign["animation"])}>
                {Object.entries(bonusAnimations).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </fieldset>
          <div className="flex flex-wrap items-center gap-3">
            <button disabled={pending} className={`${button} border-indigo-500 bg-indigo-700 text-white enabled:hover:bg-indigo-800`}>
              {pending ? "Guardando…" : "Guardar tarjeta"}
            </button>
            {result && <p role="status" className={`text-xs ${result.ok ? "text-emerald-200" : "text-rose-200"}`}>{result.message}</p>}
          </div>
        </form>
      </div>
    </dialog>
  </>;
}
