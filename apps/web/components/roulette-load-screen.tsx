"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { preloadGameImage } from "@/lib/preload-game-image";
import type { RouletteTheme } from "@homebet/proveedores/roulette-catalog";

type Player = typeof import("@homebet/proveedores/roulette-player").default;
function rouletteImages(theme: RouletteTheme) {
  const prismRoot = "/images/roulette/prism-roulette";
  const finish = theme.voltFinish;
  const multiplierRoot = finish?.rewardArt ? theme.artRoot : prismRoot;
  const controls = theme.variant === "prism"
    ? [
      `${theme.artRoot}/${finish?.centerImage ?? "center-crystal.webp"}`,
      ...(finish?.chassisImage ? [`${theme.artRoot}/${finish.chassisImage}`] : []),
      "/images/slots/controls/frost/spin.webp",
      "/images/slots/controls/frost/button.webp",
      ...(!finish ? [`${prismRoot}/wordmark.webp`] : []),
      ...["counter-balance-chips", "counter-prize-chips"].map((name) => `${prismRoot}/${name}.webp`),
      ...(finish?.rewardArt === "volcanic"
        ? ["action-side-volcanic", "action-spin-volcanic", "prize-volcanic"].map((name) => `${theme.artRoot}/${name}.webp`)
        : ["action-side", "action-spin", "prize-card"].map((name) => `${prismRoot}/${name}.webp`)),
      ...([50, 100, 250] as const).map((amount) =>
        `${multiplierRoot}/${finish?.multiplierImages?.[amount] ?? `multiplier-${amount}.webp`}`),
    ]
    : ["spin", "undo", "repeat", "chip-0", "chip-1", "chip-2", "chip-3"]
      .map((name) => `${theme.artRoot}/${name}-v2.webp`);
  return [...new Set([theme.scene, "/images/roulette/european-pockets-v1.webp", ...controls])];
}

export function RouletteLoadScreen({ theme, waitingForBalance, ...props }: ComponentProps<Player> & { theme: RouletteTheme; waitingForBalance?: boolean }) {
  const [PlayerComponent, setPlayer] = useState<Player | null>(null);
  const [percent, setPercent] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const images = rouletteImages(theme);
    let completed = 0;
    let index = 0;
    const advance = () => {
      completed++;
      if (active) setPercent(Math.round(100 * completed / (images.length + 1)));
    };
    async function worker() {
      while (active && index < images.length) {
        await preloadGameImage(images[index++]);
        advance();
      }
    }
    const engine = import("@homebet/proveedores/roulette-player").then(module => { advance(); return module.default; });
    Promise.all([engine, ...Array.from({ length: 4 }, worker)] as const).then(([component]) => {
      if (active) setPlayer(() => component);
    }).catch(() => {
      if (active) setFailed(true);
      active = false;
    });
    return () => { active = false; };
  }, [theme, attempt]);
  if (PlayerComponent && !waitingForBalance) return <PlayerComponent theme={theme} {...props} />;
  return <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-8 text-center text-white">
    <h2 className="text-xl font-bold">{theme.name}</h2>
    {failed ? <><p role="alert">La descarga se interrumpió.</p><button onClick={() => { setFailed(false); setPercent(0); setAttempt(n => n + 1); }}>Reintentar</button></> :
      <><progress aria-label="Carga de la ruleta" className="h-2 w-full max-w-xs" style={{ accentColor: theme.accent }} value={percent} max={100}/>
      <p role="status">{percent === 100 && waitingForBalance ? "Cargando tu saldo…" : `Preparando la ruleta · ${percent}%`}</p></>}
    <button onClick={props.onExit} className="px-4 py-2">Salir</button>
  </div>;
}
