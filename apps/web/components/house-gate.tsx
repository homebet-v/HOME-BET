import { Suspense, type ReactNode } from "react";
import { DataSkeleton } from "@/components/data-skeleton";
import { notFound } from "next/navigation";
import { adminSession, operationsSession } from "@/lib/platform";

export async function adminPageSession(slug: string) {
  const account = await adminSession(slug);
  if (!account && (await operationsSession(slug))?.cashier) notFound();
  return account;
}

async function ReadSlug({
  params,
  children,
}: {
  params: Promise<{ slug: string }>;
  children: (slug: string) => ReactNode | Promise<ReactNode>;
}) {
  const { slug } = await params;
  return children(slug);
}

export function HouseGate({
  params,
  children,
  fallback = <DataSkeleton tone="admin" />,
}: {
  params: Promise<{ slug: string }>;
  children: (slug: string) => ReactNode | Promise<ReactNode>;
  fallback?: ReactNode;
}) {
  return (
    <Suspense fallback={fallback}>
      <ReadSlug params={params}>{children}</ReadSlug>
    </Suspense>
  );
}
