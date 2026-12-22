"use client";

import { useEffect, useState, type ReactNode, type RefObject } from "react";
import "./jokers-game-header.css";

export function JokersGameHeader({ player, balance, demo, onBack, children }: {
  player: RefObject<HTMLDivElement | null>;
  balance: string;
  demo: boolean;
  onBack?: () => void;
  children: ReactNode;
}) {
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState("");

  useEffect(() => {
    const sync = () => setFullscreen(Boolean(player.current && document.fullscreenElement === player.current));
    document.addEventListener("fullscreenchange", sync);
    sync();
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [player]);

  async function toggleFullscreen() {
    const element = player.current;
    if (!element) return;
    setFullscreenError("");
    try {
      if (document.fullscreenElement === element) await document.exitFullscreen();
      else await element.requestFullscreen();
    } catch {
      setFullscreenError("El navegador no pudo cambiar el modo de pantalla completa.");
    }
  }

  async function goBack() {
    if (fullscreen) await document.exitFullscreen().catch(() => {});
    onBack?.();
  }

  const fullscreenLabel = fullscreen ? "Salir de pantalla completa" : "Pantalla completa";

  return <header className="slot-theme-header jokers-game-header">
    <div className="jokers-game-island">
      {onBack && <button type="button" aria-label="Volver a la pantalla anterior" title="Volver" onClick={() => void goBack()}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M11 5l-7 7 7 7M4 12h16" />
        </svg>
      </button>}
      <img src="/images/kairobet/logo-falcon.webp?v=2" className="jokers-game-brand" alt="Khairobet" />
      <div className="jokers-game-balance">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity=".15" stroke="currentColor" strokeWidth="1.5" />
          <path d="M14.5 8.5h-3.8a1.8 1.8 0 0 0 0 3.5h2.6a1.8 1.8 0 0 1 0 3.5h-3.8M12 6.5v11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <div><span className="sr-only">Saldo </span>{demo && <small>Demo</small>}<strong>{balance}</strong></div>
      </div>
      <button type="button" aria-label={fullscreenLabel} title={fullscreenLabel} onClick={() => void toggleFullscreen()}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={fullscreen ? "M4 9h5V4m11 5h-5V4M4 15h5v5m11-5h-5v5" : "M9 4H4v5m11-5h5v5M9 20H4v-5m11 5h5v-5"} />
        </svg>
      </button>
      {children}
    </div>
    {fullscreenError && <span className="jokers-game-notice" role="status">{fullscreenError}</span>}
  </header>;
}
