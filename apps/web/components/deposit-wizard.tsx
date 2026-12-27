"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CopyIdentity } from "@/components/copy-identity";
import { NavIcon } from "@/components/nav-icon";
import { HouseSubmissionForm } from "@/components/house-submission-form";
import { assignDepositAccount } from "@/lib/house-operations-actions";
import { parseDepositAmount } from "@/lib/deposits";
import { formatChips } from "@/lib/house-chips";
import type { ConfiguredDepositAccount } from "@/lib/deposit-account";

const field = "w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-2";
const forward = "w-full rounded-[6px] px-4 py-3 text-sm font-bold text-black";
const green = { background: "linear-gradient(180deg, #3dff86 0%, #00c853 46%, #067a34 100%)" };
const kairoForward = "mx-auto block w-4/5 shrink-0 rounded-[6px] px-4 py-3 text-sm font-bold text-[#fff5ff] disabled:opacity-50";
const kairoViolet = { background: "linear-gradient(180deg, #961aff 0%, #7a12e0 46%, #620dc0 100%)" };
const ruby = { background: "linear-gradient(180deg, #f01838 0%, #c8102e 48%, #6e0818 100%)" };
const chips = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2 });

function DepositBonusPicker({ bonuses, value, amount, onChange, themeCard, disabled }: {
  bonuses: readonly { id: string; name: string }[];
  value: string;
  amount: string;
  onChange: (value: string) => void;
  themeCard: boolean;
  disabled: boolean;
}) {
  const selected = bonuses.find(item => item.id === value);
  const href = `/bonos?${new URLSearchParams({ desde: "cargar", monto: amount })}`;
  return <div className={themeCard ? "mx-auto grid w-11/12 gap-1.5 text-sm" : "grid gap-1.5 text-sm"}>
    <span>Bono</span>
    <div className={`flex min-h-12 items-center gap-2 rounded-xl border px-3 ${themeCard ? "border-violet-400/45 bg-linear-to-b from-[#2b1840] to-[#160d25]" : "border-white/20 bg-slate-950"}`}>
      <Link href={href} aria-disabled={disabled} onClick={event => { if (disabled) event.preventDefault(); }}
        className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left hover:brightness-125 focus-visible:outline-2">
        <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${themeCard ? "bg-violet-500/20 text-amber-300" : "bg-white/10 text-[color:var(--casino-accent)]"}`}><NavIcon href="/bonos" /></span>
        <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{selected?.name ?? "Sin bono"}</span><span className="block text-[10px] text-slate-300">{selected ? "Cambiar bono" : "Ver tarjetas de bonos"}</span></span>
        <span aria-hidden="true" className="text-lg text-amber-300">›</span>
      </Link>
      {selected && <button type="button" disabled={disabled} onClick={() => onChange("")} aria-label="Quitar bono" className="grid size-8 shrink-0 place-items-center rounded-full border border-white/20 text-lg hover:bg-white/10">×</button>}
    </div>
  </div>;
}

export function DepositWizard({ action, bonuses, initialBonus = "", initialAmount = "", themeCard = false, minimumCents = 0 }: {
  action: (data: FormData) => Promise<{ ok: boolean; message: string }>;
  bonuses: readonly { id: string; name: string }[];
  initialBonus?: string;
  initialAmount?: string;
  themeCard?: boolean;
  /** The house's smallest deposit, 0 when it has none. */
  minimumCents?: number;
}) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [account, setAccount] = useState<ConfiguredDepositAccount | null>(null);
  const [assigning, setAssigning] = useState(false);
  const assignmentLock = useRef(false);
  const [amount, setAmount] = useState(initialAmount);
  const [bonus, setBonus] = useState(initialBonus);
  const [error, setError] = useState("");
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);
  const cents = readableAmount(amount);

  function replacePreview(file: File | undefined) {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    const next = file && file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
    previewRef.current = next;
    setReceiptPreview(next);
    if (!file) setError("");
    else if (!next) setError("Usá una imagen JPG, PNG o WebP.");
    else if (file.size > 3_000_000) setError("El comprobante tiene que pesar hasta 3 MB.");
    else setError("");
  }

  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  async function continueFromAmount() {
    if (assignmentLock.current) return;
    if (cents === null) {
      setError("Ingresá el monto de la carga.");
      return;
    }
    if (cents < minimumCents) {
      setError(`La carga mínima es de ${formatChips(minimumCents)} fichas.`);
      return;
    }
    assignmentLock.current = true;
    setAssigning(true);
    setError("");
    try {
      const assigned = await assignDepositAccount();
      if (!assigned) {
        setError("La casa todavía no tiene una cuenta activa para transferir.");
        return;
      }
      setAccount(assigned);
      setStep(2);
    } catch {
      setError("No se pudo consultar la cuenta de transferencia. Volvé a intentar.");
    } finally {
      assignmentLock.current = false;
      setAssigning(false);
    }
  }

  const fill = step === 2 || step === 3 || (step === 1 && themeCard);
  return <HouseSubmissionForm action={action} label="Enviar comprobante" rememberRequest formClassName={fill ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-4"} fieldsetClassName={fill ? "flex min-h-0 flex-1 flex-col gap-3" : undefined} buttonClassName={step === 3 ? (themeCard ? kairoForward : `${forward} shrink-0`) : "hidden"} buttonStyle={step === 3 ? (themeCard ? kairoViolet : green) : undefined} onSuccess={() => { replacePreview(undefined); setAccount(null); setStep(1); setAmount(""); setBonus(""); setError(""); router.refresh(); }}>
    <div className="flex items-center gap-2">
      {step > 1 ? <button type="button" onClick={() => { if (step === 3) replacePreview(undefined); setStep(step === 3 ? 2 : 1); }} aria-label="Volver" className="grid size-9 shrink-0 place-items-center rounded-full text-white">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18 9 12l6-6" /></svg>
      </button> : null}
      <h1 className="text-xl font-semibold">Cargar fichas</h1>
    </div>
    <DepositSteps step={step} rubyAccent={themeCard} />
    <input type="hidden" name="amount" value={amount} />
    <input type="hidden" name="bonus" value={bonus} />
    <input type="hidden" name="account" value={account?.id ?? ""} />
    {step === 1 && <div className={themeCard ? "relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#e6bb66]/55 shadow-[0_0_28px_#961aff66]" : "space-y-4 rounded-[6px] border border-white/10 bg-black p-4"}>
      {themeCard ? <img src="/images/deposits/kairo-amount.webp" alt="" className="pointer-events-none absolute inset-0 size-full object-cover object-top" /> : null}
      <div className={themeCard ? "relative mt-auto" : undefined}>
      {themeCard ? <div className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-linear-to-b from-transparent to-[#070414]" /> : null}
      {themeCard ? <div className="pointer-events-none absolute inset-x-0 bottom-0 top-10 bg-[#070414]" /> : null}
      <div className={themeCard ? "relative space-y-4 px-5 pt-10 pb-4 text-center" : "space-y-4"}>
      <div>
        <h2 className={themeCard ? "text-xl font-semibold" : "font-semibold"}>¿Cuánto querés cargar?</h2>
        <p className={themeCard ? "mt-1.5 text-sm leading-6 text-slate-200" : "mt-1 text-xs leading-5 text-slate-400"}>Escribí el monto. En el paso siguiente vas a ver a qué cuenta transferir.{minimumCents > 0 ? ` Mínimo ${formatChips(minimumCents)} fichas.` : ""}</p>
      </div>
      <label className={themeCard ? "mx-auto grid w-11/12 gap-1.5 text-base" : "grid gap-1 text-sm"}>Monto en fichas
        <input name="amount-entry" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); continueFromAmount(); } }} className={themeCard ? "w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-3 text-center text-lg" : field} />
      </label>
      {bonuses.length > 0 && <DepositBonusPicker bonuses={bonuses} value={bonus} amount={amount} onChange={setBonus} themeCard={themeCard} disabled={assigning} />}
      {error ? <p className="text-sm text-slate-200">{error}</p> : null}
      <button type="button" onClick={continueFromAmount} disabled={assigning} className={themeCard ? kairoForward : forward} style={themeCard ? kairoViolet : green}>{assigning ? "Preparando cuenta…" : "Continuar"}</button>
      </div>
      </div>
    </div>}
    {step === 2 && <div className="space-y-3">
      {account ? <TransferCard account={account} amount={cents === null ? "Monto a confirmar" : `${chips.format(cents / 100)} fichas`} onTransferred={() => setStep(3)} themeCard={themeCard} /> : <div className="rounded-[6px] border border-white/10 bg-black p-4">
        <p className="text-sm leading-6">La casa todavía no publicó la cuenta para transferir.</p>
      </div>}
    </div>}
    {step === 3 && <div className="min-h-0 flex-1 space-y-4 overflow-y-auto rounded-[6px] border border-white/10 bg-black p-4">
      <div>
        <h2 className="font-semibold">Subí el comprobante</h2>
        <p className="mt-1 text-xs leading-5 text-slate-400">Cuando lo enviás, la casa lo ve en Cargas y acredita las fichas.</p>
      </div>
      <label className="grid gap-2 text-sm">Comprobante de pago
        <input name="receipt" type="file" accept="image/jpeg,image/png,image/webp" required className="sr-only" onChange={(event) => replacePreview(event.target.files?.[0])} />
        {receiptPreview ? <img src={receiptPreview} alt="Vista previa del comprobante" className="max-h-72 w-full rounded-lg border border-white/15 bg-black object-contain" /> : <span className="grid min-h-28 place-items-center rounded-lg border border-dashed border-white/25 px-3 py-6 text-center text-slate-300">Elegí la foto del comprobante</span>}
      </label>
      {receiptPreview ? <p className="text-center text-xs text-slate-400">Tocá la foto si querés cambiarla.</p> : null}
      <p className="text-xs text-slate-400">JPG, PNG o WebP de hasta 3 MB.</p>
      {error ? <p className="text-sm text-amber-200">{error}</p> : null}
    </div>}
  </HouseSubmissionForm>;
}

const depositSteps = ["Monto", "Cuenta", "Comprobante"] as const;

function DepositSteps({ step, rubyAccent = false }: { step: 1 | 2 | 3; rubyAccent?: boolean }) {
  const accent = rubyAccent ? ruby : green;
  return <ol aria-label="Pasos de la carga" className="grid shrink-0 grid-cols-3 rounded-xl border border-white/10 bg-black/50 px-1 py-1.5">
    {depositSteps.map((label, index) => {
      const number = (index + 1) as 1 | 2 | 3;
      const done = number < step;
      const current = number === step;
      return <li key={label} aria-current={current ? "step" : undefined} className="relative flex flex-col items-center gap-1 text-center">
        {index > 0 ? <span aria-hidden="true" className={`absolute top-[11px] right-1/2 h-0.5 w-full ${done || current ? "" : "bg-white/15"}`} style={done || current ? accent : undefined} /> : null}
        <span className={`relative z-10 grid size-6 place-items-center rounded-full text-[11px] font-bold ${done || current ? (rubyAccent ? "text-[#fff6f4]" : "text-black") : "border border-white/20 bg-black text-slate-400"}`} style={done || current ? accent : undefined}>
          {done ? <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 6.2 4.7 8.7 9.8 3.3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg> : number}
        </span>
        <span className={`text-[10px] leading-4 ${current ? "font-semibold text-white" : done ? "text-white/75" : "text-slate-400"}`}>{label}</span>
      </li>;
    })}
  </ol>;
}

function readableAmount(value: string) {
  try {
    return parseDepositAmount(value);
  } catch {
    return null;
  }
}

function bankPortrait(name: string) {
  const key = name.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z]/g, "");
  if (key.includes("itau")) return "/images/deposits/itau.webp";
  if (key.includes("mango")) return "/images/deposits/mango.webp";
  return null;
}

function TransferCard({ account, amount, onTransferred, themeCard = false }: { account: ConfiguredDepositAccount; amount: string; onTransferred: () => void; themeCard?: boolean }) {
  const src = account.cardImage ?? bankPortrait(account.bankName);
  const rows = [
    ["Titular", account.holderName],
    ["CI", account.identityNumber],
    ["Alias", account.alias],
    ["Banco", account.bankName],
  ] as const;
  return <article aria-label={`Cuenta de ${account.bankName}`} className="relative overflow-hidden rounded-2xl border border-white/15 shadow-[0_18px_50px_rgba(0,0,0,.45)]">
    {src ? <img src={src} alt="" className="absolute inset-0 size-full object-cover object-top" /> : <BankCard name={account.bankName} />}
    <div className="relative flex flex-col bg-[linear-gradient(to_bottom,transparent_0%,rgba(0,0,0,.12)_14%,rgba(0,0,0,.62)_30%,rgba(0,0,0,.82)_100%)] px-3 pt-28 pb-3 text-white">
      <div>
        <p className="text-[10px] font-semibold tracking-[0.14em] text-white/75 uppercase">Monto solicitado</p>
        <p className="text-lg leading-tight font-bold tabular-nums drop-shadow-[0_2px_8px_rgba(0,0,0,.7)]">{amount}</p>
      </div>
      {rows.map(([label, value]) => <div key={label} className="flex items-center justify-between gap-2 border-t border-white/15 py-1">
        <div className="min-w-0 leading-tight">
          <p className="text-[9px] font-semibold tracking-[0.14em] text-white/70 uppercase">{label}</p>
          <p className="text-sm font-semibold wrap-break-word drop-shadow-[0_1px_6px_rgba(0,0,0,.75)]">{value}</p>
        </div>
        <CopyIdentity value={value} label={label} className="size-7 text-white" />
      </div>)}
      <button type="button" onClick={onTransferred} className={themeCard ? `mt-2 ${kairoForward}` : "mt-2 w-full rounded-[6px] px-4 py-2 text-sm font-bold text-black"} style={themeCard ? kairoViolet : green}>Ya transferí</button>
    </div>
  </article>;
}

function BankCard({ name }: { name: string }) {
  const id = useId().replace(/:/g, "");
  const hue = bankHue(name);
  const deep = `hsl(${hue} 42% 7%)`;
  const mid = `hsl(${hue} 72% 32%)`;
  const glow = `hsl(${(hue + 24) % 360} 92% 54%)`;
  const badge = `hsl(${hue} 88% 56%)`;
  const lines = wordmarkLines(name);
  const title = Math.max(...lines.map((line) => line.length)) > 14 ? 26 : 40;
  return <svg viewBox="0 0 398 679" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="absolute inset-0 size-full">
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0.45" stopColor={deep} stopOpacity="0" />
        <stop offset="0.78" stopColor={deep} stopOpacity="0.94" />
      </linearGradient>
    </defs>
    <rect width="398" height="679" fill={deep} />
    <path d="M-30 210C90 90 210 250 440 70v170C230 360 80 180-30 320Z" fill={mid} />
    <path d="M-30 250C120 140 230 320 440 150v150C240 430 90 230-30 370Z" fill={glow} opacity="0.72" />
    <path d="M-40 560C90 490 230 640 450 520v120C240 700 70 590-40 660Z" fill={glow} opacity="0.45" />
    <rect x="28" y="32" width="96" height="96" rx="24" fill={badge} />
    <text x="76" y="88" textAnchor="middle" fill={deep} fontFamily="ui-sans-serif, system-ui, sans-serif" fontSize={cardMark(name).length > 3 ? 26 : 32} fontWeight="800">{cardMark(name)}</text>
    <text x="370" y={lines.length > 1 ? 72 : 92} textAnchor="end" fill="white" fontFamily="ui-sans-serif, system-ui, sans-serif" fontSize={lines.length > 1 ? 26 : title} fontWeight="700">
      {lines.map((line, index) => <tspan key={`${index}-${line}`} x="370" dy={index === 0 ? 0 : 32}>{line}</tspan>)}
    </text>
    <rect width="398" height="679" fill={`url(#${id})`} />
  </svg>;
}

function bankHue(name: string) {
  let hash = 0;
  for (const char of name) hash = Math.imul(hash, 33) + (char.codePointAt(0) ?? 0);
  return Math.abs(hash) % 360;
}

function cardMark(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const [first] = words;
  if (words.length === 1 && first && first.length <= 6) return first;
  return words.slice(0, 2).map((word) => word[0]?.toUpperCase() ?? "").join("") || name.slice(0, 2);
}

function wordmarkLines(name: string) {
  const clean = name.trim();
  if (clean.length <= 12) return [clean];
  const lines: string[] = [];
  let current = "";
  for (const word of clean.split(/\s+/)) {
    const next = current ? `${current} ${word}` : word;
    if (current && next.length > 16) {
      lines.push(current);
      current = word;
    } else current = next;
  }
  if (current) lines.push(current);
  return lines.slice(0, 2).map((line) => line.length > 16 ? `${line.slice(0, 15)}…` : line);
}
