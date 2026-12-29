import { useCallback, useSyncExternalStore } from "react";

/** How long a cover keeps its play button open when the player does not use it. */
export const coverRevealMs = 15_000;

// One cover open on the whole page: opening another closes the previous one,
// across "Juegos nuevos", "Destacados" and the games page alike.
let active: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: string | null) {
  active = next;
  clearTimeout(timer);
  if (next) timer = setTimeout(expire, coverRevealMs);
  listeners.forEach(listener => listener());
}

function expire() {
  // A game opened from this cover lives in a dialog inside it: never close the cover under it.
  if (document.querySelector("dialog[open]")) {
    timer = setTimeout(expire, coverRevealMs);
    return;
  }
  set(null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The open cover's id, and a toggle for a cover by id. */
export function useActiveCover() {
  const current = useSyncExternalStore(subscribe, () => active, () => null);
  const toggle = useCallback((id: string) => set(active === id ? null : id), []);
  return [current, toggle] as const;
}
