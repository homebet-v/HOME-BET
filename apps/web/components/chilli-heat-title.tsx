"use client";

import { useEffect, useRef } from "react";

// The flame roots meet the C and T at roughly 8% from either edge of the artwork.
function drawFlame(ctx: CanvasRenderingContext2D, art: HTMLImageElement, right: boolean, time: number) {
  const { width, height } = ctx.canvas;
  const edge = Math.round(width * 0.12);
  const phase = right ? time * 6.9 + 2 : time * 7.8;
  const start = right ? width - edge : 0;
  ctx.clearRect(start, 0, edge, height);

  // Move thin strips in a rising wave. Narrow the moving region towards the base
  // so the pepper, the letters and the attachment points stay in place.
  for (let y = 0; y < height; y += 2) {
    const row = y / height;
    const tip = Math.max(0, 1 - row / 0.9);
    const reach = Math.round(width * (0.075 + (right ? 0.018 : 0.036) * Math.max(0, 1 - row / 0.45)));
    const wave = Math.sin(phase + row * 10) + 0.38 * Math.sin(phase * 1.65 + row * 18);
    const shift = width * 0.017 * tip * wave;
    const sourceX = right ? width - reach : 0;
    const destX = right ? sourceX : -shift;
    const h = Math.min(2, height - y);
    ctx.drawImage(art, sourceX, y, reach, h, destX, y, reach + shift, h);
    // Restore the stationary part of this row next to the wordmark.
    const fixedX = right ? start : reach;
    ctx.drawImage(art, fixedX, y, edge - reach, h, fixedX, y, edge - reach, h);
  }
}

export function ChilliHeatTitle({ art, name }: { art: string; name: string }) {
  const logo = useRef<HTMLImageElement>(null);
  const surface = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const img = logo.current;
    const canvas = surface.current;
    if (!img || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx || typeof IntersectionObserver === "undefined") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let frame = 0;
    let last = 0;

    const draw = (now: number) => {
      if (now - last >= 1000 / 24) {
        last = now;
        drawFlame(ctx, img, false, now / 1000);
        drawFlame(ctx, img, true, now / 1000);
      }
      frame = requestAnimationFrame(draw);
    };

    const sync = () => {
      cancelAnimationFrame(frame);
      canvas.hidden = !visible || document.hidden || reduced.matches || !img.naturalWidth;
      if (canvas.hidden) return;
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      ctx.drawImage(img, 0, 0);
      frame = requestAnimationFrame(draw);
    };

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(img);
    img.addEventListener("load", sync);
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      img.removeEventListener("load", sync);
      reduced.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [art]);

  return <h1 className="chilli-title">
    <img ref={logo} src={art} alt={name} />
    <canvas ref={surface} hidden aria-hidden="true" />
  </h1>;
}
