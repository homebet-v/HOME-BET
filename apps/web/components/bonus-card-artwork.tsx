import Link from "next/link";
import Image from "next/image";
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { bonusButtonFontSize, type BonusCardDesign } from "@/lib/bonus-card";
import styles from "./bonus-card-artwork.module.css";

type ArtworkProps = { design: BonusCardDesign; imageUrl: string | null; bonusName: string } & (
  { href: string; info: ReactNode; canvasRef?: never; dragProps?: never; dragging?: never } |
  {
    href?: never;
    info?: ReactNode;
    canvasRef: Ref<HTMLDivElement>;
    dragProps: Pick<ButtonHTMLAttributes<HTMLButtonElement>, "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel" | "onLostPointerCapture">;
    dragging: boolean;
  }
);

export function BonusCardArtwork({ design, imageUrl, bonusName, href, info, canvasRef, dragProps, dragging }: ArtworkProps) {
  const animation = dragging || design.animation === "none" ? "" : styles[design.animation];
  const buttonClass = `${styles.button} ${animation} relative flex size-full items-center justify-center rounded-lg px-1 text-center leading-tight font-black shadow-md focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white`;
  const buttonStyle = { color: design.textColor, backgroundColor: design.buttonColor, fontSize: bonusButtonFontSize(design.fontSize) };
  const label = <span className={design.goldText ? styles.goldText : undefined}>Adquirir bono</span>;
  return <div ref={canvasRef} className="relative aspect-[400/207] overflow-hidden"
    style={{ backgroundColor: design.cardColor }}>
    {imageUrl && <Image src={imageUrl} alt="" fill unoptimized className="pointer-events-none object-contain" draggable={false} referrerPolicy="no-referrer" />}
    <div className="absolute" style={{
      left: `${(100 - design.width) * design.x / 100}%`,
      top: `calc(${design.y}% - ${design.height * design.y / 100}px)`,
      width: `${design.width}%`,
      height: design.height,
    }}>
      {href ? <Link href={href} aria-label={`Adquirir bono ${bonusName}`} className={buttonClass} style={buttonStyle}>{label}</Link>
        : <button type="button" {...dragProps} aria-label="Adquirir bono, arrastrar para ubicar" style={buttonStyle}
          className={`${buttonClass} touch-none cursor-grab select-none active:cursor-grabbing`}>{label}</button>}
    </div>
    <div className={`${styles.infoCorner} absolute top-2 right-2 z-10 grid size-9 place-items-center rounded-[15px] ${info ? "" : "pointer-events-none"}`}>
      <span aria-hidden="true" className={styles.infoGlyph}>i</span>
      {info}
    </div>
  </div>;
}
