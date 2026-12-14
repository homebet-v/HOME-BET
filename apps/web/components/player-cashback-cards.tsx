"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { NavIcon } from "@/components/nav-icon";
import { formatCashbackLocalDate, type AvailableCashback } from "@/lib/cashback";
import { claimPlayerCashback, loadAvailableCashback } from "@/lib/cashback-actions";
import { formatChips } from "@/lib/house-chips";

function periodKey(period: AvailableCashback) {
  return `${period.rule_id}/${period.period_start}`;
}

export function PlayerCashbackCards() {
  const router = useRouter();
  const [periods, setPeriods] = useState<AvailableCashback[]>([]);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const claimed = useRef(new Set<string>());
  const claiming = useRef(false);

  useEffect(() => {
    let active = true;
    let loading = false;
    async function refresh() {
      if (loading || document.visibilityState !== "visible") return;
      loading = true;
      try {
        const rows = await loadAvailableCashback();
        if (active) setPeriods(rows.filter((period) => !claimed.current.has(periodKey(period))));
      } catch {
        // The next check can recover from a temporary load failure.
      } finally {
        loading = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  useEffect(() => {
    if (!status?.ok) return;
    const timer = window.setTimeout(() => setStatus(null), 6000);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function claim(period: AvailableCashback) {
    if (claiming.current) return;
    claiming.current = true;
    const key = periodKey(period);
    setPendingKey(key);
    setStatus(null);
    try {
      const result = await claimPlayerCashback(period.rule_id, period.period_start);
      setStatus(result);
      if (result.ok) {
        claimed.current.add(key);
        setPeriods((rows) => rows.filter((row) => periodKey(row) !== key));
        router.refresh();
      }
    } catch {
      setStatus({ ok: false, message: "No pudimos confirmar el cashback. Volvé a intentar." });
    } finally {
      claiming.current = false;
      setPendingKey(null);
    }
  }

  if (!periods.length && !status) return null;
  return <section aria-label="Cashback" className="mx-auto grid max-w-4xl gap-2 px-4 pt-3">
    {periods.map((period) => <article key={periodKey(period)}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-400/50 bg-[#1d2247] p-4 text-white">
      <div className="min-w-0 space-y-1">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><NavIcon href="/cashback" />Cashback disponible</h2>
        <p className="text-xl font-bold wrap-anywhere tabular-nums">{formatChips(BigInt(period.amount_cents))} fichas</p>
        <p className="text-xs text-indigo-100">{formatCashbackLocalDate(period.period_start)} – {formatCashbackLocalDate(period.period_end)}</p>
      </div>
      <button type="button" onClick={() => void claim(period)} disabled={pendingKey !== null}
        className="min-h-11 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold enabled:hover:bg-indigo-800 disabled:opacity-60">
        {pendingKey === periodKey(period) ? "Reclamando…" : "Reclamar"}
      </button>
    </article>)}
    {status && <p role="status" className="rounded-lg bg-[#1d2247] p-3 text-sm text-white">{status.message}</p>}
  </section>;
}
