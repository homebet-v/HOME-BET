"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CopyIdentity } from "@/components/copy-identity";
import { SkeletonLines } from "@/components/data-skeleton";
import { NavIcon } from "@/components/nav-icon";
import { formatChips } from "@/lib/house-chips";
import { loadHouseWithdrawalDetail, reviewWithdrawal } from "@/lib/house-operations-actions";
import { withdrawalPayoutFields, withdrawalReviewStatusLabels } from "@/lib/withdrawals";

const date = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion" });
const button = "inline-flex min-h-10 items-center justify-center rounded-[5px] px-3 py-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:opacity-50";
const outlined = `${button} border border-white/20 hover:bg-white/10`;
const danger = `${button} bg-red-700 text-white enabled:hover:bg-red-800`;
type Detail = Awaited<ReturnType<typeof loadHouseWithdrawalDetail>>;

function PayoutField({ label, value }: { label: string; value: string }) {
  return <div className="px-3 py-2">
    <dt className="text-xs text-slate-300">{label}</dt>
    <dd className="flex items-center justify-between gap-3">
      <span className="min-w-0 text-sm font-semibold wrap-anywhere tabular-nums">{value || "Sin datos"}</span>
      {value && <CopyIdentity value={value} label={label} showLabel
        className="min-h-10 border border-white/15 px-2 text-xs text-sky-200" />}
    </dd>
  </div>;
}

