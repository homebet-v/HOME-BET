"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { LoginBanner } from "@/lib/appearance";
import flipStyles from "./bonus-card-artwork.module.css";
import styles from "./login-banner-card.module.css";

const defaultInfo = "Ingresá con tu CI para acceder a tu cuenta. Si todavía no tenés una cuenta, seleccioná Registrarse.";

export function LoginBannerCard({ banner, reserveCloseButton = false }: { banner: LoginBanner; reserveCloseButton?: boolean }) {
  const [flipped, setFlipped] = useState(false);
  const title = useId();
  const infoButton = useRef<HTMLButtonElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const interacted = useRef(false);

  useEffect(() => {
    if (interacted.current) (flipped ? backButton.current : infoButton.current)?.focus({ preventScroll: true });
  }, [flipped]);

  return <div className={`${flipStyles.flipPerspective}${reserveCloseButton ? ` ${styles.withCloseButton}` : ""}`}>
    <div className={flipStyles.flipCard} data-flipped={flipped}>
      <span className={flipStyles.flipEdgeTop} aria-hidden="true" />
      <span className={flipStyles.flipEdgeBottom} aria-hidden="true" />
      <div className={`${flipStyles.flipFront} ${styles.front}`} inert={flipped}>
        <img src={banner.image} alt="Banner de ingreso y registro" />
        <button type="button" ref={infoButton} className={styles.info} aria-label="Información del banner"
          aria-expanded={flipped} aria-controls={`${title}-back`}
          onClick={() => { interacted.current = true; setFlipped(true); }}><span className={styles.infoGlyph} aria-hidden="true" /></button>
      </div>
      <section id={`${title}-back`} aria-labelledby={title} inert={!flipped}
        className={`${flipStyles.flipBack} ${styles.back}`}
        onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); event.preventDefault(); setFlipped(false); } }}>
        <header>
          <h2 id={title}>Información</h2>
          <button type="button" ref={backButton} className={styles.return} aria-label="Volver a la imagen" onClick={() => setFlipped(false)}>↶</button>
        </header>
        <p tabIndex={0}>{banner.info.trim() || defaultInfo}</p>
      </section>
    </div>
  </div>;
}
