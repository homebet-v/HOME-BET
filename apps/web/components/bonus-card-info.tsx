"use client";

import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type Ref } from "react";
import { NavIcon } from "@/components/nav-icon";
import type { BonusCardDetails } from "@/lib/bonus-card";
import { formatChips } from "@/lib/house-chips";
import styles from "./bonus-card-artwork.module.css";

const percentage = new Intl.NumberFormat("es-PY", { style: "percent", maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion" });
const accent = "var(--casino-accent, #f2c66c)";

export function BonusCardInfo({ bonus, dragProps }: {
  bonus: BonusCardDetails;
  dragProps?: Pick<ButtonHTMLAttributes<HTMLButtonElement>, "onPointerDown" | "onPointerMove" | "onPointerUp"
    | "onPointerCancel" | "onLostPointerCapture" | "onClickCapture">;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" aria-label={`Información de ${bonus.name}`} aria-haspopup="dialog"
      {...dragProps}
      onClick={(event) => { if (!event.defaultPrevented) dialog.current?.showModal(); }}
      className={`absolute inset-0 rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${dragProps ? "touch-none cursor-grab active:cursor-grabbing" : ""}`} />
    <dialog ref={dialog} aria-labelledby={title}
      className="fixed inset-0 m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-2xl border bg-[#10101c] p-0 text-white shadow-2xl backdrop:bg-black/75"
      style={{ borderColor: `color-mix(in srgb, ${accent} 42%, #21172e)` }}>
      <BonusCardDetailsContent bonus={bonus} titleId={title} onClose={() => dialog.current?.close()} />
    </dialog>
  </>;
}

export function BonusCardDetailsContent({ bonus, titleId, onClose, closeRef, compact = false }: {
  bonus: BonusCardDetails;
  titleId: string;
  onClose: () => void;
  closeRef?: Ref<HTMLButtonElement>;
  compact?: boolean;
}) {
  const details = [
    { label: "Carga mínima", value: `${formatChips(bonus.minimumCents)} fichas` },
    ...(bonus.maximumCents === null ? [] : [{ label: "Carga máxima", value: `${formatChips(bonus.maximumCents)} fichas` }]),
    { label: "Tope del bono", value: `${formatChips(bonus.capCents)} fichas` },
    ...(bonus.endsAt ? [{ label: "Vence", value: date.format(new Date(bonus.endsAt)), dateTime: bonus.endsAt }] : []),
  ];
  const reward = bonus.kind === "percentage"
    ? `${percentage.format(bonus.amount / 10000)} de la carga`
    : `${formatChips(bonus.amount)} fichas de bono`;

  if (compact) return <CompactBonusDetails bonus={bonus} titleId={titleId} onClose={onClose} closeRef={closeRef}
    details={details} reward={reward} />;

  return <>
      <header className="space-y-3 border-b border-white/10 px-5 py-4"
        style={{ background: `radial-gradient(ellipse at top left, color-mix(in srgb, ${accent} 15%, transparent), transparent 70%), linear-gradient(135deg, #241239, #161329)` }}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-current/40 bg-black/25" style={{ color: accent }}>
              <NavIcon href="/bonos" className="size-5" />
            </span>
            <h2 id={titleId} className="min-w-0 font-semibold wrap-anywhere">{bonus.name}</h2>
          </div>
          <button type="button" ref={closeRef} aria-label="Cerrar detalles del bono" onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/15 bg-black/20 text-xl leading-none hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <p className="text-2xl font-bold wrap-anywhere tabular-nums" style={{ color: accent }}>{reward}</p>
      </header>
      <div className="space-y-4 p-5">
        {bonus.terms.trim() && <section className="space-y-2 rounded-xl border border-white/10 bg-[#1d182c] p-3">
          <h3 className="text-sm font-semibold" style={{ color: accent }}>Reglas del bono</h3>
          <p className="whitespace-pre-wrap text-sm leading-relaxed wrap-anywhere text-slate-200">{bonus.terms}</p>
        </section>}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Condiciones de carga</h3>
          <dl className="divide-y divide-white/10 overflow-hidden rounded-xl border border-white/10 bg-[#171625]">
            {details.map(({ label, value, ...entry }) => <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-sm">
              <dt className="text-slate-300">{label}</dt>
              <dd className="font-semibold tabular-nums">{"dateTime" in entry ? <time dateTime={entry.dateTime}>{value}</time> : value}</dd>
            </div>)}
          </dl>
        </section>
      </div>
  </>;
}

function CompactBonusDetails({ bonus, titleId, onClose, closeRef, details, reward }: {
  bonus: BonusCardDetails;
  titleId: string;
  onClose: () => void;
  closeRef?: Ref<HTMLButtonElement>;
  details: { label: string; value: string; dateTime?: string }[];
  reward: string;
}) {
  const rules = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLParagraphElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const fullTitle = useId();
  const [overflow, setOverflow] = useState(false);

  useEffect(() => {
    const area = rules.current;
    const paragraph = text.current;
    if (!area || !paragraph) return;
    const measure = () => setOverflow(paragraph.scrollHeight > area.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    observer.observe(paragraph);
    measure();
    return () => observer.disconnect();
  }, [bonus.terms]);

  return <div className={styles.compactDetails}>
    <header className={styles.compactHeader}>
      <div className="min-w-0">
        <h2 id={titleId} className="truncate font-semibold" title={bonus.name}>{bonus.name}</h2>
        <p className="font-bold tabular-nums" style={{ color: accent }}>{reward}</p>
      </div>
      <button ref={closeRef} type="button" aria-label="Volver al frente del bono" onClick={onClose}
        className="grid size-8 shrink-0 place-items-center rounded-lg border border-white/25 bg-black/20 text-xl hover:bg-white/10">↶</button>
    </header>
    <dl className={styles.compactConditions}>
      {details.map(({ label, value, dateTime }) => <div key={label}>
        <dt>{label}</dt>
        <dd>{dateTime ? <time dateTime={dateTime}>{value}</time> : value}</dd>
      </div>)}
    </dl>
    {bonus.terms.trim() && <section className={styles.compactRules}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold" style={{ color: accent }}>Reglas del bono</h3>
        {overflow && <button type="button" className={styles.fullRulesButton} onClick={() => dialog.current?.showModal()}>Ver completas</button>}
      </div>
      <div className={styles.compactRulesText} ref={rules}>
        <p ref={text} className="whitespace-pre-wrap wrap-anywhere">{bonus.terms}</p>
      </div>
      <dialog ref={dialog} aria-labelledby={fullTitle} onKeyDown={(event) => event.stopPropagation()}
        className="fixed inset-0 m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-2xl border border-white/20 bg-[#10101c] p-0 text-white shadow-2xl backdrop:bg-black/75">
        <BonusCardDetailsContent bonus={bonus} titleId={fullTitle} onClose={() => dialog.current?.close()} />
      </dialog>
    </section>}
  </div>;
}
