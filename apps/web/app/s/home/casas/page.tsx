import Link from "next/link";
import { Suspense } from "react";
import { DataSkeleton } from "@/components/data-skeleton";
import { HomeCasinoList } from "@/components/home-casino-list";
import { homeCasinoRows } from "@/lib/home-casinos";
import { homeSession } from "@/lib/platform";

export const metadata = { title: "Casinos · Homebet" };

async function Houses() {
  const session = await homeSession();
  if (!session) return null;
  return <HomeCasinoList rows={await homeCasinoRows(session.auth)} />;
}

export default function HousesPage() {
  return <div className="flex flex-col gap-5" data-screen="home-casinos">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex max-w-3xl flex-col gap-1.5">
        <h1 className="text-3xl font-bold">Casinos</h1>
        <p className="text-sm leading-6 text-[#b9b3c9]">Cada casa con su estado, sus dominios y sus fichas en una fila. Abrí la ficha para asignar fichas, sumar administradores o suspenderla.</p>
      </div>
      <Link href="/casas/nueva" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#7431ec] px-4 text-sm font-semibold text-white hover:bg-[#6526d6]">
        <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
        Crear casino
      </Link>
    </header>
    <Suspense fallback={<DataSkeleton label="Cargando casinos" />}><Houses /></Suspense>
  </div>;
}
