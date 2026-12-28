"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { assignHouseChips } from "@/lib/house-chip-actions";
import { formatChips, parseHouseChipAssignment } from "@/lib/house-chips";
import { assignHouseAdmin, createCasino } from "@/lib/platform-actions";
import { isSlug, surfaceOrigin } from "@/lib/tenant";

const steps = ["Nombre y dirección", "Administrador", "Fichas"] as const;
const field = "min-h-11 w-full rounded-xl border border-[#3a3350] bg-[#1d1b28] px-3 text-[15px] text-white disabled:opacity-60";
const label = "flex flex-col gap-1.5 text-[13px] text-[#a5a0b9]";
const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const host = (origin: string) => origin.replace(/^https?:\/\//, "");

function chipAmount(value: string) {
  if (!value.trim()) return 0;
  try { return parseHouseChipAssignment(value); } catch { return null; }
}

/** Creates the house, then its first admin and its first chips. A step that fails can be retried without creating the house again. */
export function CreateCasinoWizard({ root }: { root?: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [password, setPassword] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ casino?: string; admin?: boolean; chips?: boolean }>({});
  const chipReference = useRef<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  const cleanSlug = slug.trim().toLowerCase();
  const cents = chipAmount(amount);
  const stepError = step === 0
    ? (name.trim().length < 2 ? "Ingresá el nombre del casino." : !isSlug(cleanSlug) || cleanSlug === "nueva" ? "El slug va en minúsculas, empieza con una letra y puede llevar números y guiones." : "")
    : step === 1
      ? (adminEmail.trim() && !email.test(adminEmail.trim()) ? "Revisá el correo." : password && (password.length < 8 || password.length > 72) ? "La contraseña va de 8 a 72 caracteres." : "")
      : (cents === null ? "Ingresá una cantidad válida de fichas." : "");

  async function finish() {
    setBusy(true);
    setError("");
    const progress = { ...done };
    try {
      if (!progress.casino) {
        const form = new FormData();
        form.set("name", name.trim());
        form.set("slug", cleanSlug);
        const result = await createCasino(form);
        if (!result.ok || !result.id) { setError(result.message); return; }
        progress.casino = result.id;
        setDone({ ...progress });
        setCreated(cleanSlug);
      }
      const casino = progress.casino;
      if (adminEmail.trim() && !progress.admin) {
        const form = new FormData();
        form.set("casino", casino);
        form.set("email", adminEmail.trim());
        form.set("password", password);
        const result = await assignHouseAdmin(form);
        if (!result.ok) { setStep(1); setError(`El casino ya está creado, pero falta el administrador: ${result.message}`); return; }
        progress.admin = true;
        setDone({ ...progress });
      }
      if (cents && !progress.chips) {
        chipReference.current ??= crypto.randomUUID();
        const form = new FormData();
        form.set("casinoId", casino);
        form.set("reference", chipReference.current);
        form.set("amount", amount.trim());
        form.set("reason", "Fichas iniciales");
        const result = await assignHouseChips(form);
        if (!result.ok) { setError(`El casino ya está creado, pero no se asignaron las fichas: ${result.message}`); return; }
        progress.chips = true;
        setDone({ ...progress });
      }
      router.push(`/casas/${cleanSlug}`);
    } catch {
      setError("No se pudo conectar. Volvé a intentar: lo que ya quedó hecho no se repite.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || stepError) return;
    if (step < 2) { setStep(step + 1); setError(""); return; }
    void finish();
  }

  const preview = isSlug(cleanSlug) ? cleanSlug : "[slug]";
  const locked = busy || !!created;

  return <form onSubmit={submit} className="flex max-w-3xl flex-col gap-5" noValidate>
    <ol aria-label="Pasos" className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
      {steps.map((text, index) => <li key={text} aria-current={index === step ? "step" : undefined}
        className={`flex items-center gap-2.5 rounded-xl border bg-[#191823] p-3 text-sm ${index === step ? "border-violet-400" : "border-[#2c263b]"}`}>
        <span className={`grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-bold text-white ${index < step ? "bg-emerald-700" : index === step ? "bg-[#7431ec]" : "bg-[#3a3350]"}`}>{index < step ? "✓" : index + 1}</span>{text}
      </li>)}
    </ol>

    <section aria-labelledby="step-title" className="flex flex-col gap-4 rounded-2xl border border-[#2c263b] bg-[#191823] p-6">
      <h2 id="step-title" className="text-lg font-semibold">{step === 0 ? "Nombre y dirección" : step === 1 ? "Primer administrador" : "Fichas iniciales"}</h2>
      {step === 0 && <>
        <label className={label}>Nombre del casino
          <input className={field} value={name} onChange={event => setName(event.target.value)} maxLength={80} required disabled={locked} autoFocus />
        </label>
        <label className={label}>Slug del subdominio
          <input className={field} value={slug} onChange={event => setSlug(event.target.value)} maxLength={41} required disabled={locked} autoCapitalize="none" spellCheck={false} />
        </label>
        <div className="flex flex-col gap-2 rounded-xl bg-[#1d1b28] p-4 text-[13px]">
          <span className="text-[#a5a0b9]">Así van a quedar las direcciones</span>
          <span>Jugadores: <strong className="break-all">{host(surfaceOrigin("casa", preview, root))}</strong></span>
          <span>Panel: <strong className="break-all">{host(surfaceOrigin("admin", preview, root))}</strong></span>
          <span className="text-xs text-[#a5a0b9]">Un dominio propio se conecta después.</span>
        </div>
      </>}
      {step === 1 && <>
        <p className="text-[13px] text-[#b9b3c9]">Es quien entra al panel de la casa. Podés dejarlo vacío y sumarlo después desde la ficha.</p>
        <label className={label}>Correo del administrador
          <input type="email" className={field} value={adminEmail} onChange={event => setAdminEmail(event.target.value)} maxLength={254} autoComplete="off" disabled={busy || done.admin} />
        </label>
        <label className={label}>Contraseña inicial
          <input type="password" className={field} value={password} onChange={event => setPassword(event.target.value)} minLength={8} maxLength={72} autoComplete="new-password" disabled={busy || done.admin} />
          <span className="text-xs">Completala solo si el correo todavía no tiene cuenta.</span>
        </label>
      </>}
      {step === 2 && <>
        <p className="text-[13px] text-[#b9b3c9]">Opcional. Podés asignarlas ahora o después desde la ficha del casino.</p>
        <label className={label}>Cantidad de fichas
          <input inputMode="decimal" className={field} value={amount} onChange={event => { setAmount(event.target.value); chipReference.current = null; }} maxLength={24} placeholder="0" disabled={busy || done.chips} />
        </label>
        <dl className="grid grid-cols-[130px_minmax(0,1fr)] gap-2 rounded-xl bg-[#1d1b28] p-4 text-[13px]">
          <dt className="text-[#a5a0b9]">Casino</dt><dd className="break-words">{name.trim()}</dd>
          <dt className="text-[#a5a0b9]">Jugadores</dt><dd className="break-all">{host(surfaceOrigin("casa", preview, root))}</dd>
          <dt className="text-[#a5a0b9]">Administrador</dt><dd className="break-all">{adminEmail.trim() || "Lo sumás después"}</dd>
          <dt className="text-[#a5a0b9]">Fichas</dt><dd className="tabular-nums">{cents ? `${formatChips(cents)} fichas` : "Sin fichas por ahora"}</dd>
        </dl>
      </>}
      {(error || (stepError && (step > 0 || name || slug))) && <p role="alert" className="text-sm text-amber-200">{error || stepError}</p>}
      {created && <p className="text-sm"><Link href={`/casas/${created}`} className="text-violet-200 underline">Ir a la ficha del casino</Link></p>}
    </section>

    <div className="flex justify-between gap-3">
      <button type="button" onClick={() => { setStep(Math.max(0, step - 1)); setError(""); }} disabled={step === 0 || busy}
        className="min-h-11 rounded-xl border border-[#3a3350] px-4 text-sm hover:bg-white/5 disabled:opacity-40">Atrás</button>
      <button type="submit" disabled={busy || !!stepError}
        className="min-h-11 rounded-xl bg-[#7431ec] px-5 text-sm font-semibold text-white hover:bg-[#6526d6] disabled:opacity-50">
        {busy ? "Creando…" : step < 2 ? "Siguiente" : created ? "Reintentar lo que falta" : "Crear casino"}
      </button>
    </div>
  </form>;
}
