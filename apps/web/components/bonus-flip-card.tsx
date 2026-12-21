"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { BonusCardDesign, BonusCardDetails } from "@/lib/bonus-card";
import { BonusCardArtwork } from "./bonus-card-artwork";
import { BonusCardDetailsContent } from "./bonus-card-info";
import styles from "./bonus-card-artwork.module.css";

export function BonusFlipCard({ bonus, href }: {
  bonus: BonusCardDetails & { card: BonusCardDesign; imageUrl: string | null };
  href: string;
}) {
  const [flipped, setFlipped] = useState(false);
  const title = useId();
  const infoButton = useRef<HTMLButtonElement>(null);
  const returnButton = useRef<HTMLButtonElement>(null);
  const hasFlipped = useRef(false);

  useEffect(() => {
    if (hasFlipped.current) {
      (flipped ? returnButton.current : infoButton.current)?.focus({ preventScroll: true });
    }
  }, [flipped]);

  return <div className={styles.flipPerspective}>
    <div className={styles.flipCard} data-flipped={flipped}>
      <span className={styles.flipEdgeTop} aria-hidden="true" />
      <span className={styles.flipEdgeBottom} aria-hidden="true" />
      <div className={styles.flipFront} inert={flipped}>
        <BonusCardArtwork design={bonus.card} imageUrl={bonus.imageUrl} bonusName={bonus.name} href={href}
          info={<button type="button" ref={infoButton}
            aria-label={`Información de ${bonus.name}`} aria-expanded={flipped} aria-controls={`${title}-back`}
            onClick={() => { hasFlipped.current = true; setFlipped(true); }}
            className="absolute inset-0 rounded-[inherit] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white" />} />
      </div>
      <section id={`${title}-back`} aria-labelledby={title} inert={!flipped} className={styles.flipBack}
        onKeyDown={(event) => { if (event.key === "Escape") setFlipped(false); }}>
        <BonusCardDetailsContent bonus={bonus} titleId={title} compact
          closeRef={returnButton} onClose={() => setFlipped(false)} />
      </section>
    </div>
  </div>;
}
