"use client";

import { Suspense, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavIcon } from "@/components/nav-icon";
import "./player-profile.css";
import { PlayerAccess } from "@/components/player-access";
import { usePlayerSession } from "@/components/player-session";
import { defaultAppearance, palettes, type Appearance, type LoginBanner } from "@/lib/appearance";
import { publicPath } from "@/lib/public-path";
import { portalPath } from "@/lib/support-path";

const houseNav = [
  { href: "/", label: "Inicio", icon: "/inicio" },
  { href: "/juegos", label: "Juegos", icon: "/casino-juegos" },
  { href: "/cargar", label: "Cargar", icon: "/cargar" },
  { href: "/retiros", label: "Retiros", icon: "/casa-retiros" },
  { href: "/bonos", label: "Bonos", icon: "/bonos" },
] as const;

function HouseNav({ appearance, preview, palette, account, pathname }: {
  appearance: Appearance;
  preview: boolean;
  palette: { accent: string };
  account: ReturnType<typeof usePlayerSession>;
  pathname: string;
}) {
  const kairo = appearance.palette === "kairo";
  const navStyle: CSSProperties = { background: appearance.background };
  if (kairo) {
    navStyle.border = "1px solid var(--kairo-violet, #961aff)";
    navStyle.borderRadius = 29;
    navStyle.boxShadow = "inset 0 0 8px #961aff50, 0 0 10px #961aff8c, 0 5px 16px #000b";
  }
  return <nav aria-label="Navegación de la casa" className={`${preview ? "sticky bottom-0" : "fixed inset-x-0 bottom-0 w-full"} house-bottom-nav z-30 grid grid-cols-5 border-t border-white/10 px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] shadow-[0_-8px_30px_#00000030]`} style={navStyle}>{houseNav.map((item) => {
    const href = portalPath(item.href, account?.supportBase);
    const active = preview ? item.href === "/" : pathname === href || pathname === item.href;
    const iconStyle = active && kairo ? {
      border: "1px solid var(--kairo-violet, #961aff)",
      background: "#2a0b43",
      boxShadow: "inset 0 0 6px #961aff45, 0 0 8px #961aff7a",
    } : undefined;
    const content = <><span className={`flex size-7 items-center justify-center rounded-xl ${active ? "bg-white/[0.06]" : ""}`} style={iconStyle}><NavIcon href={item.icon} className="!size-5 [stroke-width:1.5]" /></span><span className="max-w-full truncate">{item.label}</span></>;
    const style = { color: active ? (kairo ? "#e3bdff" : palette.accent) : "var(--lobby-muted)" };
    const itemClass = "flex min-h-11 min-w-0 flex-col items-center justify-center gap-px rounded-lg text-[10px] leading-3 font-medium";
    return preview ? <span key={item.href} className={itemClass} style={style}>{content}</span> : <Link key={item.href} href={href} prefetch={!account?.supportBase} aria-current={active ? "page" : undefined} className={`${itemClass} transition hover:bg-white/5 focus-visible:outline focus-visible:outline-2`} style={style}>{content}</Link>;
  })}</nav>;
}

function HouseNavLive(props: Omit<Parameters<typeof HouseNav>[0], "pathname">) {
  return <HouseNav {...props} pathname={publicPath(usePathname() || "/")} />;
}

function ProfileCorner({ href, prefetch, preview, kairo }: {
  href: string;
  prefetch: boolean;
  preview: boolean;
  kairo: boolean;
}) {
  const mounted = useSyncExternalStore(() => () => undefined, () => true, () => false);
  const link = <Link href={href} prefetch={prefetch} aria-label="Perfil" title="Perfil"
    className={`house-profile grid size-9 place-items-center rounded-full border bg-black/70 text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 ${kairo ? "border-[#961aff] shadow-[0_0_12px_#961aff99]" : "border-white/30"} ${preview ? "absolute top-2 right-2 z-20" : "fixed top-[max(0.5rem,env(safe-area-inset-top))] right-[max(0.5rem,env(safe-area-inset-right))] z-40"}`}>
    <NavIcon href="/perfil" className="size-[18px]" />
  </Link>;
  if (preview) return link;
  return mounted ? createPortal(link, document.body) : null;
}

