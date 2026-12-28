import Link from "next/link";
import { EngineStudio } from "@/components/engine-studio";
import { RouletteStudio } from "@/components/roulette-studio";
import { SlotDemoLauncher } from "@/components/slot-demo-launcher";
import { TallerLibrary } from "@/components/taller-library";
import { homeSession } from "@/lib/platform";
import { tallerStates } from "@/lib/taller-data";
import { tallerGame } from "@/lib/taller-library";

export const metadata = { title: "Taller · Homebet" };

type Query = { demo?: string | string[]; tipo?: string | string[] };

export default async function WorkshopPage({ searchParams }: { searchParams: Promise<Query> }) {
  const [session, query] = await Promise.all([homeSession(), searchParams]);
  if (!session) return null;
  // The mobile preview opens a demo full screen through ?demo=<slug>.
  const demo = typeof query.demo === "string" ? tallerGame(query.demo) : undefined;
  const tab = query.tipo === "ruletas" || query.tipo === "otros" ? query.tipo : "slots";
  const states = await tallerStates(session.auth);
  return <div className="flex flex-col gap-6" data-screen="home-juegos">
    {demo && <SlotDemoLauncher key={demo.slug} game={demo} autoOpen hideTrigger />}
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex max-w-3xl flex-col gap-1.5">
        <h1 className="text-3xl font-bold">Taller</h1>
        <p className="text-sm leading-6 text-[#b9b3c9]">Todos los juegos en un solo lugar. Buscá o filtrá, y abrí la ficha del juego para probarlo, ajustar sus probabilidades, su apariencia y su sonido.</p>
      </div>
      <Link href="/juegos/movil" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#3a3350] px-4 text-sm text-[#e7defa] hover:bg-white/5">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>
        Vista móvil
      </Link>
    </header>
    <TallerLibrary states={states} initialTab={tab} roulette={<RouletteStudio />} others={<EngineStudio />} />
  </div>;
}
