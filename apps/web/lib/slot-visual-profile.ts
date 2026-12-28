import type { SlotGame, SlotTheme } from "@homebet/proveedores/catalog";

const sharedArt: Readonly<Record<string, string>> = {
  "chilli-heat": "volcan-obsidiana",
  "clover-fest": "emerald-fortune",
  "snake-fortune": "neon-ninja",
  "rabbit-fortune": "neon-nights",
  "hiphop-panda": "neon-nights",
  "tiger-fortune": "guardian-jade",
  pinata: "festival-faroles",
};
const coralSlug = "oraculo-coral";
const remasteredSlugs = new Set([coralSlug, "taller-de-cometas"]);
const identityDirectory = (slug: string) => `/images/slots/${slug}/${remasteredSlugs.has(slug) ? "remaster" : "identity-v3"}`;
const prizeBadges = new Map<string, readonly string[]>();

function badgesFor(slug: string) {
  let badges = prizeBadges.get(slug);
  if (!badges) {
    badges = slug === coralSlug
      ? ["pearl", "star", "crown"].map((name) => `${identityDirectory(slug)}/prize-${name}.webp`)
      : [1, 2, 3].map((index) => `${identityDirectory(slug)}/prize-${index}.webp`);
    prizeBadges.set(slug, badges);
  }
  return badges;
}

/** Per-game artwork only; never changes bets, probabilities or payouts. */
export function slotVisualProfile(game: Pick<SlotGame, "slug" | "accent" | "themeSlug" | "scene" | "titleImage">, theme: Pick<SlotTheme, "motif" | "secondary" | "surface">) {
  const sourceSlug = sharedArt[game.slug] ?? game.themeSlug ?? game.slug;
  const coral = sourceSlug === coralSlug;
  const directory = identityDirectory(sourceSlug);
  const integratedTitle = game.slug === "olympus-gold-ii";
  return {
    premium: true,
    accent: coral ? "#35e4ff" : game.accent,
    secondary: coral ? "#ffe4a4" : theme.secondary,
    surface: coral ? "#031b2b" : theme.surface,
    prizeBadges: badgesFor(sourceSlug),
    prizeCard: game.slug === "jokers-2" ? "/images/slots/jokers-2/win-card.webp"
      : sourceSlug === "bufon-de-onix" ? `${directory}/win-card.webp` : undefined,
    paytableLogo: game.slug === "jokers-swells-cash" ? "/images/slots/jokers-swells-cash/paytable-logo.webp"
      : game.slug === "jokers-2" ? "/images/slots/jokers-2/paytable-logo.webp"
      : game.slug === "clover-fest" ? "/images/slots/clover-fest/paytable-logo.webp"
      : sourceSlug === "bufon-de-onix" ? `${directory}/paytable-logo-transparent.webp` : undefined,
    scene: game.scene ?? (remasteredSlugs.has(sourceSlug) ? `${directory}/scene.webp` : `/images/slots/${sourceSlug}/skin-v2/scene.webp?v=2`),
    title: game.titleImage ?? `${directory}/${integratedTitle ? "title-ii-medallions" : "title"}.webp`,
    integratedTitle,
    button: `${directory}/button.webp`,
    speedButton: game.slug === "chilli-heat" || sourceSlug === "bufon-de-onix" || game.slug === "clover-fest" || game.slug === "buffalo-thunder-ii" ? `${identityDirectory("bufon-de-onix")}/speed-button.webp` : undefined,
    spin: `${directory}/spin.webp`,
    chip: `${game.slug === "clover-fest" ? identityDirectory("bufon-de-onix") : directory}/chip.webp`,
  };
}

export function slotStartupImages(game: SlotGame, visual: ReturnType<typeof slotVisualProfile>) {
  if (visual.speedButton && game.slug !== "chilli-heat" && game.slug !== "clover-fest" && game.slug !== "buffalo-thunder-ii") return [...new Set([visual.scene, game.sprite, visual.chip, visual.speedButton])];
  const prizeImages = visual.prizeCard ? [visual.prizeCard] : visual.prizeBadges;
  return [...new Set([
    visual.scene, game.sprite, game.banner, visual.button, visual.spin,
    visual.chip, visual.title, ...prizeImages, ...(visual.speedButton ? [visual.speedButton] : []),
    ...(game.slug === "clover-fest" ? ["/images/slots/clover-fest/paytable-card.webp?v=2"] : []),
    ...(game.slug === "buffalo-thunder-ii" ? [game.icon, "/images/slots/buffalo-thunder/logo-transparent.webp"] : []),
    ...(visual.paytableLogo ? [visual.paytableLogo] : []),
  ])];
}

export function slotSymbolStyle(game: SlotGame, symbol: number) {
  const backgroundImage = `url("${game.sprite}")`;
  if (!game.symbolAtlas) return { backgroundImage, backgroundPosition: `${symbol * 100 / 7}% 50%`, backgroundSize: "800% 100%" };
  const { columns, order } = game.symbolAtlas;
  const rows = Math.ceil(order.length / columns);
  const cell = order[symbol];
  const x = (cell % columns) * 100 / Math.max(1, columns - 1);
  const y = Math.floor(cell / columns) * 100 / Math.max(1, rows - 1);
  return { backgroundImage, backgroundPosition: `${x}% ${y}%`, backgroundSize: `${columns * 100}% ${rows * 100}%` };
}
