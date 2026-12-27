"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { loadHouseMessageRealtimeSession } from "@/lib/house-message-actions";

export type HouseRealtimeEvent = "message_created" | "deposit_credited" | "session_replaced";
type Listeners = Partial<Record<HouseRealtimeEvent, () => void>>;

// Broadcasts sent while the channel was not subscribed are lost. This says
// when each listener must check again on its own.
const catchUp: Record<HouseRealtimeEvent, "subscribe" | "reconnect" | "never"> = {
  message_created: "reconnect",
  deposit_credited: "subscribe",
  // The house page checks the session every time it renders.
  session_replaced: "never",
};

export function useHouseMessageRealtime({ enabled, playerId, on, onConnectionChange }: {
  enabled: boolean;
  playerId?: string;
  on: Listeners;
  onConnectionChange?: (connected: boolean) => void;
}) {
  const listeners = useRef(on);
  const connectionCallback = useRef(onConnectionChange);
  useEffect(() => { listeners.current = on; }, [on]);
  useEffect(() => { connectionCallback.current = onConnectionChange; }, [onConnectionChange]);
  const eventKey = (Object.keys(on) as HouseRealtimeEvent[]).sort().join(",");

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const events = eventKey ? eventKey.split(",") as HouseRealtimeEvent[] : [];
    if (!enabled || !url || !key || !events.length) return;

    let stopped = false;
    let cleanup: (() => void) | undefined;
    const pending = new Map<HouseRealtimeEvent, ReturnType<typeof setTimeout>>();
    function notify(event: HouseRealtimeEvent) {
      if (stopped || pending.has(event)) return;
      pending.set(event, setTimeout(() => {
        pending.delete(event);
        if (!stopped) listeners.current[event]?.();
      }, 200));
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
      const channel = client.channel(initial.topic, { config: { private: true } });
      for (const event of events) {
        channel.on("broadcast", { event }, ({ payload }) => {
          if (payload?.senderId === initial.actorId || (playerId && payload?.playerId !== playerId)) return;
          notify(event);
        });
      }
      channel.subscribe(status => {
        if (stopped) return;
        connectionCallback.current?.(status === "SUBSCRIBED");
        if (status !== "SUBSCRIBED") return;
        for (const event of events) {
          if (catchUp[event] === "subscribe" || (catchUp[event] === "reconnect" && connectedBefore)) notify(event);
        }
        connectedBefore = true;
      });
    }

    void connect(url, key).catch(() => {
      cleanup?.();
    });
    return () => {
      stopped = true;
      connectionCallback.current?.(false);
      for (const timer of pending.values()) clearTimeout(timer);
      cleanup?.();
    };
  }, [enabled, eventKey, playerId]);
}

export function RefreshHouseMessages({ playerId }: { playerId?: string }) {
  const router = useRouter();
  useHouseMessageRealtime({ enabled: true, playerId, on: { message_created: () => router.refresh() } });
  return null;
}
