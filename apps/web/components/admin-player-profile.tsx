"use client";

import { useEffect, useState, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { HousePasswordReset } from "@/components/house-password-reset";
import { ManualPlayerOperations } from "@/components/manual-player-operations";
import { PlayerCashbackHistory } from "@/components/player-cashback-history";
import { PlayerMovementHistory } from "@/components/player-movement-history";
import { PlayerRequestHistory } from "@/components/player-request-history";
import { PlayerRestrictionControls } from "@/components/player-restriction-controls";
import { PlayerDisableControl } from "@/components/player-disable-control";
import { AdminPlayerRollover } from "@/components/admin-player-rollover";
import { PlayerStatisticsCard } from "@/components/player-statistics-card";
import { WalletBreakdown } from "@/components/wallet-breakdown";
import { SkeletonLines } from "@/components/data-skeleton";
import { NavIcon } from "@/components/nav-icon";
import {
  loadAdminPlayer, openPlayerDocument, reviewAdminPlayer, saveAdminPlayer, saveAdminPlayerNote,
} from "@/lib/house-operations-actions";
import type { DirectoryPlayer } from "@/lib/house-operations";
import type { HousePlayerRestrictions } from "@/lib/player-restrictions";
import { verificationLabels } from "@/lib/verification";

const dates = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion" });
const date = (value?: string | null) => value ? dates.format(new Date(value)) : "Sin datos";
const field = "w-full min-w-0 rounded-md border border-white/10 bg-[#17223a] px-3 py-2 text-sm text-white focus:border-sky-400";
const button = "rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold hover:bg-white/10 disabled:opacity-50";
const actionButton = "inline-flex items-center justify-center font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:cursor-not-allowed";
const blueAction = "bg-indigo-700 text-white enabled:hover:bg-indigo-800";
const accountAction = `${actionButton} ${blueAction} min-h-11 gap-1.5 rounded-[5px] px-1.5 py-2 text-center text-[11px]`;
const verificationDecisions = [
  { value: "verified", label: "Aprobar", color: "bg-emerald-700 text-white enabled:hover:bg-emerald-800" },
  { value: "denied", label: "Denegar", color: "bg-amber-400 text-slate-950 enabled:hover:bg-amber-300" },
  { value: "rejected", label: "Rechazar", color: "bg-red-700 text-white enabled:hover:bg-red-800" },
] as const;
const card = "space-y-4 rounded-lg border border-white/5 bg-[#202c44] p-4";
const fields = [
  ["firstName", "Nombre", "text"], ["lastName", "Apellido", "text"],
  ["email", "Correo electrónico", "email"], ["phone", "Teléfono", "tel"], ["birthDate", "Fecha de nacimiento", "date"],
] as const;
const photos = [["front", "CI · Frente"], ["back", "CI · Reverso"], ["selfie", "Selfie"]] as const;

function Heading({ icon, children, inline = false }: { icon: string; children: ReactNode; inline?: boolean }) {
  return <h3 className={`flex items-center gap-2 text-sm font-semibold ${inline ? "" : "mb-3"}`}><NavIcon href={icon} />{children}</h3>;
}

export function AdminPlayerProfile({ player, houseName, canManage = false }: { player: DirectoryPlayer; houseName: string; canManage?: boolean }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const passwordDialog = useRef<HTMLDialogElement>(null);
  const [passwordFormVersion, setPasswordFormVersion] = useState(0);
  const [activity, setActivity] = useState<Awaited<ReturnType<typeof loadAdminPlayer>>>(null);
  const [asset, setAsset] = useState<{ url: string; title: string } | null>(null);
  const [message, setMessage] = useState("");
  const [noteMessage, setNoteMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [activityVersion, setActivityVersion] = useState(0);
  const [restrictionChange, setRestrictionChange] = useState<HousePlayerRestrictions | null>(null);

  useEffect(() => {
    let active = true;
    void loadAdminPlayer(player.id).then((data) => { if (active) setActivity(data); }, () => {
      if (active) setMessage("No se pudieron cargar los datos adicionales del jugador.");
    });
    return () => { active = false; };
  }, [player.id, player.submittedAt, activityVersion]);

  async function perform(task: () => Promise<string>, report = setMessage) {
    setPending(true);
    report("");
    try {
      report(await task());
      router.refresh();
    } catch {
      report("No se pudo completar la operación. Volvé a intentar.");
    } finally {
      setPending(false);
    }
  }

  const name = [player.details.firstName, player.details.lastName].filter(Boolean).join(" ") || "Jugador";
  const verificationForm = `verification-${player.id}`;
  const canApprove = player.status !== "verified" && Boolean(player.submittedAt) && activity?.available.length === 3;
  const restrictions = restrictionChange ?? activity?.restrictions ?? null;
  const disabledAt = restrictions ? restrictions.disabled_at : player.disabledAt;
  return <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#111b2f]">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 p-4">
      <div className="flex items-center gap-3"><NavIcon href="/perfil" /><div><h2 className="font-semibold">{name}</h2><p className="text-xs text-slate-400">CI {player.ci || "sin registrar"} · {houseName}</p></div></div>
      <span className={`rounded-full border px-3 py-1 text-xs ${player.status === "verified" ? "border-emerald-700 bg-emerald-700 text-white" : "border-amber-400/25 text-amber-200"}`}>{verificationLabels[player.status]}</span>
    </header>
    {disabledAt && <p role="status" className="border-b border-red-500/30 bg-red-950/40 px-4 py-3 text-sm text-red-100">
      <strong>Cuenta deshabilitada</strong> desde el {date(disabledAt)}{restrictions?.disabled_by_name ? ` por ${restrictions.disabled_by_name}` : ""}.
      {restrictions?.disabled_reason ? ` Motivo: ${restrictions.disabled_reason}.` : ""} No puede ingresar; sus datos siguen guardados.
    </p>}
    <div className="grid items-start gap-3 p-3 lg:grid-cols-2">
      <div className="min-w-0 space-y-3">
        <section className={card}>
          <Heading icon="/perfil">Datos del usuario</Heading>
          <form id={`profile-${player.id}`} className="grid gap-2" onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            void perform(() => saveAdminPlayer(data));
          }}>
            <input type="hidden" name="playerId" value={player.id} />
            <p className="text-xs text-slate-400">ID de usuario {activity ? (activity.playerNumber ?? "Sin asignar") : "…"}</p>
            <p className="text-xs text-slate-300">Casa {houseName} · Rol Jugador</p>
            {fields.map(([key, label, type]) => <label key={key} className="grid items-center gap-1 text-xs text-slate-300 sm:grid-cols-[110px_1fr]">
              {label}<input name={key} type={type} defaultValue={player.details[key]} required maxLength={254} className={field} />
            </label>)}
          </form>
        </section>
        <section className={card}>
          <Heading icon="/fichas">Saldo y fichas</Heading>
          <WalletBreakdown totalCents={player.balanceCents} withdrawableCents={player.withdrawableCents} />
          {activity ? activity.rolloverLoaded ? <AdminPlayerRollover bonus={activity.rollover} />
            : <p role="status" className="text-xs text-slate-400">No se pudo cargar el rollover.</p>
            : <SkeletonLines label="Cargando rollover" lines={2} />}
          <ManualPlayerOperations playerId={player.id} playerName={name} withdrawableCents={player.withdrawableCents}
            actionClassName={accountAction} onSaved={() => {
              setActivityVersion((version) => version + 1);
              router.refresh();
            }} />
          {activity?.restrictions ? <PlayerRestrictionControls key={player.id} playerId={player.id} initial={activity.restrictions} />
            : activity ? <p role="status" className="text-xs text-slate-400">No se pudieron cargar los bloqueos.</p> : <SkeletonLines label="Cargando bloqueos" lines={2} />}
        </section>
        <section className={card}>
          <Heading icon="/historial">Información de la cuenta</Heading>
          <dl className="space-y-1.5 text-xs">
            {([["Registro", player.createdAt], ["Solicitud enviada", player.submittedAt], ["Último ingreso", player.lastSignInAt]] as const)
              .map(([label, value]) => <div key={label} className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] gap-x-3">
                <dt className="text-slate-400">{label}</dt>
                <dd className="tabular-nums">{value ? <time dateTime={value}>{date(value)}</time> : "Sin datos"}</dd>
              </div>)}
          </dl>
          <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-3 sm:flex sm:flex-wrap [&>button]:min-h-[2.475rem] [&>button]:min-w-0 [&>button]:max-w-full [&>form>button]:min-h-[2.475rem] sm:[&>button]:w-[154px]">
            <button type="submit" form={`profile-${player.id}`} disabled={pending}
              className={`${accountAction} disabled:opacity-60`}>Guardar datos</button>
            <button type="button" aria-haspopup="dialog" onClick={() => passwordDialog.current?.showModal()}
              className={accountAction}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0">
                <rect x="5" y="10" width="14" height="11" rx="2" />
                <path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3" />
              </svg>
              Cambiar contraseña
            </button>
            <form action="/jugadores/soporte" method="post" target="_blank" rel="noopener" className="min-w-0 max-w-full sm:w-[154px]">
              <input type="hidden" name="playerId" value={player.id} />
              <button type="submit" className={`${accountAction} w-full`}>
                <NavIcon href="/perfil" className="size-4" />Ingresar como usuario
              </button>
            </form>
            <PlayerRequestHistory playerId={player.id} playerName={name} kind="deposit" triggerClassName={accountAction} />
            <PlayerRequestHistory playerId={player.id} playerName={name} kind="withdrawal" triggerClassName={accountAction} />
            <PlayerCashbackHistory playerId={player.id} playerName={name} triggerClassName={accountAction} />
            {canManage && restrictions && <PlayerDisableControl key={player.id} playerId={player.id} playerName={name}
              restrictions={restrictions} className={accountAction} onChange={setRestrictionChange} />}
          </div>
        </section>
      </div>
      <div className="min-w-0 space-y-3">
        <section className={card}>
          <header className="flex flex-wrap items-center justify-between gap-3">
            <Heading icon="/registros" inline>Documento y verificación</Heading>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Decisión de verificación">
              {verificationDecisions.map(({ value, label, color }) => {
                const selected = player.status === value;
                return <button key={value} type="submit" form={verificationForm} value={value}
                  aria-pressed={selected}
                  disabled={pending || (value === "verified" && !canApprove)}
                  className={`${actionButton} min-h-[1.893375rem] gap-2 rounded-[4px] px-3 py-1.5 text-xs ${selected ? color : blueAction}`}>{label}</button>;
              })}
            </div>
          </header>
          <div className="grid grid-cols-3 gap-2">
            {photos.map(([key, title]) => {
              const available = activity?.available.includes(key);
              const preview = activity?.previews[key];
              return <button key={key} type="button" disabled={!available}
                className="group min-w-0 overflow-hidden rounded-lg border border-white/15 bg-black/25 text-left hover:border-sky-400 focus-visible:outline-2 focus-visible:outline-sky-300"
                onClick={async () => {
                  try {
                    const url = await openPlayerDocument(player.id, key);
                    if (!url) { setMessage("Documento no disponible."); return; }
                    setAsset({ url, title });
                    dialog.current?.showModal();
                  } catch { setMessage("No se pudo abrir el documento."); }
                }}>
                <div className="relative grid aspect-[4/3] place-items-center bg-black/35 px-1 text-center text-[10px] text-slate-400">
                  {preview ? <img src={preview} alt={`Vista previa de ${title}`} referrerPolicy="no-referrer" decoding="async"
                    className="absolute inset-0 size-full object-contain" />
                    : !activity ? <span role="status" className="absolute inset-0 animate-pulse bg-white/10 motion-reduce:animate-none"><span className="sr-only">Cargando vista previa</span></span> : available ? "Vista previa no disponible" : "Sin foto"}
                </div>
                <span className="block px-2 py-2 text-center text-xs font-semibold">{title}
                  {available && <span className="mt-0.5 block text-[10px] font-normal text-sky-300 group-hover:underline">Ampliar</span>}
                </span>
              </button>;
            })}
          </div>
          {activity && player.status !== "verified" && !canApprove &&
            <p className="mt-3 text-xs text-slate-400">
              {player.submittedAt ? "La aprobación se habilita cuando se reciben las tres fotos." : "La aprobación se habilita cuando el jugador envía su solicitud."}
            </p>}
          <form id={verificationForm} onSubmit={(event) => {
            event.preventDefault();
            const decision = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
            if (decision === "verified" || decision === "denied" || decision === "rejected")
              void perform(() => reviewAdminPlayer(player.id, decision));
          }} />
          {typeof activity?.adminNote === "string" ? <form className="space-y-2" onSubmit={(event) => {
            event.preventDefault();
            const note = String(new FormData(event.currentTarget).get("note") ?? "");
            void perform(() => saveAdminPlayerNote(player.id, note), setNoteMessage);
          }}>
            <label className="grid gap-1 text-xs text-slate-300">Nota administrativa
              <textarea name="note" className={field} maxLength={1000} rows={2} defaultValue={activity.adminNote} placeholder="Nota interna para la administración" />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" className={button} disabled={pending}>Guardar nota</button>
              {noteMessage && <p role="status" className="text-xs text-sky-200">{noteMessage}</p>}
            </div>
          </form> : activity ? <p role="status" className="text-xs text-slate-400">No se pudo cargar la nota administrativa.</p> : <SkeletonLines label="Cargando nota administrativa" lines={2} />}
        </section>
        <PlayerStatisticsCard key={`${player.id}/${activityVersion}`} playerId={player.id} balanceCents={player.balanceCents} />
      </div>
    </div>
    <div className="space-y-3 border-t border-white/10 p-4">
      {message && <p role="status" className="text-xs text-sky-200">{message}</p>}
      <PlayerMovementHistory key={`${player.id}/${activityVersion}`} playerId={player.id} />
    </div>
    <dialog ref={passwordDialog} aria-labelledby={`password-title-${player.id}`} onClose={() => setPasswordFormVersion((version) => version + 1)}
      className="fixed inset-0 m-auto max-h-[calc(100dvh_-_1.5rem)] w-[calc(100%_-_1.5rem)] max-w-md overflow-y-auto rounded-2xl border border-white/15 bg-[#101c35] p-5 text-white backdrop:bg-black/75">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={`password-title-${player.id}`} className="font-semibold">Cambiar contraseña</h3>
          <p className="mt-1 text-sm wrap-break-word text-slate-300">{name}{player.ci ? ` · CI ${player.ci}` : ""}</p>
        </div>
        <button type="button" onClick={() => passwordDialog.current?.close()} className={`${button} min-h-11 shrink-0`}>Cerrar</button>
      </header>
      <HousePasswordReset key={passwordFormVersion} playerId={player.id} />
    </dialog>
    <dialog ref={dialog} aria-label="Documento ampliado" onClose={() => setAsset(null)} className="fixed inset-0 m-auto w-[min(850px,95vw)] rounded-xl border border-white/15 bg-[#101c35] p-4 text-white backdrop:bg-black/80">
      <button type="button" onClick={() => dialog.current?.close()} className={button}>Cerrar</button>
      {asset && <img src={asset.url} alt={asset.title} className="mt-3 max-h-[75dvh] w-full object-contain" />}
    </dialog>
  </section>;
}
