"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function PlayerSupportExpiry({ expiresAt }: { expiresAt: string }) {
  const router = useRouter();
  useEffect(() => {
    const timeout = window.setTimeout(() => router.refresh(), Math.max(0, Date.parse(expiresAt) - Date.now() + 1000));
    return () => window.clearTimeout(timeout);
  }, [expiresAt, router]);
  return null;
}
