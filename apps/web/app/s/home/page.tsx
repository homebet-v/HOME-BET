import Link from "next/link";
import { Suspense } from "react";
import { DataSkeleton } from "@/components/data-skeleton";
import { NavIcon } from "@/components/nav-icon";
import { providers } from "@/lib/game-library";
import { homeCasinos, homeSession, publishedGames } from "@/lib/platform";

export const metadata = { title: "Resumen · Homebet" };

const shortcuts = [
  { href: "/dominios", label: "Dominios" },
  { href: "/juegos", label: "Taller de juegos" },
] as const;

async function HomeOverview() {
  const session = await homeSession();
  if (!session) return null;
  const [houses, games] = await Promise.all([homeCasinos(), publishedGames(session.auth)]);
  const cards = [
    { title: "Casinos activos", value: houses.filter((house) => house.status === "active").length, href: "/casas", color: "#a253ff" },
    { title: "Juegos publicados", value: games.length, href: "/catalogo", color: "#9296b9" },
    { title: "Proveedores", value: providers.length, href: "/proveedores", color: "#a253ff" },
    { title: "Movimientos de fichas", value: null, href: "/fichas", color: "#77a5d9" },
  ];

  return <section className="space-y-3 md:pl-[clamp(0px,calc(14vw_-_8.68rem),5rem)]" data-screen="home-resumen">
    <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <h1 className="text-[25px] leading-tight font-bold tracking-tight text-[#e4e0ee] after:mt-1.5 after:block after:h-[3px] after:w-14 after:rounded-full after:bg-linear-to-r after:from-[#a854ff] after:via-[#a854ff] after:to-[#48265e] md:mt-1.5">
        Centro de operaciones
      </h1>
      <Link href="/casas" className="inline-flex min-h-9 items-center rounded-xl bg-linear-to-br from-[#a45bff] to-[#8b43f7] px-4 text-sm font-semibold text-[#130927] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-400">Crear casa</Link>
    </header>
    <div className="grid gap-3 min-[480px]:grid-cols-2 min-[1150px]:grid-cols-4">
      {cards.map((card) => <Link key={card.href} href={card.href} className="flex min-h-[74px] items-center justify-between gap-3 rounded-2xl border border-[#2a273b] bg-linear-to-br from-[#22212f] to-[#1a1924] px-3.5 py-2.5 shadow-[inset_0_1px_0_#ded2ff08] hover:border-[#7446a9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400">
        <div className="self-start pt-0.5">
          <div className="text-xs font-medium text-[#d5d1e2]">{card.title}</div>
          {card.value !== null && <div className="mt-1 text-[25px] leading-none font-bold text-[#f4f1fa] tabular-nums">{card.value}</div>}
        </div>
        <span style={{ color: card.color }}><NavIcon href={card.href} className="size-7" /></span>
      </Link>)}
    </div>
    <nav aria-label="Accesos rápidos" className="grid max-w-[28rem] gap-2.5 pt-2 min-[420px]:grid-cols-2">
      {shortcuts.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          className="group flex min-h-13 items-center gap-2.5 rounded-xl border border-[#493362] bg-linear-to-br from-[#241c33] to-[#1c1828] px-2.5 py-2 text-sm font-medium text-[#eee6fa] transition-colors hover:border-[#a46bf4] hover:from-[#332346] hover:to-[#251c36] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400"
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#392653] text-[#cc9bff]">
            <NavIcon href={href} className="size-4" />
          </span>
          <span className="flex-1 leading-tight">{label}</span>
          <svg aria-hidden="true" className="mr-0.5 size-4 shrink-0 text-[#c597f6] motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 10h11m-4-4 4 4-4 4" />
          </svg>
        </Link>
      ))}
    </nav>
  </section>;
}

export default function HomeOverviewPage() {
  return <Suspense fallback={<DataSkeleton label="Cargando resumen" />}><HomeOverview /></Suspense>;
}
