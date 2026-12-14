"use client";

import { useEffect } from "react";
import { recordPlayerPresence } from "@/lib/player-presence-actions";

const localDay = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeZone: "America/Asuncion" });

export function PlayerPresence() {
  useEffect(() => {
    let recordedDay: string | null = null;
    let pending = false;

    async function record() {
      if (document.visibilityState !== "visible" || pending) return;
      const today = localDay.format(new Date());
      if (today === recordedDay) return;
      pending = true;
      try {
        if (await recordPlayerPresence()) recordedDay = today;
      } catch {
        // The next check can recover from a temporary failure.
      } finally {
        pending = false;
      }
    }
    void record();
    const timer = window.setInterval(record, 60_000);
    document.addEventListener("visibilitychange", record);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", record);
    };
  }, []);

  return null;
}
