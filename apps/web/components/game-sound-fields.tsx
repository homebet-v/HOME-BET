"use client";

import { useRef, useState } from "react";
import { clearGameSound, saveGameSound } from "@/lib/game-sound-actions";
import { emptyGameSounds, type GameSoundSet, type SoundKind } from "@/lib/game-sound-files";

const rows: { kind: SoundKind; label: string }[] = [
  { kind: "music", label: "Música de fondo" },
  { kind: "reels", label: "Rodillos" },
  { kind: "win", label: "Jugada ganada" },
];

export function GameSoundFields({ slug, sounds = emptyGameSounds }: { slug: string; sounds?: GameSoundSet }) {
  const [current, setCurrent] = useState(sounds);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<SoundKind | "">("");
  const preview = useRef<HTMLAudioElement | null>(null);
  const ready = rows.filter((row) => current[row.kind]).length;

  async function upload(kind: SoundKind, file: File | undefined, input: HTMLInputElement) {
    if (!file) return;
    setBusy(kind);
    setMessage("Guardando…");
    const form = new FormData();
    form.set("slug", slug);
    form.set("kind", kind);
    form.set("file", file);
    const result = await saveGameSound(form);
    setMessage(result.message);
    if (result.sounds) setCurrent(result.sounds);
    input.value = "";
    setBusy("");
  }

  async function clear(kind: SoundKind) {
    setBusy(kind);
    setMessage("Quitando…");
    preview.current?.pause();
    const result = await clearGameSound(slug, kind);
    setMessage(result.message);
    if (result.sounds) setCurrent(result.sounds);
    setBusy("");
  }

  function listen(url: string) {
    preview.current?.pause();
    const audio = new Audio(url);
    preview.current = audio;
    void audio.play().catch(() => setMessage("No se pudo reproducir ese audio."));
  }

  return <details className="mt-3 rounded-lg border border-white/10 bg-black/30 px-3 py-2">
    <summary className="cursor-pointer text-xs font-semibold text-slate-200">Sonidos{ready ? ` · ${ready}` : ""}</summary>
    <div className="mt-2 grid gap-2">
      {rows.map((row) => {
        const url = current[row.kind];
        return <div key={row.kind} className="grid gap-1">
          <span className="text-[11px] text-slate-300">{row.label}</span>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              accept="audio/mpeg,audio/ogg,audio/wav,audio/webm,audio/mp4,.mp3,.ogg,.wav,.webm,.m4a"
              aria-label={row.label}
              disabled={busy !== ""}
              onChange={(event) => void upload(row.kind, event.target.files?.[0], event.currentTarget)}
              className="max-w-full text-[11px] text-slate-300 file:mr-2 file:rounded-md file:border-0 file:bg-white/10 file:px-2 file:py-1 file:text-[11px] file:font-semibold file:text-white"
            />
            {url && <button type="button" onClick={() => listen(url)} className="rounded-md border border-white/15 px-2 py-1 text-[11px] text-white">Escuchar</button>}
            {url && <button type="button" onClick={() => void clear(row.kind)} disabled={busy !== ""} className="rounded-md border border-white/15 px-2 py-1 text-[11px] text-slate-300">Quitar</button>}
          </div>
        </div>;
      })}
      <p className="text-[10px] leading-4 text-slate-500">MP3, OGG, WAV, WEBM o M4A · hasta 4 MB. Si no cargás uno, el juego sigue con su tono.</p>
      {message && <p role="status" className="text-[11px] text-amber-100">{message}</p>}
    </div>
  </details>;
}
