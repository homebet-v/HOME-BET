"use client";

import { useState, type CSSProperties } from "react";
import type { SlotGame } from "@homebet/proveedores/catalog";
import { SlotDemoLauncher } from "@/components/slot-demo-launcher";
import { JokersReelFrame } from "@/components/jokers-reel-frame";
import { frameImageUrl, updateJokersFrame, useJokersFrame } from "@/lib/jokers-frame-settings";
import "./slot-lumen-skin.css";
import "./slot-edition-ii.css";

const maxUploadBytes = 8 * 1024 * 1024;

function Slider({ label, min, max, value, onChange }: { label: string; min: number; max: number; value: number; onChange: (value: number) => void }) {
  return <label className="grid gap-1 text-xs text-slate-300">
    <span className="flex items-center justify-between gap-3"><span>{label}</span><span className="tabular-nums text-amber-100">{value}%</span></span>
    <input
      type="range"
      min={min}
      max={max}
      step={1}
      value={value}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${value}%`}
      onChange={(event) => onChange(Number(event.target.value))}
      className="w-full accent-amber-300"
    />
  </label>;
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.readAsDataURL(blob);
  });
}

function paintFrame(bitmap: ImageBitmap, maxSide: number, type: string, quality?: number) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("No se pudo preparar la imagen."));
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise<string>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve("");
        return;
      }
      blobToDataUrl(blob).then(resolve, reject);
    }, type, quality);
  });
}

async function encodeFrame(file: File) {
  const typeOk = file.type === "image/png" || file.type === "image/jpeg" || file.type === "image/jpg" || file.type === "image/webp";
  const nameOk = /\.(png|jpe?g|webp)$/i.test(file.name);
  if (!typeOk && !nameOk) throw new Error("Usá una imagen PNG, JPEG o WEBP.");
  if (!file.size || file.size > maxUploadBytes) throw new Error("La imagen supera 8 MB.");
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("No se pudo abrir esa imagen.");
  try {
    const attempts = [
      [1400, "image/webp", 0.86],
      [1400, "image/webp", 0.72],
      [1100, "image/webp", 0.72],
      [1400, "image/png"],
      [900, "image/webp", 0.64],
      [900, "image/png"],
    ] as const;
    for (const [side, type, quality] of attempts) {
      const dataUrl = await paintFrame(bitmap, side, type, quality);
      if (frameImageUrl(dataUrl)) return dataUrl;
    }
    throw new Error("La imagen quedó demasiado pesada. Probá una más chica.");
  } finally {
    bitmap.close?.();
  }
}

export function JokersFrameFields({ game }: { game: SlotGame }) {
  const frame = useJokersFrame();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const previewStyle = {
    "--slot-accent": game.accent,
    "--slot-secondary": "#5de4a1",
    "--slot-surface": "#1c111b",
    "--slot-reel-step-height": 0.666,
  } as CSSProperties;

  function change(patch: { scale?: number; width?: number; height?: number }) {
    const error = updateJokersFrame(patch);
    if (error) setMessage(error);
  }

  async function onFile(file: File | undefined, input: HTMLInputElement) {
    if (!file) return;
    setBusy(true);
    setMessage("Preparando la imagen…");
    try {
      const image = await encodeFrame(file);
      const error = updateJokersFrame({ image });
      setMessage(error ?? "Marco listo. Si no asoma, agrandá el tamaño, el largo o el alto.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo cargar la imagen.");
    }
    input.value = "";
    setBusy(false);
  }

  return <section aria-labelledby="jokers-frame-title" className="rounded-2xl border border-amber-300/25 bg-[#111724] p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-xl">
        <p className="text-[10px] uppercase tracking-[0.2em] text-amber-200">Jokers</p>
        <h3 id="jokers-frame-title" className="mt-1 text-lg font-bold" style={{ color: game.accent }}>{game.name}</h3>
        <p className="mt-1 text-xs leading-5 text-slate-400">En la casa el marco queda detrás del rodillo, con tamaño 112, largo 93 y alto 102. El tamaño lo escala. El largo y el alto lo estiran. Otra imagen cargada acá solo cambia la prueba de este navegador.</p>
      </div>
      <SlotDemoLauncher game={game} label="Probar con el marco" className="shrink-0 rounded-lg border border-amber-300/25 bg-amber-300/10 px-3 py-2.5 text-xs font-bold text-amber-100 hover:bg-amber-300/20" />
    </div>
    <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)] lg:items-center">
      <div className="jokers-frame-stage">
        <div className="jokers-frame-preview slot-player slot-lumen-skin" data-game="bufon-de-onix" data-game-theme="bufon-de-onix" data-engine="5x3" style={previewStyle}>
          <div className="slot-play-area">
            <div className="slot-board slot-board-stage" style={{ position: "relative", isolation: "isolate" }}>
              <JokersReelFrame />
              <div className="slot-themed-frame">
                <div className="slot-reels" aria-hidden="true">
                  <div className="slot-reel-window grid" style={{ gridTemplateColumns: "repeat(5, minmax(0, 1fr))" }}>
                    {Array.from({ length: 5 }, (_, index) => <div key={index} className="slot-reel" />)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
            aria-label="Imagen del marco"
            disabled={busy}
            onChange={(event) => void onFile(event.target.files?.[0], event.currentTarget)}
            className="max-w-full text-[11px] text-slate-300 file:mr-2 file:rounded-md file:border-0 file:bg-white/10 file:px-2 file:py-1 file:text-[11px] file:font-semibold file:text-white"
          />
          {frame.image ? <button type="button" onClick={() => { const error = updateJokersFrame({ image: "" }); setMessage(error ?? "La prueba vuelve al marco de la casa."); }} className="rounded-md border border-white/15 px-2 py-1 text-[11px] text-slate-300">Quitar imagen</button> : null}
        </div>
        <Slider label="Tamaño" min={40} max={200} value={frame.scale} onChange={(scale) => change({ scale })} />
        <Slider label="Largo" min={40} max={240} value={frame.width} onChange={(width) => change({ width })} />
        <Slider label="Alto" min={40} max={240} value={frame.height} onChange={(height) => change({ height })} />
        <p className="text-[10px] leading-4 text-slate-500">PNG, JPEG o WEBP · hasta 8 MB. Con 100% el marco mide lo mismo que el rodillo y queda tapado.</p>
        {message ? <p role="status" className="text-[11px] text-amber-100">{message}</p> : null}
      </div>
    </div>
  </section>;
}