export function WithdrawalReviewDetail({ id, onBack, onResolved }: {
  id: string;
  onBack: () => void;
  onResolved: (message: string) => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const processing = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [detail, setDetail] = useState<Detail | undefined>();
  const [rejection, setRejection] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  useEffect(() => {
    let active = true;
    void loadHouseWithdrawalDetail(id).then(
      (data) => { if (active) setDetail(data); },
      () => { if (active) setDetail(null); },
    );
    return () => { active = false; };
  }, [id, attempt]);

  async function resolve(decision: "accepted" | "rejected") {
    if (processing.current) return;
    processing.current = true;
    setPending(true);
    setMessage("");
    try {
      const response = await reviewWithdrawal(id, decision, reason);
      if (response.ok) {
        dialog.current?.close();
        onResolved(response.message);
      }
      else setMessage(response.message);
    } catch {
      setMessage("No se pudo confirmar el cambio. Volvé a intentar.");
    } finally {
      processing.current = false;
      setPending(false);
    }
  }

  const paid = detail?.status === "accepted";
  const rejected = detail?.status === "rejected";
  const actionable = detail?.canReview && !paid && !rejected;
  const amount = detail ? formatChips(detail.requested_cents) : "";

  return <dialog ref={dialog} aria-labelledby={title} onCancel={(event) => {
    event.preventDefault();
    if (!processing.current) {
      dialog.current?.close();
      onBack();
    }
  }} className="fixed inset-0 m-auto max-h-[calc(100dvh_-_1.5rem)] w-[calc(100%_-_1.5rem)] max-w-xl overflow-y-auto rounded-xl border border-white/15 bg-[#101c35] p-0 text-white shadow-xl backdrop:bg-black/75">
    <header className="flex items-start justify-between gap-3 border-b border-white/10 p-4">
      <div className="min-w-0">
        <h2 id={title} className="text-base font-semibold">Detalle del retiro</h2>
        {detail && <p className="mt-1 text-sm wrap-anywhere text-slate-300">{detail.player_name || "Jugador"}{detail.player_ci && ` · CI ${detail.player_ci}`}</p>}
      </div>
      <button type="button" className={outlined} disabled={pending} onClick={() => {
        dialog.current?.close();
        onBack();
      }}>Cerrar</button>
    </header>
    <div className="space-y-4 p-4">
      {detail === undefined ? <SkeletonLines label="Cargando el retiro" lines={4} /> : detail === null ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="status" className="text-sm text-slate-300">No se pudo abrir la solicitud.</p>
          <button type="button" className={outlined} onClick={() => { setDetail(undefined); setAttempt((value) => value + 1); }}>Volver a intentar</button>
        </div>
      ) : <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xl font-bold tabular-nums">{amount} <span className="text-sm font-medium text-slate-300">fichas</span></p>
          <span className={`rounded-[5px] px-2.5 py-1 text-xs font-bold ${paid ? "bg-[#008a43]" : rejected ? "bg-[#dc2626]" : "bg-[#facc15] text-slate-950"}`}>
            {withdrawalReviewStatusLabels[detail.status]}
          </span>
        </div>
        <dl className="grid gap-x-4 gap-y-2 text-xs text-slate-300 sm:grid-cols-2">
          <div><dt>Solicitud</dt><dd><time dateTime={detail.created_at}>{date.format(new Date(detail.created_at))}</time></dd></div>
          {detail.reviewed_at && (paid || rejected) && <div><dt>Resolución</dt><dd><time dateTime={detail.reviewed_at}>{date.format(new Date(detail.reviewed_at))}</time></dd></div>}
          <div className="sm:col-span-2">
            <dt>{detail.request_number ? "N.º de pedido" : "ID de solicitud"}</dt>
            <dd className="wrap-anywhere tabular-nums">{detail.request_number ?? detail.id}</dd>
          </div>
        </dl>
        <section aria-label="Datos para el pago" className="overflow-hidden rounded-lg border border-sky-300/25 bg-[#142440]">
          <h3 className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5 text-sm font-semibold">
            <NavIcon href="/casa-retiros" className="size-4" />
            {detail.payout_method === "manual" ? "Retiro manual" : detail.payout_method === "bank" ? "Cuenta bancaria" : "Pago por alias"}
          </h3>
          <dl className="divide-y divide-white/10">
            <PayoutField label="Monto solicitado" value={amount} />
            {withdrawalPayoutFields(detail).map(([label, value]) => <PayoutField key={label} label={label} value={value} />)}
          </dl>
        </section>
        {rejected && <div className="space-y-1 rounded-lg border border-rose-400/30 bg-rose-950 p-3">
          <h3 className="text-sm font-semibold">Motivo del rechazo</h3>
          <p className="whitespace-pre-wrap text-sm wrap-anywhere text-rose-100">{detail.reason || "Sin motivo registrado."}</p>
        </div>}
        {actionable && (rejection ? (
          <form className="space-y-3 border-t border-white/10 pt-3" onSubmit={(event) => { event.preventDefault(); void resolve("rejected"); }}>
            <label className="grid gap-1 text-sm font-semibold">Motivo del rechazo
              <textarea autoFocus value={reason} onChange={(event) => setReason(event.currentTarget.value)}
                rows={3} maxLength={1000} required readOnly={pending}
                className="w-full rounded-md border border-white/20 bg-slate-950 p-2 text-sm" />
            </label>
            <p className="text-xs text-slate-300">El motivo se mostrará al jugador y las fichas reservadas volverán a su saldo.</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={outlined} disabled={pending} onClick={() => setRejection(false)}>Cancelar</button>
              <button className={danger} disabled={pending || !reason.trim()}>{pending ? "Guardando…" : "Confirmar rechazo"}</button>
            </div>
          </form>
        ) : <div className="space-y-2 border-t border-white/10 pt-3">
          <p className="text-xs text-slate-300">Marcá como pagado después de realizar la transferencia.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={pending} onClick={() => void resolve("accepted")}
              className={`${button} bg-[#008a43] text-white enabled:hover:bg-emerald-800`}>{pending ? "Guardando…" : "Marcar como pagado"}</button>
            <button type="button" disabled={pending} onClick={() => { setMessage(""); setRejection(true); }} className={danger}>Rechazar</button>
          </div>
        </div>)}
        {message && <p role="status" className="text-sm text-rose-200">{message}</p>}
      </>}
    </div>
  </dialog>;
}
