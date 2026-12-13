import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { AdminShell } from "@/components/admin-shell";
import { PanelSkeleton } from "@/components/data-skeleton";
import { PlatformPanelLogin } from "@/components/platform-panel-login";
import { SignOut } from "@/components/platform-login";
import { cashierModes } from "@/lib/cashiers";
import { adminSession, cashierSession, operationsSession } from "@/lib/platform";

export const metadata: Metadata = { title: "Administración · Homebet" };

async function AuthorizedAdmin({ params, children }: { params: Promise<{ slug: string }>; children: ReactNode }) {
  const { slug } = await params;
  const authorized = await adminSession(slug);
  if (authorized) return <AdminShell name={authorized.casino.name} kairo={authorized.casino.slug === "kairobet"}>{children}</AdminShell>;
  const account = await cashierSession(slug);
  if (!account) return <PlatformPanelLogin title="Ingresar al panel de la casa" />;
  const { cashier, casino } = account;
  if ((await operationsSession(slug))?.cashier) {
    return <AdminShell name={casino.name} kairo={casino.slug === "kairobet"} cashier>{children}</AdminShell>;
  }
  const mode = cashierModes[cashier.mode];
  return <main className="admin-panel mx-auto grid w-full max-w-3xl gap-4 p-4 sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm text-slate-300">{casino.name} · {mode.label}</p>
        <h1 className="text-2xl font-bold wrap-break-word">{cashier.name}</h1>
      </div>
      <SignOut />
    </header>
    <section className="house-admin-card space-y-3 rounded-xl border border-white/10 bg-[#142440] p-4">
      <h2 className="font-semibold">Mi cuenta de cajero</h2>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-slate-400">Correo de acceso</dt><dd className="wrap-break-word">{cashier.email}</dd></div>
        {mode.limit && <div><dt className="text-slate-400">{mode.limit}</dt><dd>{cashier.chip_limit === null ? "Sin configurar" : new Intl.NumberFormat("es-PY").format(cashier.chip_limit) + " fichas"}</dd></div>}
      </dl>
    </section>
  </main>;
}

export default function AdminLayout({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  return <Suspense fallback={<PanelSkeleton tone="admin" />}><AuthorizedAdmin params={params}>{children}</AuthorizedAdmin></Suspense>;
}