export function HouseFrame({ appearance, preview = false, loginBanner, children }: { appearance: Appearance; preview?: boolean; loginBanner?: LoginBanner | null; children: ReactNode }) {
  const account = usePlayerSession();
  const profileHref = portalPath("/cuenta", account?.supportBase);
  const chargeHref = portalPath("/cargar", account?.supportBase);
  const total = account?.balanceCents ?? 0;
  // A referral link (?ref=CODE) opens the sign-up form with the code filled in.
  const referralLink = useSyncExternalStore(() => () => undefined, () => new URLSearchParams(window.location.search).has("ref"), () => false);
  const [accessChoice, setAccessOpen] = useState<boolean | null>(null);
  const accessOpen = accessChoice ?? referralLink;
  const palette = palettes[appearance.palette];
  const kairoViolet = appearance.palette === "kairo" ? "#961aff" : undefined;
  const topbarStyle: CSSProperties | undefined = kairoViolet ? {
    position: preview ? "relative" : "sticky",
    top: preview ? undefined : 8,
    zIndex: preview ? 1 : 30,
    border: "1px solid var(--kairo-violet, #961aff)",
    borderRadius: 22,
    boxShadow: "0 0 10px #961aff55, 0 4px 12px #0008",
  } : undefined;
  const chargeStyle = kairoViolet ? {
    background: `linear-gradient(180deg, ${kairoViolet}, #620dc0)`,
    color: "#fff5ff",
  } : {
    background: "linear-gradient(180deg, #3dff86 0%, #00c853 46%, #067a34 100%)",
    color: "#000",
  };
  const rgb = appearance.background.slice(1).match(/.{2}/g)!.map((part) => parseInt(part, 16));
  const light = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 150;
  const emblem = { diamond: "◈", star: "✦", circle: "◎" }[appearance.emblem];

  return <div className={`casino-scenery min-h-dvh ${kairoViolet && !preview ? "overflow-clip" : "overflow-hidden"} ${preview ? `border border-white/10 ${appearance.rounded ? "rounded-2xl" : ""}` : "casino-lobby-public"} text-[color:var(--lobby-text)]`} data-casino-palette={appearance.palette} style={{ backgroundColor: appearance.background, "--casino-surface": appearance.background, "--casino-art": appearance.backgroundImage ? `url("${appearance.backgroundImage}")` : undefined, "--casino-background": appearance.backgroundImage ? `linear-gradient(#06101a${Math.round((appearance.backgroundOverlay ?? 75) * 2.55).toString(16).padStart(2, "0")}, #06101a${Math.round((appearance.backgroundOverlay ?? 75) * 2.55).toString(16).padStart(2, "0")}), url("${appearance.backgroundImage}")` : "none", "--casino-accent": palette.accent, "--kairo-violet": kairoViolet, "--lobby-text": light ? "#111827" : "#f1f5f9", "--lobby-muted": light ? "#374151" : "#cbd5e1" } as CSSProperties}>
    <div className={`house-topbar relative z-10 flex items-center justify-between ${kairoViolet
      ? `mx-auto mt-2 w-fit gap-1.5 py-0.5 pr-0.5 pl-2 ${account ? "max-w-[calc(100%-6.5rem)]" : "max-w-[calc(100%-1rem)]"}`
      : `gap-3 border-b border-white/10 py-1.5 ${account ? "pr-14 pl-4" : "px-4"}`}`} style={topbarStyle}>
      <div className="flex min-w-0 items-center gap-2">
        {appearance.logoImage
          ? <img src={appearance.logoImage} alt={appearance.brand || "Logo de la casa"} className={kairoViolet
            ? "h-7 w-[5.25rem] max-w-full object-contain object-left"
            : "h-10 w-[clamp(88px,30vw,190px)] max-w-full object-contain object-left sm:h-11 sm:w-[210px]"} />
          : <><span style={{ color: palette.accent }} className="text-2xl" aria-hidden="true">{emblem}</span><span className="truncate text-lg font-bold">{appearance.brand || "Tu casino"}</span></>}
      </div>
      {account?.verified && !preview ? <div className={`flex shrink-0 items-center ${kairoViolet
        ? "gap-1.5"
        : "gap-1.5 rounded-full border border-white/15 bg-black p-0.5 pl-2"}`}>
        <Link href={profileHref} prefetch={!account.supportBase} aria-label="Ver saldo"
          className={`flex items-center font-semibold text-white tabular-nums ${kairoViolet
            ? "min-h-9 gap-1 text-sm"
            : "gap-1.5 px-1 py-1 text-sm"}`}>
          <svg width={kairoViolet ? "18" : "22"} height={kairoViolet ? "18" : "22"} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ color: palette.accent }}>
            <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity=".15" stroke="currentColor" strokeWidth="1.5" />
            <path d="M14.5 8.5h-3.8a1.8 1.8 0 0 0 0 3.5h2.6a1.8 1.8 0 0 1 0 3.5h-3.8M12 6.5v11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <span className="whitespace-nowrap">{new Intl.NumberFormat("es-PY").format(total / 100)}</span>
        </Link>
        <Link href={chargeHref} prefetch={!account.supportBase}
          className={`house-charge relative overflow-hidden rounded-full text-[11px] font-semibold ${kairoViolet
            ? "inline-flex min-h-9 items-center px-2.5"
            : "px-2.5 py-1 sm:px-3"}`} style={chargeStyle}>
          <span className="load-chip-shine" aria-hidden="true" /><span className="relative z-10">Cargar</span>
        </Link>
      </div> : preview ? <span className="shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold" style={{ background: palette.accent, color: palette.ink }}>Ingresar</span>
        : account ? null
          : <button type="button" onClick={() => setAccessOpen(true)} className="shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold" style={{ background: palette.accent, color: palette.ink }}>Ingresar</button>}
    </div>
    {account ? <ProfileCorner href={profileHref} prefetch={!account.supportBase} preview={preview} kairo={Boolean(kairoViolet)} /> : null}
    {children}
    <Suspense fallback={<HouseNav appearance={appearance} preview={preview} palette={palette} account={account} pathname="" />}>
      <HouseNavLive appearance={appearance} preview={preview} palette={palette} account={account} />
    </Suspense>
    {!preview && !account && <PlayerAccess appearance={appearance} bannerImage={loginBanner} open={accessOpen} onClose={() => setAccessOpen(false)} />}
  </div>;
}

function subscribeToHost() {
  return () => {};
}

export function HouseFrameFromHost({ children }: { children?: ReactNode }) {
  const host = useSyncExternalStore(subscribeToHost, () => window.location.hostname, () => "kairobet.localhost");
  const slug = host.split(":")[0]?.split(".")[0]?.replace(/-admin$/, "") || "kairobet";
  return <HouseFrame appearance={defaultAppearance(slug)}>{children}</HouseFrame>;
}
