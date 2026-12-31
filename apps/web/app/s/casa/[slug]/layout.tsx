import Link from "next/link";
import { portalPath } from "@/lib/support-path";
import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { headers } from "next/headers";
import { GameAssetCache } from "@/components/game-asset-cache";
import { HouseFrame, HouseFrameFromHost } from "@/components/house-frame";
import { PlayerChatBubble } from "@/components/player-chat-bubble";
import { PlayerCashbackCards } from "@/components/player-cashback-cards";
import { PlayerDepositNotices } from "@/components/player-deposit-notices";
import { PlayerPresence } from "@/components/player-presence";
import { PlayerSessionReplaced } from "@/components/player-session-replaced";
import { PlayerSessionProvider } from "@/components/player-session";
import { PlayerSupportExpiry } from "@/components/player-support-expiry";
import { WelcomePopupDialog } from "@/components/welcome-popup";
import { nextWelcomePopup } from "@/lib/house-welcome-popups";
import { casinoBySlug, playerSessionReplaced } from "@/lib/platform";
import { portalAccount, portalPlayer } from "@/lib/player-support";
import { supportHeader } from "@/lib/support-path";
import { surfaceOrigin } from "@/lib/tenant";
import { defaultAppearance } from "@/lib/appearance";
import { houseLoginBanner } from "@/lib/house-lobby-banners";
import { MissingHouse } from "@/components/missing-house";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const name = (await casinoBySlug(slug))?.name ?? "Casino";
  return {
    title: { absolute: name },
    description: `${name}. La casa de juegos.`,
  };
}

async function CasaFrame({ params, children }: { params: Promise<{ slug: string }>; children: ReactNode }) {
  const { slug } = await params;
  const [house, player, request] = await Promise.all([casinoBySlug(slug), portalPlayer(slug), headers()]);
  if (!house) return <MissingHouse slug={slug} />;
  if (house.status !== "active") return <p className="p-6">Esta casa está suspendida.</p>;
  const adminUrl = `${surfaceOrigin("admin", slug, process.env.NEXT_PUBLIC_ROOT_DOMAIN)}/jugadores`;
  if (request.has(supportHeader) && !player?.base) return <section className="space-y-3 p-6">
    <h1 className="text-xl font-semibold">Acceso de soporte vencido</h1>
    <a className="text-sky-300 underline" href={adminUrl}>Volver al panel</a>
  </section>;
  const sessionReplaced = !player && !request.has(supportHeader) && await playerSessionReplaced(slug);
  const content = <Suspense fallback={<HouseFrameFromHost />}>
    <CasaContent house={house} player={player} account={portalAccount(slug)} sessionReplaced={sessionReplaced}>{children}</CasaContent>
  </Suspense>;
  const popup = player && !player.base && player.session.auth !== "service"
    ? await nextWelcomePopup(house.id, player.session.auth).catch(() => null)
    : null;
  return popup
    ? <WelcomePopupDialog key={popup.version} imageUrl={popup.imageUrl} alt={popup.alt} popup={popup}>{content}</WelcomePopupDialog>
    : content;
}

async function CasaContent({ house, player, account: accountPromise, sessionReplaced, children }: {
  house: NonNullable<Awaited<ReturnType<typeof casinoBySlug>>>;
  player: Awaited<ReturnType<typeof portalPlayer>>;
  account: ReturnType<typeof portalAccount>;
  sessionReplaced: boolean;
  children: ReactNode;
}) {
  const [account, loginBanner] = await Promise.all([accountPromise, player ? null : houseLoginBanner(house.id, "service").catch(() => null)]);
  const appearance = defaultAppearance(house.name);
  const support = player?.base;
  return (
    <PlayerSessionProvider key={support || house.slug} account={player ? { displayName: player.session.profile.display_name, identityNumber: player.session.profile.identity_number, balanceCents: account?.balanceCents ?? null, verified: Boolean(account), supportBase: support } : null}>
      {!support && <GameAssetCache />}
      {sessionReplaced && <PlayerSessionReplaced />}
      {player && !support && <PlayerDepositNotices key={`deposit-notices-${player.session.profile.id}`} />}
      {player && !support && <PlayerPresence key={`presence-${player.session.profile.id}`} />}
      <HouseFrame appearance={appearance} loginBanner={loginBanner}>
        {support && "expiresAt" in player && <aside className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-400 bg-amber-100 px-4 py-2 text-sm text-amber-950">
          <PlayerSupportExpiry expiresAt={player.expiresAt} />
          <p><strong>Modo soporte</strong> · {player.session.profile.display_name || "Jugador"} · Solo lectura</p>
          <form action={`${support}/salir`} method="post">
            <button type="submit" className="rounded-lg bg-amber-950 px-3 py-2 text-xs font-semibold text-white">Salir de la vista</button>
          </form>
        </aside>}
        <main className="min-w-0 pb-24">
          {account && !support && <PlayerCashbackCards key={account.session.profile.id} />}
          {children}
          <footer className="px-4 pt-8 pb-2 text-center text-xs text-[color:var(--lobby-muted)]">
            <Link href={portalPath("/terminos", support)} className="inline-flex min-h-11 items-center underline underline-offset-4">Términos y condiciones</Link>
            <p>Simulador de juegos · Solo entretenimiento</p>
            <p className="mt-2 inline-flex items-center gap-2"><span className="inline-flex size-7 items-center justify-center rounded-full border-2 border-current text-[10px] font-bold" aria-hidden="true">+18</span>Solo para mayores de 18 años</p>
          </footer>
        </main>
        {!support && <PlayerChatBubble key={player?.session.profile.id ?? "guest"} houseName={house.name} slug={house.slug} />}
      </HouseFrame>
    </PlayerSessionProvider>
  );
}
export default function CasaLayout({ params, children }: { params: Promise<{ slug: string }>; children: ReactNode }) {
  return <Suspense fallback={<div aria-busy="true" className="min-h-dvh bg-[#0b0d16]" />}><CasaFrame params={params}>{children}</CasaFrame></Suspense>;
}
