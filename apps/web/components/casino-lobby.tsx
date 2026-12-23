"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import Link from "next/link";
import { cloverFestGame, jokersGames } from "@homebet/proveedores/catalog";
import { GameCollection } from "@/components/game-collection";
import { NavIcon } from "@/components/nav-icon";
import { HouseFrame } from "@/components/house-frame";
import { usePlayerSession } from "@/components/player-session";
import { portalPath } from "@/lib/support-path";
import type { CatalogGame } from "@/lib/game-library";
import { providers } from "@/lib/game-library";
import { palettes, type Appearance } from "@/lib/appearance";

const animatedBannerQuery = "(prefers-reduced-motion: no-preference)";

function subscribeToBannerPreference(onChange: () => void) {
  const query = window.matchMedia(animatedBannerQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function allowsAnimatedBanners() {
  return window.matchMedia(animatedBannerQuery).matches;
}

const stillBannerMs = 8000;
const videoBannerFallbackMs = 12000;
const bannerSlideMs = 700;

function BannerFrame({ banner, rounded, video, loop }: { banner: Appearance["banners"][number]; rounded: boolean; video: boolean; loop: boolean }) {
  return <div className={`relative w-full overflow-hidden ${rounded ? "rounded-xl" : ""}`}><img src={banner.image} alt={banner.alt || "Banner de la casa"} className="aspect-[3/1] w-full object-cover" />{video && banner.video && <video poster={banner.image} autoPlay muted loop={loop} playsInline preload="metadata" aria-hidden="true" onError={(event) => { event.currentTarget.remove(); }} className="pointer-events-none absolute inset-0 h-full w-full object-cover motion-reduce:hidden"><source src={banner.video.replace(/\.mp4$/, ".webm")} type="video/webm" /><source src={banner.video} type="video/mp4" /></video>}</div>;
}

function HouseBanners({ banners, animate, preview, rounded }: { banners: Appearance["banners"]; animate: boolean; preview: boolean; rounded: boolean }) {
  const rotate = !preview && banners.length > 1;
  const slide = rotate && animate;
  const [index, setIndex] = useState(0);
  const [sliding, setSliding] = useState(true);
  const slides = slide ? [...banners, banners[0]] : banners;
  const lift = (slides[index] ?? banners[0])?.liftPx ?? 0;
  const placement = lift > 0 ? { marginTop: -lift } : undefined;
  useEffect(() => {
    if (!rotate) return;
    if (slide && index >= banners.length) {
      const timer = window.setTimeout(() => {
        setSliding(false);
        setIndex(0);
      }, bannerSlideMs + 50);
      return () => window.clearTimeout(timer);
    }
    const banner = banners[index];
    if (!banner) return;
    const timer = window.setTimeout(() => {
      if (slide) {
        setSliding(true);
        setIndex((current) => current + 1);
        return;
      }
      setIndex((current) => (current + 1) % banners.length);
    }, banner.video && animate ? videoBannerFallbackMs : stillBannerMs);
    return () => window.clearTimeout(timer);
  }, [rotate, slide, index, animate, banners]);
  if (slide) {
    const count = slides.length;
    return <section aria-label="Banners de la casa" style={placement} className={`overflow-hidden border-b border-white/10 transition-[margin-top] duration-700 motion-reduce:transition-none ${preview ? "p-3" : "px-2 py-3 sm:px-3"}`}><div className={rounded ? "overflow-hidden rounded-xl" : "overflow-hidden"}><div className={`flex ${sliding ? "transition-transform duration-700 ease-in-out motion-reduce:transition-none" : ""}`} style={{ width: `${count * 100}%`, transform: `translateX(-${(index * 100) / count}%)` }}>{slides.map((banner, bannerIndex) => {
      const current = bannerIndex === index;
      const playVideo = current && bannerIndex < banners.length && Boolean(banner.video);
      return <div key={`${banner.id}-${bannerIndex}`} className="shrink-0" style={{ width: `${100 / count}%` }} aria-hidden={!current}><div className="relative w-full"><img src={banner.image} alt={current ? banner.alt || "Banner de la casa" : ""} className="aspect-[3/1] w-full object-cover" />{playVideo && banner.video && <video poster={banner.image} autoPlay muted loop={false} playsInline preload="metadata" aria-hidden="true" onEnded={() => { setSliding(true); setIndex((currentIndex) => currentIndex + 1); }} onError={(event) => { event.currentTarget.remove(); }} className="pointer-events-none absolute inset-0 h-full w-full object-cover"><source src={banner.video.replace(/\.mp4$/, ".webm")} type="video/webm" /><source src={banner.video} type="video/mp4" /></video>}</div></div>;
    })}</div></div></section>;
  }
  const shown = rotate ? [banners[index] ?? banners[0]] : banners;
  return <section aria-label="Banners de la casa" style={placement}
    onScroll={preview && shown.length > 1 ? (event) => {
      const track = event.currentTarget;
      const first = track.firstElementChild;
      const second = first?.nextElementSibling;
      if (!(first instanceof HTMLElement) || !(second instanceof HTMLElement)) return;
      const distance = second.offsetLeft - first.offsetLeft;
      if (distance > 0) setIndex(Math.min(shown.length - 1, Math.max(0, Math.round(track.scrollLeft / distance))));
    } : undefined}
    className={`casino-scroll flex snap-x snap-mandatory gap-3 overflow-x-auto border-b border-white/10 ${preview ? "p-3" : "px-2 py-3 sm:px-3"}`}>
    {shown.map((banner) => <div key={banner.id} className="w-full min-w-full shrink-0 snap-center"><BannerFrame banner={banner} rounded={rounded} video={Boolean(banner.video && animate)} loop={!rotate} /></div>)}
  </section>;
}


function GuestCatalogPreview({ appearance }: { appearance: Appearance }) {
  const palette = palettes[appearance.palette];
  const kairo = appearance.palette === "kairo";
  const colors = ["#742182", "#a52c37", "#622b9a", "#256b54", "#294477", "#a87830"];

  return <section className="casino-catalog-scenery relative isolate overflow-hidden">
    <div aria-hidden="true" className="pointer-events-none select-none opacity-50 blur-xl">
      {appearance.showProviders && <div className="flex gap-2 overflow-hidden border-b border-white/10 p-3">
        {colors.slice(0, 5).map((color) => <span key={color} className="h-8 w-24 shrink-0 rounded-md border border-white/15" style={{ backgroundColor: color }} />)}
      </div>}
      <div className="space-y-3 p-4 sm:p-5">
        <div className="h-3 w-36 rounded bg-white/30" />
        <div className="grid grid-cols-2 gap-3">
          {colors.map((color) => <div key={color} className="aspect-[3/2] rounded-xl border border-white/20" style={{ background: `radial-gradient(ellipse at 65% 30%, #f4c98570, transparent 48%), linear-gradient(135deg, ${color}, #0f0a1a)` }} />)}
        </div>
      </div>
    </div>
    <div className="absolute inset-0 bg-black/25" aria-hidden="true" />
    <div className="absolute inset-x-0 top-0 flex justify-center px-4 pt-14 sm:pt-20">
      <div className={`w-full max-w-sm space-y-3 rounded-2xl border p-5 text-center shadow-xl ${kairo ? "border-violet-400/50 bg-[#1b102a]/95" : "border-white/20 bg-black/85"}`}>
        {appearance.logoImage ? <img src={appearance.logoImage} alt={appearance.brand} className="mx-auto h-12 w-full max-w-[200px] object-contain" />
          : <span className="mx-auto grid size-12 place-items-center rounded-xl border border-white/15 bg-white/5" style={{ color: palette.accent }}><NavIcon href="/casino-juegos" className="!size-7" /></span>}
        <h2 className="text-lg font-semibold text-white">Ingresá para ver los juegos</h2>
        <Link href="/juegos" className={`flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-bold ${kairo ? "kairo-account-action" : ""}`} style={kairo ? undefined : { background: palette.accent, color: palette.ink }}>Ingresar o registrarse</Link>
      </div>
    </div>
  </section>;
}

export function CasinoLobby({ appearance, games, preview = false, framed = true }: { appearance: Appearance; games: readonly CatalogGame[]; preview?: boolean; framed?: boolean }) {
  const account = usePlayerSession();
  const guest = !preview && !account;
  const animateBanners = useSyncExternalStore(subscribeToBannerPreference, allowsAnimatedBanners, () => false);
  const providerStrip = useRef<HTMLDivElement>(null);
  const [providerFilter, setProviderFilter] = useState<string | null>(null);
  const visibleGames = games.filter((game) => !providerFilter || game.providerSlug === providerFilter);
  const featuredDemos = appearance.palette === "kairo"
    ? [...jokersGames.filter((game) => !game.variantLabel || games.some(({ slug }) => slug === game.slug)), cloverFestGame]
    : [];
  const availableProviders = providers.filter((provider) => featuredDemos.some((game) => game.providerSlug === provider.slug) ||
    games.some((game) => game.providerSlug === provider.slug));
  const palette = palettes[appearance.palette];
  const providerRadius = appearance.palette === "kairo" ? "rounded-[5px]" : "rounded-[12px]";
  function providerButtonStyle(active: boolean, all = false): CSSProperties {
    if (appearance.palette === "kairo") return active ? {
      borderColor: "transparent",
      background: "linear-gradient(145deg, #67213d, #370e2e 62%, #250e35) padding-box, linear-gradient(120deg, #ffe39a, #ff9849 38%, #f84c95 72%, #ffc45d) border-box",
      color: "#fff0c7",
      boxShadow: "inset 0 0 7px #ffbc6442, 0 0 7px #fc598f57",
    } : {
      borderColor: "transparent",
      background: "linear-gradient(150deg, #24102d, #150a24) padding-box, linear-gradient(120deg, #c18b49, #9737a2 38%, #d346aa 76%, #733392) border-box",
      color: "#f9eef9",
      boxShadow: "inset 0 -2px 6px #dc2b9e32",
    };
    return {
      borderColor: active ? palette.accent : "#ffffff20",
      color: all ? active ? palette.accent : "var(--lobby-muted)" : undefined,
    };
  }
  const content = <>
    {appearance.banners.length > 0 && <HouseBanners banners={appearance.banners} animate={animateBanners} preview={preview} rounded={!preview || appearance.rounded} />}
    {preview && appearance.banners.length > 1 && <p className="px-4 py-2 text-[10px] text-[color:var(--lobby-muted)]">Deslizá para ver los {appearance.banners.length} banners →</p>}
    {appearance.showWelcome && <div className={`relative overflow-hidden border-b border-white/10 px-5 ${appearance.layout === "spotlight" ? "py-10 sm:px-7" : "py-5"}`} style={{ background: `radial-gradient(ellipse at top right, ${palette.accent}30, transparent 75%)` }}>
      <p className="mb-2 text-[10px] font-semibold tracking-[0.18em] uppercase" style={{ color: palette.accent }}>Una casa. Tu estilo.</p><h2 className={`${appearance.layout === "spotlight" ? "text-3xl" : "text-xl"} max-w-md break-words font-bold tracking-tight`}>{appearance.title || "Bienvenido a tu casa"}</h2><p className="mt-3 max-w-sm break-words text-xs leading-6 text-[color:var(--lobby-muted)]">{appearance.description}</p>
      {preview ? <span className="mt-5 inline-block rounded-lg px-4 py-2 text-xs font-semibold" style={{ background: palette.accent, color: palette.ink }}>Explorar juegos →</span> : <Link href={portalPath("/juegos", account?.supportBase)} className="mt-5 inline-block rounded-lg px-4 py-2 text-xs font-semibold" style={{ background: palette.accent, color: palette.ink }}>Explorar juegos →</Link>}
    </div>}
    {guest ? <GuestCatalogPreview appearance={appearance} /> : <>
    {appearance.showProviders && <div className="house-provider-strip relative border-b border-white/10 px-6 py-3" role="group" aria-label="Filtrar juegos por proveedor">
      <button type="button" aria-label="Ver proveedores anteriores" onClick={() => providerStrip.current?.scrollBy({ left: -220, behavior: "smooth" })} className="absolute inset-y-0 left-0 z-10 flex w-5 items-center justify-center bg-transparent p-0 transition hover:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px]" style={{ color: "var(--lobby-muted)" }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m14.5 6-6 6 6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
      <div ref={providerStrip} className="house-provider-options flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"><button aria-pressed={providerFilter === null} onClick={() => setProviderFilter(null)} className={`shrink-0 ${providerRadius} border bg-black px-4 py-2 text-[11px]`} style={providerButtonStyle(providerFilter === null, true)}>Todos los juegos</button>{availableProviders.map((provider) => <button key={provider.slug} aria-pressed={providerFilter === provider.slug} onClick={() => setProviderFilter(provider.slug)} className={`flex shrink-0 items-center gap-2 ${providerRadius} border bg-black px-3 py-2 text-[11px]`} style={providerButtonStyle(providerFilter === provider.slug)}><img src={provider.iconImage} alt="" className="size-7 shrink-0 object-contain" />{provider.name}</button>)}</div>
      <button type="button" aria-label="Ver más proveedores" onClick={() => providerStrip.current?.scrollBy({ left: 220, behavior: "smooth" })} className="absolute inset-y-0 right-0 z-10 flex w-5 items-center justify-center bg-transparent p-0 transition hover:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px]" style={{ color: "var(--lobby-muted)" }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m9.5 6 6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
    </div>}
    <div className="casino-catalog-scenery"><GameCollection games={visibleGames}
      featuredDemos={featuredDemos.filter((game) => !providerFilter || game.providerSlug === providerFilter)}
      accent={palette.accent} rounded={appearance.rounded} showProviders={appearance.showProviders} playOnCover={appearance.palette === "kairo"} highlightBorder={appearance.palette === "kairo" ? "#23457e" : undefined} /></div>
    </>}
  </>;
  return framed ? <HouseFrame appearance={appearance} preview={preview}>{content}</HouseFrame> : content;
}
