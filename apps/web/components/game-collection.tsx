"use client";

import { GameEntry } from "@/components/game-entry";
import { useState } from "react";
import type { SlotGame } from "@homebet/proveedores/catalog";
import type { CatalogGame } from "@/lib/game-library";
import { providers } from "@/lib/game-library";

const featuredSlugs = [
  "bufon-de-onix", "cruce-dorado", "chilli-heat", "jokers-2", "rabbit-fortune", "olympus-gold-ii", "jokers-swells-hot", "pinata", "chicken-road-2", "tiger-fortune",
  "clover-fest", "hiphop-panda", "snake-fortune", "jokers-swells-winter", "jokers-swells-midnight", "buffalo-thunder-ii", "minas", "salon-esmeralda", "caravana-solar", "pharaohs-vault", "golden-sevens",
  "diamond-fever", "wild-west-gold", "royal-flush", "dragon-fortune", "guardian-jade", "jungle-riches", "aurora-glacial",
];

type CollectionGame = Omit<CatalogGame, "status" | "version"> & { demo?: SlotGame };

export function GameCollection({ games, upcoming, featuredDemos, accent, rounded, showProviders, highlightBorder, playOnCover = false }: { games: readonly CatalogGame[]; upcoming?: CatalogGame; featuredDemos: readonly SlotGame[]; accent: string; rounded: boolean; showProviders: boolean; highlightBorder?: string; playOnCover?: boolean }) {
  const borderStyle = highlightBorder ? { border: `1px solid ${highlightBorder}` } : undefined;
  const headingStyle = highlightBorder ? {
    borderInlineStart: "2px solid var(--kairo-violet, #961aff)",
    paddingInlineStart: ".55rem",
  } : undefined;
  const [activeCover, setActiveCover] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const demoTiles: CollectionGame[] = featuredDemos.map((game) => ({
    slug: game.slug, name: game.name, providerSlug: game.providerSlug,
    coverImage: game.cover, artStyle: game.artStyle, demo: game,
  }));
  const gamesBySlug = new Map<string, CollectionGame>([...games, ...demoTiles].map(game => [game.slug, game]));
  const featured: CollectionGame[] = featuredSlugs.flatMap(slug => {
    const game = gamesBySlug.get(slug) ?? (upcoming?.slug === slug ? upcoming : undefined);
    return game ? [game] : [];
  });
  featured.push(...demoTiles.filter(game => !featuredSlugs.includes(game.slug)));
  function tile(game: CollectionGame, section: string) {
    if (game === upcoming) {
      return <article className={`house-game-tile relative overflow-hidden border border-white/10 ${rounded ? "rounded-xl" : ""}`} style={borderStyle}>
        <img src={game.coverImage} alt={game.name} className="aspect-[3/2] w-full object-contain" />
        <span className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded bg-black/90 px-2 py-1 text-xs font-semibold text-white">Próximamente</span>
      </article>;
    }
    const coverId = `${section}:${game.slug}`;
    const provider = providers.find((item) => item.slug === game.providerSlug);
    const favorite = favorites.includes(game.slug);
    return <article key={game.slug} className={`house-game-tile group relative min-w-0 overflow-hidden border border-white/10 bg-white/[0.04] ${rounded ? "rounded-xl" : ""}`} style={borderStyle}>
      <div className={(game.runtime || game.demo) && game.coverFormat !== "portrait" ? "relative aspect-[3/2] overflow-hidden" : "relative aspect-[4/5] overflow-hidden"}>{game.coverImage ? <img src={game.coverImage} style={{ imageRendering: game.artStyle === "pixel" ? "pixelated" : "auto" }} alt={`Portada de ${game.name}`} draggable={false} className={`h-full w-full object-contain transition duration-300 group-hover:brightness-110 ${game.edition && !game.editionOnCover ? `edition-cover edition-cover-${game.edition.toLowerCase()}` : ""}`} loading="lazy" /> : <div className="flex h-full flex-col items-center justify-center gap-3 p-3 text-center" style={{ background: `radial-gradient(ellipse at top, ${game.artwork?.color ?? accent}30, transparent 75%), linear-gradient(150deg, ${game.artwork?.background ?? "#152e42"}, #080e1b)`, color: game.artwork?.color ?? accent }}><span aria-hidden="true" className="text-5xl drop-shadow-lg">{game.artwork?.symbol ?? "✦"}</span><span className="text-base font-black leading-tight tracking-wide uppercase sm:text-lg">{game.name}</span><span className="text-[8px] tracking-[0.2em] opacity-70">PORTADA DE MUESTRA</span></div>}

      {playOnCover && <GameEntry name={game.name} slug={game.slug} runtime={game.runtime} demo={game.demo} cover={{
        revealed: activeCover === coverId,
        onToggle: () => setActiveCover((current) => current === coverId ? null : coverId),
      }} />}
      {game.demo && (game.demo.themeSlug ?? game.slug) !== "bufon-de-onix" && game.slug !== "clover-fest" && <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/85 px-2 py-0.5 text-[10px] font-semibold text-amber-200">Demo</span>}
      {game.edition && !game.editionOnCover && <span className={`edition-cover-badge edition-cover-badge-${game.edition.toLowerCase()}`}>Edición {game.edition}</span>}
      {playOnCover && showProviders && provider && <img src={provider.iconImage} alt={provider.name} title={provider.name} className="pointer-events-none absolute top-1 left-1 z-10 size-6 object-contain drop-shadow-[0_1px_2px_#000]" loading="lazy" />}
      <button type="button" aria-label={`${favorite ? "Quitar" : "Agregar"} ${game.name} ${favorite ? "de" : "a"} favoritos`} aria-pressed={favorite} onClick={() => setFavorites((current) => favorite ? current.filter((slug) => slug !== game.slug) : [...current, game.slug])} className="house-game-favorite absolute top-2 right-2 z-10 flex size-8 items-center justify-center rounded-full border border-white/15 bg-slate-950/75 text-white backdrop-blur-sm hover:bg-slate-800"><svg width="17" height="17" viewBox="0 0 24 24" fill={favorite ? accent : "none"} stroke={favorite ? accent : "currentColor"} strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.3.9-4.6 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3L3 9.6l6.2-.9L12 3Z" /></svg></button></div>
      {playOnCover ? <h4 className="sr-only">{game.name}</h4> : <div className="p-3">
        <h4 className="truncate text-xs font-semibold">{game.name}</h4>
        {showProviders && provider && <div className="mt-2 flex min-w-0 items-center gap-1.5">
          <img src={provider.iconImage} alt="" className="size-5 shrink-0 object-contain" loading="lazy" />
          <span className="truncate text-[9px] text-[color:var(--lobby-muted)]">{provider.name}</span>
        </div>}
        <GameEntry name={game.name} slug={game.slug} runtime={game.runtime} demo={game.demo} />
      </div>}
    </article>;
  }
  return <div className="house-game-collection space-y-7 p-4 sm:p-5">
    {featured.length > 0 ? <section><h3 className="mb-3 text-sm font-semibold" style={headingStyle}>Destacados de la casa</h3><div className="kairo-home-game-grid grid grid-cols-2 gap-3">{featured.map((game) => <div key={game.slug} className="min-w-0">{tile(game, "featured")}</div>)}</div></section>
      : <p className="py-6 text-xs text-[color:var(--lobby-muted)]">No hay juegos destacados para esta selección.</p>}
  </div>;
}
