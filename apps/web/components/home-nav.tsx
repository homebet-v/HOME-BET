"use client";

import Link from "next/link";
import { NavIcon } from "@/components/nav-icon";
import { usePathname } from "next/navigation";
import { homeSections } from "@/lib/nav";
import { publicPath } from "@/lib/public-path";

function isCurrent(path: string, href: string): boolean {
  if (href === "/") return path === "/";
  return path === href || path.startsWith(`${href}/`);
}

function HomeNavigation({ path }: { path?: string }) {
  return (
    <nav aria-label="Fábrica" className="flex flex-col gap-6 px-3 pb-4">
      {homeSections.map((section) => (
        <div key={section.label ?? "resumen"} className="flex flex-col">
          {section.label ? (
            <p className="px-3 pb-2 text-[11px] tracking-[0.09em] text-[#a5a0b9] uppercase">
              {section.label}
            </p>
          ) : null}
          {section.items.map((item) => {
            const active = path !== undefined && isCurrent(path, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-9 items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                  active
                    ? "border-violet-500/15 border-l-violet-400 bg-linear-to-r from-[#392855] to-[#28213e] text-[#f5efff] shadow-[inset_2px_0_8px_#9144ff45]"
                    : "border-transparent text-[#d5d0e1] hover:bg-violet-400/10 hover:text-white"
                }`}
              >
                <NavIcon href={item.href} className="size-4" />{item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export function HomeNav() {
  return <HomeNavigation path={publicPath(usePathname() || "/")} />;
}

export function HomeNavFallback() {
  return <HomeNavigation />;
}
