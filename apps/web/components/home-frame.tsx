"use client";

import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { HomeNav, HomeNavFallback } from "@/components/home-nav";
import styles from "./home-frame.module.css";

export function HomeFrame({ children, signOut }: { children: ReactNode; signOut: ReactNode }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 768px)");
    const close = () => { if (query.matches) drawer.current?.close(); };
    query.addEventListener("change", close);
    return () => query.removeEventListener("change", close);
  }, []);
  const brand = <div className="px-5 pt-6 pb-5">
    <p className="flex items-center gap-2 text-base font-bold tracking-tight text-[#f1eef7]">
      <span aria-hidden="true" className="grid size-[30px] place-items-center rounded-lg bg-linear-to-br from-[#a457ff] to-[#7431ec] text-white">H</span>
      <span>Homebet <span aria-hidden="true" className="text-violet-400">.</span></span>
    </p>
    <p className="mt-1.5 text-[11px] tracking-[0.09em] text-[#a5a0b9] uppercase">Panel padre</p>
  </div>;
  const navigation = <Suspense fallback={<HomeNavFallback />}><HomeNav /></Suspense>;
  return <div className={`${styles.frame} admin-panel flex flex-1 flex-col md:flex-row`}>
    <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-[#2c263b] bg-[#191823] px-4 py-3 md:hidden">
      <button ref={trigger} type="button" aria-label="Abrir menú de Home" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()} className="grid size-10 place-items-center rounded-lg border border-violet-300/25 text-violet-200 focus-visible:outline-2 focus-visible:outline-violet-400">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      </button>
      <p className="text-sm font-semibold">Homebet <span className="ml-2 text-[11px] font-normal text-[#a5a0b9]">Panel padre</span></p>
    </header>
    <aside className={`${styles.sidebar} sticky hidden w-[188px] shrink-0 flex-col md:flex`}>
      {brand}
      <div className="admin-scroll min-h-0 flex-1 overflow-y-auto">{navigation}</div>
    </aside>
    <dialog ref={drawer} aria-label="Menú de Home" onClose={() => trigger.current?.focus()} onClick={(event) => { if (event.target === event.currentTarget) drawer.current?.close(); }} className="fixed inset-0 m-0 h-dvh max-h-dvh w-full max-w-none border-0 bg-transparent p-0 text-[#f1eef7] backdrop:bg-black/60 backdrop:backdrop-blur-sm">
      <div className="flex h-full w-[min(280px,85vw)] flex-col border-r border-[#2c263b] bg-[#191823] shadow-2xl">
        <div className="flex items-center justify-between">
          {brand}
          <button type="button" aria-label="Cerrar menú" onClick={() => drawer.current?.close()} className="mr-3 grid size-10 place-items-center rounded-lg text-violet-200 focus-visible:outline-2 focus-visible:outline-violet-400">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </div>
        <div className="admin-scroll min-h-0 flex-1 overflow-y-auto" onClick={(event) => { if ((event.target as Element).closest("a")) drawer.current?.close(); }}>{navigation}</div>
      </div>
    </dialog>
    <main className="relative isolate flex min-w-0 flex-1 flex-col gap-3.5 px-4 py-6 lg:px-7">
      <div className={styles.art} aria-hidden="true">
        <span className={styles.upperRibbon} />
        <span className={styles.middleRibbon} />
        <span className={styles.lowerRibbon} />
      </div>
      <div className="flex justify-end">{signOut}</div>
      {children}
    </main>
  </div>;
}
