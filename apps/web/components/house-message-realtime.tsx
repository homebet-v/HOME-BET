"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { loadHouseMessageRealtimeSession } from "@/lib/house-message-actions";

export function useHouseMessageRealtime({ enabled, playerId, event = "message_created", onMessage, onConnectionChange }: {
  enabled: boolean;
  playerId?: string;
  event?: "message_created" | "deposit_credited";
  onMessage: () => void;
  onConnectionChange?: (connected: boolean) => void;
}) {
  const callback = useRef(onMessage);
  const connectionCallback = useRef(onConnectionChange);
  useEffect(() => { callback.current = onMessage; }, [onMessage]);
  useEffect(() => { connectionCallback.current = onConnectionChange; }, [onConnectionChange]);

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!enabled || !url || !key) return;

    let stopped = false;
    let cleanup: (() => void) | undefined;
    let pending: ReturnType<typeof setTimeout> | undefined;
    function notify() {
      if (stopped || pending !== undefined) return;
      pending = setTimeout(() => {
        pending = undefined;
        if (!stopped) callback.current();
      }, 200);
    }

    async function connect(endpoint: string, publicKey: string) {
      const [{ RealtimeClient }, initial] = await Promise.all([
        import("@supabase/realtime-js"), loadHouseMessageRealtimeSession(),
      ]);
      if (stopped || !initial) return;
      let session = initial;
      let connectedBefore = false;
      const socketUrl = new URL("/realtime/v1", endpoint);
      socketUrl.protocol = socketUrl.protocol === "https:" ? "wss:" : "ws:";
      const client = new RealtimeClient(socketUrl.href, {
        params: { apikey: publicKey },
        accessToken: async () => {
          if (stopped) return null;
          if (!session.expiresAt || session.expiresAt > Date.now() + 30_000) return session.token;
          const renewed = await loadHouseMessageRealtimeSession();
          if (stopped || !renewed || renewed.topic !== initial.topic) return null;
          session = renewed;
          return session.token;
        },
      });
      cleanup = () => { void client.removeAllChannels(); };
      await client.setAuth(initial.token);
      if (stopped) return;
      client.channel(initial.topic, { config: { private: true } })
        .on("broadcast", { event }, ({ payload }) => {
          if (payload?.senderId === initial.actorId || (playerId && payload?.playerId !== playerId)) return;
          notify();
        })
        .subscribe(status => {
          if (stopped) return;
          connectionCallback.current?.(status === "SUBSCRIBED");
          if (status !== "SUBSCRIBED") return;
          if (connectedBefore || event === "deposit_credited") notify();
          connectedBefore = true;
        });
    }

    void connect(url, key).catch(() => {
      cleanup?.();
    });
    return () => {
      stopped = true;
      connectionCallback.current?.(false);
      clearTimeout(pending);
      cleanup?.();
    };
  }, [enabled, event, playerId]);
}

export function RefreshHouseMessages({ playerId }: { playerId?: string }) {
  const router = useRouter();
  useHouseMessageRealtime({ enabled: true, playerId, onMessage: () => router.refresh() });
  return null;
}
