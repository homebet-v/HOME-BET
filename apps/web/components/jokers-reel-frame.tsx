"use client";

import { useJokersFrame, visibleJokersFrame } from "@/lib/jokers-frame-settings";

export function JokersReelFrame() {
  const frame = visibleJokersFrame(useJokersFrame());
  if (!frame.image) return null;
  return <img
    className="jokers-reel-frame"
    alt=""
    aria-hidden="true"
    draggable={false}
    src={frame.image}
    style={{
      width: `${frame.width}%`,
      height: `${frame.height}%`,
      transform: `translate(-50%, -50%) scale(${frame.scale / 100})`,
    }}
  />;
}
