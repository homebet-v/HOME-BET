"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatChips } from "@/lib/house-chips";
import { loadPlayerDepositNotices, markPlayerDepositNoticeSeen } from "@/lib/player-deposit-notice-actions";
import { useHouseMessageRealtime } from "./house-message-realtime";

type Notice = Awaited<ReturnType<typeof loadPlayerDepositNotices>>[number];
const displayTime = 6000;
const fallbackInterval = 15000;
const reconciliationInterval = 60000;

export function PlayerDepositNotices() {
  const router = useRouter();
  const [queue, setQueue] = useState<Notice[]>([]);
  const [visible, setVisible] = useState(false);
  const known = useRef(new Set<string>());
  const pending = useRef(false);
  const queued = useRef(false);
  const connected = useRef(false);
  const lastChecked = useRef(0);
  const notice = queue[0];

  const sync = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    if (pending.current) {
      queued.current = true;
      return;
    }
    pending.current = true;
    try {
      do {
        queued.current = false;
        const rows = await loadPlayerDepositNotices();
        lastChecked.current = Date.now();
        const incoming = rows.filter((row) => !known.current.has(row.id));
        if (incoming.length) {
          for (const row of incoming) known.current.add(row.id);
          setQueue((current) => [...current, ...incoming]);
          router.refresh();
        }
      } while (queued.current && document.visibilityState === "visible");
    } catch {
      // The next refresh or reconnect can recover a committed notice.
    } finally {
      pending.current = false;
    }
  }, [router]);

  // This is the player's always-open channel, so it also carries the notice
  // that the account was opened on another device: the house page shows it.
  useHouseMessageRealtime({
    enabled: true,
    on: { deposit_credited: sync, session_replaced: () => router.refresh() },
    onConnectionChange: (online) => { connected.current = online; },
  });

  useEffect(() => {
    function checkVisibility() {
      const active = document.visibilityState === "visible";
      setVisible(active);
      if (active) void sync();
    }
    checkVisibility();
    document.addEventListener("visibilitychange", checkVisibility);
    const interval = window.setInterval(() => {
      if (!connected.current || Date.now() - lastChecked.current >= reconciliationInterval) void sync();
    }, fallbackInterval);
    return () => {
      document.removeEventListener("visibilitychange", checkVisibility);
      window.clearInterval(interval);
    };
  }, [sync]);

  const dismiss = useCallback((id: string) => {
    setQueue((current) => current.filter((item) => item.id !== id));
    void markPlayerDepositNoticeSeen(id).then(() => sync()).catch(() => {});
  }, [sync]);

  useEffect(() => {
    if (!notice || !visible) return;
    const timeout = window.setTimeout(() => dismiss(notice.id), displayTime);
    return () => window.clearTimeout(timeout);
  }, [dismiss, notice, visible]);

  if (!notice) return null;
  return (
    <div className="fixed inset-x-3 top-[calc(max(0.75rem,env(safe-area-inset-top))+3rem)] z-50 mx-auto flex max-w-sm items-center gap-3 rounded-2xl border border-emerald-300/35 bg-[#142820] p-3 text-white shadow-xl sm:mr-4">
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-400/15 text-xl font-semibold text-emerald-200">✓</span>
      <div role="status" aria-atomic="true" className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-emerald-100">Carga acreditada</p>
        <p className="text-base font-bold wrap-break-word tabular-nums">+{formatChips(notice.player_notice_amount_cents)} fichas</p>
      </div>
      <button type="button" aria-label="Cerrar aviso de carga" onClick={() => dismiss(notice.id)}
        className="grid size-11 shrink-0 place-items-center rounded-lg text-xl text-emerald-100 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-emerald-300">
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
