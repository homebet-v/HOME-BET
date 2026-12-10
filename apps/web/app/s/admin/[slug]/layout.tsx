import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { AdminShell } from "@/components/admin-shell";
import { PanelSkeleton } from "@/components/data-skeleton";
import { PlatformPanelLogin } from "@/components/platform-panel-login";
import { adminSession } from "@/lib/platform";

export const metadata: Metadata = { title: "Administración · Homebet" };

async function AuthorizedAdmin({ params, children }: { params: Promise<{ slug: string }>; children: ReactNode }) {
  const { slug } = await params;
  const authorized = await adminSession(slug);
  if (!authorized) return <PlatformPanelLogin title="Ingresar al panel de la casa" />;
  return <AdminShell name={authorized.casino.name} kairo={authorized.casino.slug === "kairobet"}>{children}</AdminShell>;
}

export default function AdminLayout({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  return <Suspense fallback={<PanelSkeleton tone="admin" />}><AuthorizedAdmin params={params}>{children}</AuthorizedAdmin></Suspense>;
}
