"use client";

import { useSyncExternalStore } from "react";

export type JokersFrame = {
  image: string;
  scale: number;
  width: number;
  height: number;
};

export const defaultJokersFrame: JokersFrame = { image: "", scale: 100, width: 100, height: 100 };
export const publishedJokersFrame: JokersFrame = {
  image: "/images/slots/bufon-de-onix/reel-frame.webp",
  scale: 112,
  width: 93,
  height: 102,
};

export function visibleJokersFrame(stored: JokersFrame): JokersFrame {
  return stored.image ? stored : publishedJokersFrame;
}
const key = "homebet.jokers-frame.v1";
const maxImageChars = 1_400_000;
const imagePattern = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

let snapshot = defaultJokersFrame;
let lastRaw: string | null = null;
let storageAvailable = true;
const listeners = new Set<() => void>();

export function frameImageUrl(value: unknown) {
  if (typeof value !== "string" || !value || value.length > maxImageChars || !imagePattern.test(value)) return "";
  return value;
}

function clampPercent(value: unknown, min: number, max: number, fallback: number) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

export function parseJokersFrame(raw: string): JokersFrame {
  if (!raw) return defaultJokersFrame;
  try {
    const data = JSON.parse(raw) as Partial<JokersFrame>;
    return {
      image: frameImageUrl(data.image),
      scale: clampPercent(data.scale, 40, 200, defaultJokersFrame.scale),
      width: clampPercent(data.width, 40, 240, defaultJokersFrame.width),
      height: clampPercent(data.height, 40, 240, defaultJokersFrame.height),
    };
  } catch {
    return defaultJokersFrame;
  }
}

function read() {
  if (!storageAvailable || typeof localStorage === "undefined") return snapshot;
  try {
    const raw = localStorage.getItem(key) ?? "";
    if (raw !== lastRaw) {
      lastRaw = raw;
      snapshot = parseJokersFrame(raw);
    }
  } catch {
    storageAvailable = false;
  }
  return snapshot;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) listener();
  };
  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

export function useJokersFrame() {
  return useSyncExternalStore(subscribe, read, () => defaultJokersFrame);
}

export function updateJokersFrame(patch: Partial<JokersFrame>) {
  const current = read();
  if (patch.image !== undefined && patch.image !== "" && frameImageUrl(patch.image) !== patch.image) {
    return "Esa imagen no se puede usar. Tiene que ser PNG, JPEG o WEBP.";
  }
  const next = parseJokersFrame(JSON.stringify({
    image: patch.image === undefined ? current.image : patch.image,
    scale: patch.scale ?? current.scale,
    width: patch.width ?? current.width,
    height: patch.height ?? current.height,
  }));
  const raw = JSON.stringify(next);
  if (typeof localStorage === "undefined") return "Este navegador no puede guardar el marco.";
  try {
    localStorage.setItem(key, raw);
  } catch {
    return "La imagen es demasiado pesada para este navegador.";
  }
  snapshot = next;
  lastRaw = raw;
  storageAvailable = true;
  listeners.forEach((listener) => listener());
  return null;
}
