"use client";

import { useRef, useState } from "react";
import { LoginBannerEditor } from "@/components/login-banner-editor";
import { CasinoLobby } from "@/components/casino-lobby";
import { defaultAppearance, maxBannerLift, palettes, type Appearance, type Banner, type LoginBanner } from "@/lib/appearance";
import type { CatalogGame } from "@/lib/game-library";
import { publishLobbyBanners, uploadLobbyBanner, uploadLobbyBannerVideo } from "@/lib/house-lobby-banner-actions";
import type { LobbyBannerEntry } from "@/lib/house-lobby-banners";

const input = "w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-sky-400";
export function AppearanceEditor({ name, games, bannerSettings, canPublish, loginBanner, canPublishLoginBanner }: {
  name: string;
  games: readonly CatalogGame[];
  bannerSettings: { version: string | null; banners: Banner[] } | null;
  canPublish: boolean;
  loginBanner: LoginBanner | null;
  canPublishLoginBanner: boolean;
}) {
  const [publishedBanners, setPublishedBanners] = useState(() => bannerSettings?.banners ?? defaultAppearance(name).banners);
  const [version, setVersion] = useState(bannerSettings?.version ?? null);
  const [appearance, setAppearance] = useState<Appearance>(() => ({ ...defaultAppearance(name), banners: publishedBanners }));
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [previewBannerId, setPreviewBannerId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [uploading, setUploading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [bannerNote, setBannerNote] = useState("");
  const bannerFiles = useRef(new Map<string, { file: File; path?: string }>());
  const bannerVideoFiles = useRef(new Map<string, { file: File; path?: string } | "remove">());
  async function readBackground(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) { setNote("Elegí un fondo PNG, JPG o WebP de hasta 5 MB."); return; }
    setUploading(true);
    try {
      const image = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file); });
      update("backgroundImage", image);
      setNote("Fondo aplicado solo a la vista previa. No se subió ni se guardó.");
    } catch { setNote("No se pudo leer el fondo. Intentá con otra imagen."); }
    finally { setUploading(false); }
  }
  async function editBannerImages(selected: File[], replacement?: Banner) {
    if (!selected.length) return;
    if (!replacement && selected.length + appearance.banners.length > 5) {
      setBannerNote("Podés publicar hasta 5 banners. Reemplazá o quitá uno para agregar otro.");
      return;
    }
    if (selected.some((file) => !["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 3 * 1024 * 1024)) {
      setBannerNote("Usá imágenes PNG, JPG o WebP de hasta 3 MB cada una.");
      return;
    }
    setUploading(true);
    setBannerNote("");
    try {
      const drafts = await Promise.all(selected.map((file) => new Promise<{ banner: Banner; file: File }>((resolve, reject) => {
        const reader = new FileReader();
        const id = replacement?.id ?? crypto.randomUUID();
        const alt = file.name.replace(/\.[^.]+$/, "").slice(0, 100);
        reader.onload = () => resolve({ banner: { id, image: String(reader.result), alt }, file });
        reader.onerror = reject;
        reader.readAsDataURL(file);
      })));
      for (const { banner, file } of drafts) bannerFiles.current.set(banner.id, { file });
      setAppearance((current) => ({
        ...current,
        banners: replacement ? current.banners.map((banner) => banner.id === replacement.id ? drafts[0].banner : banner)
          : [...current.banners, ...drafts.map(({ banner }) => banner)],
      }));
    } catch { setBannerNote("No se pudieron leer las imágenes. Intentá nuevamente."); }
    finally { setUploading(false); }
  }

  function editBannerVideo(file: File | null, banner: Banner) {
    if (!file) {
      bannerVideoFiles.current.set(banner.id, "remove");
      setBannerNote("");
      update("banners", appearance.banners.map((item) => item.id === banner.id ? { ...item, video: undefined, videoPath: undefined } : item));
      return;
    }
    if (!["video/mp4", "video/webm"].includes(file.type) || file.size > 12 * 1024 * 1024) {
      setBannerNote("Usá videos MP4 o WebM de hasta 12 MB.");
      return;
    }
    setBannerNote("");
    bannerVideoFiles.current.set(banner.id, { file });
    update("banners", appearance.banners.map((item) => item.id === banner.id ? { ...item, video: URL.createObjectURL(file), videoPath: undefined } : item));
  }

  async function publishBanners() {
    setPublishing(true);
    setBannerNote("");
    try {
      const slides: LobbyBannerEntry[] = [];
      for (const banner of appearance.banners) {
        const pending = bannerFiles.current.get(banner.id);
        if (pending && !pending.path) {
          const data = new FormData();
          data.set("image", pending.file);
          const result = await uploadLobbyBanner(data);
          if (!result.ok) { setBannerNote(result.message); return; }
          pending.path = result.path;
        }
        const pendingVideo = bannerVideoFiles.current.get(banner.id);
        if (pendingVideo && pendingVideo !== "remove" && !pendingVideo.path) {
          const data = new FormData();
          data.set("video", pendingVideo.file);
          const result = await uploadLobbyBannerVideo(data);
          if (!result.ok) { setBannerNote(result.message); return; }
          pendingVideo.path = result.path;
        }
        const videoPath = pendingVideo === "remove" ? undefined : pendingVideo?.path ?? banner.videoPath;
        slides.push({ id: banner.id, alt: banner.alt, path: pending?.path ?? banner.path, videoPath, liftPx: banner.liftPx });
      }
      const result = await publishLobbyBanners(slides, version);
      if (!result.ok) { setBannerNote(result.message); return; }
      const saved = appearance.banners.map((banner, index) => ({ ...banner, path: slides[index].path, videoPath: slides[index].videoPath, video: slides[index].videoPath ? banner.video : undefined }));
      bannerFiles.current.clear();
      bannerVideoFiles.current.clear();
      setPublishedBanners(saved);
      setVersion(result.version);
      setAppearance((current) => ({ ...current, banners: saved }));
      setBannerNote("Banners publicados en el inicio de tu casa.");
    } catch {
      setBannerNote("No se pudieron publicar los banners. Volvé a intentar.");
    } finally {
      setPublishing(false);
    }
  }

  function moveBanner(index: number, direction: number) {
    const banners = [...appearance.banners];
    [banners[index], banners[index + direction]] = [banners[index + direction], banners[index]];
    update("banners", banners);
  }
  function update<K extends keyof Appearance>(key: K, value: Appearance[K]) { setAppearance((current) => ({ ...current, [key]: value })); setNote(""); }
  const bannersBusy = uploading || publishing;
  const bannersChanged = appearance.banners !== publishedBanners;
  const previewBanner = appearance.banners.find((banner) => banner.id === previewBannerId);
  return <div className="flex flex-col gap-5">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] tracking-widest text-sky-300 uppercase">Identidad de tu casa</p><h1 className="mt-1 text-2xl font-semibold">Apariencia</h1><p className="mt-2 text-sm text-slate-400">Unas pocas decisiones para hacerla tuya.</p></div><span className="rounded-full bg-amber-300/10 px-3 py-1.5 text-xs text-amber-200">Vista previa</span></header>
    <div className="grid items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        <section className="house-admin-card space-y-4 rounded-xl border border-white/10 p-4"><h2 className="text-sm font-semibold">01 · Identidad</h2><label className="grid gap-2 text-xs text-slate-300">Nombre visible<input className={input} maxLength={36} value={appearance.brand} onChange={(event) => update("brand", event.target.value)} /></label><fieldset><legend className="mb-2 text-xs text-slate-300">Emblema</legend><div className="flex gap-2">{(["diamond", "star", "circle"] as const).map((value, index) => <button key={value} aria-label={["Diamante", "Estrella", "Círculo"][index]} aria-pressed={appearance.emblem === value} onClick={() => update("emblem", value)} className={`rounded-lg border px-4 py-2 text-xl ${appearance.emblem === value ? "border-sky-400 bg-sky-400/10 text-sky-300" : "border-white/10"}`}>{["◈", "✦", "◎"][index]}</button>)}</div></fieldset></section>
        <section className="house-admin-card space-y-4 rounded-xl border border-white/10 p-4"><h2 className="text-sm font-semibold">02 · Estilo</h2><fieldset><legend className="mb-2 text-xs text-slate-300">Paleta de colores</legend><div className="grid grid-cols-2 gap-2">{Object.entries(palettes).map(([key, palette]) => <button key={key} aria-pressed={appearance.palette === key} onClick={() => update("palette", key as Appearance["palette"])} className={`flex items-center gap-2 rounded-lg border px-2 py-2 text-xs ${appearance.palette === key ? "border-white/60 bg-white/5" : "border-white/10"}`}><span className="size-3 rounded-full" style={{ background: palette.accent }} />{palette.label}</button>)}</div></fieldset><label className="grid gap-2 text-xs text-slate-300">Color de fondo<div className="flex items-center gap-3"><input aria-label="Color de fondo de la casa" type="color" value={appearance.background} onChange={(event) => update("background", event.target.value)} className="h-9 w-14 cursor-pointer rounded border border-white/15 bg-transparent" /><span className="font-mono text-slate-400">{appearance.background}</span></div></label><fieldset className="space-y-3 rounded-lg border border-white/10 p-3"><legend className="px-1 text-xs text-slate-300">Imagen de fondo</legend><label className="grid gap-2 text-[11px] text-slate-400">Ilustración de la casa<select className={input} value={appearance.backgroundImage?.startsWith("/images/") ? appearance.backgroundImage : ""} onChange={(event) => update("backgroundImage", event.target.value || undefined)}><option value="">Solo color / imagen personalizada</option>{defaultAppearance(name).backgroundImage && <option value={defaultAppearance(name).backgroundImage}>Ilustración de {name}</option>}</select></label><label className="grid gap-2 text-[11px] text-slate-400">Cargar una imagen propia<input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} className="w-full text-[10px]" onChange={(event) => { void readBackground(event.target.files?.[0]); event.target.value = ""; }} /></label><p className="text-[10px] text-slate-500">Hasta 5 MB · Recomendado: formato horizontal</p>{appearance.backgroundImage && <><label className="grid gap-2 text-[11px] text-slate-300">Oscurecimiento: {appearance.backgroundOverlay ?? 75}%<input type="range" min="0" max="95" value={appearance.backgroundOverlay ?? 75} onChange={(event) => update("backgroundOverlay", Number(event.target.value))} className="w-full accent-sky-400" /></label><button type="button" className="text-[10px] text-rose-300" onClick={() => update("backgroundImage", undefined)}>Quitar imagen de fondo</button></>}</fieldset><label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={appearance.rounded} onChange={(event) => update("rounded", event.target.checked)} />Bordes redondeados</label><fieldset><legend className="mb-2 text-xs text-slate-300">Presentación de portada</legend><div className="grid grid-cols-2 gap-2">{(["spotlight", "compact"] as const).map((value) => <button key={value} aria-pressed={appearance.layout === value} onClick={() => update("layout", value)} className={`rounded-lg border px-3 py-2 text-xs ${appearance.layout === value ? "border-sky-400 bg-sky-400/10 text-sky-300" : "border-white/10"}`}>{value === "spotlight" ? "Destacada" : "Compacta"}</button>)}</div></fieldset></section>
        <section className="house-admin-card space-y-4 rounded-xl border border-white/10 p-4"><h2 className="text-sm font-semibold">03 · Contenido</h2><label className="grid gap-2 text-xs text-slate-300">Título de portada<input className={input} maxLength={70} value={appearance.title} onChange={(event) => update("title", event.target.value)} /></label><label className="grid gap-2 text-xs text-slate-300">Descripción<textarea className={input} rows={3} maxLength={180} value={appearance.description} onChange={(event) => update("description", event.target.value)} /></label><label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={appearance.showProviders} onChange={(event) => update("showProviders", event.target.checked)} className="accent-sky-400" />Mostrar marcas de los juegos</label></section>
        <LoginBannerEditor initialBanner={loginBanner} fallback={defaultAppearance(name).backgroundImage} canPublish={canPublishLoginBanner} />
        <section className="house-admin-card space-y-4 rounded-xl border border-white/10 p-4">
          <h2 className="text-sm font-semibold">Banners del inicio</h2>
          <p className="text-xs text-slate-400">Hasta 5 imágenes. Usá PNG, JPG o WebP de hasta 3 MB. Tamaño recomendado 1500 × 500 px. A cada banner le podés sumar un video (MP4 o WebM, hasta 12 MB) que se reproduce encima de la imagen.</p>
          <fieldset disabled={bannersBusy} className="space-y-3 disabled:opacity-65">
            <label className="grid gap-2 text-xs text-slate-300">
              Agregar imágenes
              <input type="file" multiple accept="image/png,image/jpeg,image/webp" disabled={appearance.banners.length >= 5}
                className="w-full text-xs file:mr-2 file:rounded file:border-0 file:bg-white/10 file:px-2 file:py-2 file:text-xs"
                onChange={(event) => { void editBannerImages(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
            </label>
            {appearance.banners.map((banner, index) => <div key={banner.id} className="space-y-2 rounded-lg border border-white/10 p-2">
              {/* The preview can use a local data URL or a published image URL. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={banner.image} alt={banner.alt} className="aspect-[3/1] w-full rounded object-cover" />
              <label className="grid gap-1 text-xs text-slate-400">
                Descripción del banner {index + 1}
                <input maxLength={100} className={input} value={banner.alt}
                  onChange={(event) => update("banners", appearance.banners.map((item) => item.id === banner.id ? { ...item, alt: event.target.value } : item))} />
              </label>
              <label className="grid gap-1 text-xs text-slate-300">
                Reemplazar imagen
                <input type="file" accept="image/png,image/jpeg,image/webp" className="w-full text-xs"
                  onChange={(event) => { void editBannerImages(Array.from(event.target.files ?? []), banner); event.target.value = ""; }} />
              </label>
              <label className="grid gap-1 text-xs text-slate-300">
                Video opcional (se reproduce sobre la imagen)
                <input type="file" accept="video/mp4,video/webm" className="w-full text-xs"
                  onChange={(event) => { editBannerVideo(event.target.files?.[0] ?? null, banner); event.target.value = ""; }} />
              </label>
              {banner.video && <button type="button" className="text-left text-[11px] text-rose-300" onClick={() => editBannerVideo(null, banner)}>Quitar video</button>}
              <label className="grid gap-1 text-xs text-slate-300">
                <span className="flex justify-between gap-2"><span>Elevar imagen</span><span className="tabular-nums">{banner.liftPx ?? 0} px</span></span>
                <input type="range" min={0} max={maxBannerLift} step={1} value={banner.liftPx ?? 0}
                  aria-label={`Elevar banner ${index + 1}`} className="w-full accent-indigo-500"
                  onFocus={() => setPreviewBannerId(banner.id)}
                  onChange={(event) => {
                    const liftPx = event.currentTarget.valueAsNumber;
                    setPreviewBannerId(banner.id);
                    update("banners", appearance.banners.map((item) => item.id === banner.id ? { ...item, liftPx } : item));
                  }} />
              </label>
              <div className="flex gap-3 text-xs">
                <button type="button" disabled={index === 0} className="disabled:opacity-30" onClick={() => moveBanner(index, -1)}>Subir ↑</button>
                <button type="button" disabled={index === appearance.banners.length - 1} className="disabled:opacity-30" onClick={() => moveBanner(index, 1)}>Bajar ↓</button>
                <button type="button" className="ml-auto text-rose-300" onClick={() => {
                  bannerFiles.current.delete(banner.id);
                  bannerVideoFiles.current.delete(banner.id);
                  update("banners", appearance.banners.filter((item) => item.id !== banner.id));
                }}>Quitar</button>
              </div>
            </div>)}
            <button type="button" disabled={!canPublish || !bannersChanged} onClick={() => { void publishBanners(); }}
              className="rounded-md bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-600 disabled:opacity-50">
              {publishing ? "Publicando…" : "Publicar banners"}
            </button>
          </fieldset>
          {!canPublish && <p className="text-xs text-amber-200">La publicación de banners no está disponible para esta casa.</p>}
          <p role="status" className="text-xs text-slate-300">{bannersBusy && !publishing ? "Preparando imagen…" : bannerNote}</p>
        </section>
        <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={appearance.showWelcome} onChange={(event) => update("showWelcome", event.target.checked)} />Mostrar también la portada de bienvenida en la vista previa</label>
        <p role="status" className="text-xs text-amber-200">{uploading ? "Preparando imágenes…" : note}</p>
        <button disabled={bannersBusy} onClick={() => { bannerFiles.current.clear(); setPreviewBannerId(null); setAppearance({ ...defaultAppearance(name), banners: publishedBanners }); setBannerNote(""); setNote("Se restableció la vista previa de esta casa."); }} className="self-start text-xs text-slate-400 underline underline-offset-4">Restablecer vista previa</button>
      </div>
      <section className="min-w-0 rounded-2xl border border-white/10 bg-[#0c121e] p-3 sm:p-4 lg:sticky lg:top-5"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xs font-semibold text-slate-300">Vista previa en vivo</h2><div className="flex rounded-lg bg-white/5 p-1">{(["desktop", "mobile"] as const).map((value) => <button key={value} aria-pressed={device === value} onClick={() => setDevice(value)} className={`rounded-md px-3 py-1.5 text-[10px] ${device === value ? "bg-slate-700 text-white" : "text-slate-400"}`}>{value === "desktop" ? "Escritorio" : "Celular"}</button>)}</div></div><div className={`mx-auto transition-[max-width] ${device === "mobile" ? "max-w-[360px]" : "max-w-full"}`}><CasinoLobby key={previewBanner?.id ?? "all"} appearance={previewBanner ? { ...appearance, banners: [previewBanner] } : appearance} games={games} preview /></div><div className="mt-4 space-y-2 border-t border-white/10 pt-4">{previewBanner && <button type="button" className="text-xs text-sky-300 underline" onClick={() => setPreviewBannerId(null)}>Ver carrusel completo</button>}<p className="text-xs leading-5 text-slate-400">Usá «Publicar banners» para aplicar las imágenes al inicio. Los ajustes de identidad, estilo y contenido se muestran en esta vista previa.</p></div></section>
    </div>
  </div>;
}
