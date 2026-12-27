import { adminPageSession, HouseGate } from "@/components/house-gate";
import { HouseSubmissionForm } from "@/components/house-submission-form";
import { formatChips } from "@/lib/house-chips";
import { supabaseRequest } from "@/lib/supabase";
import { telegramConfigured } from "@/lib/telegram";
import { linkTelegramChat, removeTelegram, saveTelegramAlerts, saveTelegramBot, sendPendingTelegram, setTelegramEnabled, testTelegram } from "@/lib/telegram-actions";
import { configureTelegramDispatch } from "@/lib/telegram-dispatch-config";
import { telegramKindLabels, telegramKinds, type TelegramKind } from "@/lib/telegram-format";

export const metadata = { title: "Telegram" };

type Channel = {
  kind: TelegramKind; bot_username: string; link_code: string; chat_id: string | null; chat_title: string;
  enabled: boolean; last_error: string; failed_at: string | null;
};
type AlertRules = { treasury_low_cents: number; stale_minutes: number; large_withdrawal_cents: number };
type QueueStatus = {
  pending: number; stuck: boolean; oldest_pending_at: string | null; last_error: string | null; last_sent_at: string | null;
  dispatch_url: string | null; last_call: { status: number | null; error: string | null; at: string } | null;
};

function DeliveryStatus({ status }: { status: QueueStatus }) {
  const call = status.last_call;
  const callFailed = call && (call.error || !call.status || call.status >= 300);
  const stuck = status.stuck;
  return <section className={`house-admin-card space-y-1 rounded-xl border p-4 text-sm ${stuck || callFailed ? "border-amber-400/40 bg-amber-950/20" : "border-white/10 bg-black/30"}`}>
    <h2 className="font-semibold">Estado de envío</h2>
    <p className="text-slate-300">Avisos esperando: <strong className="text-white">{status.pending}</strong>
      {status.oldest_pending_at && ` · el más viejo del ${date.format(new Date(status.oldest_pending_at))}`}
      {status.last_sent_at && ` · último enviado el ${date.format(new Date(status.last_sent_at))}`}</p>
    <p className="text-slate-300">La base avisa a: <strong className="break-all text-white">{status.dispatch_url ?? "todavía no se configuró"}</strong></p>
    {call && <p className={callFailed ? "text-amber-100" : "text-slate-300"}>
      Última llamada de la base a la app ({date.format(new Date(call.at))}): {call.error ? `falló: ${call.error}` : `respondió ${call.status}`}
      {call.status === 401 && " · la firma no coincide: revisá TELEGRAM_SECRET en Vercel."}
      {call.status === 404 && " · la app publicada todavía no tiene la ruta de envío: falta publicar los cambios."}
    </p>}
    {status.last_error && <p className="text-amber-100">Último error de Telegram: {status.last_error}</p>}
  </section>;
}

const field = "w-full rounded-lg border border-white/15 bg-[#0c1730] px-3 py-2";
const small = "rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold hover:bg-white/10 disabled:opacity-50";
const date = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion" });
const amount = (cents: number) => cents ? String(cents / 100) : "";

function Kind({ kind }: { kind: TelegramKind }) {
  return <input type="hidden" name="kind" value={kind} />;
}

function ChannelCard({ kind, channel }: { kind: TelegramKind; channel: Channel | undefined }) {
  const label = telegramKindLabels[kind];
  const state = !channel ? { text: "Sin conectar", tone: "border-white/15 text-slate-400" }
    : !channel.chat_id ? { text: "Esperando el chat", tone: "border-amber-400/40 text-amber-200" }
    : channel.failed_at ? { text: "Con fallas", tone: "border-rose-400/40 text-rose-200" }
    : !channel.enabled ? { text: "Pausado", tone: "border-white/15 text-slate-300" }
    : { text: "Conectado", tone: "border-emerald-400/40 text-emerald-200" };
  return <section className="house-admin-card space-y-3 rounded-xl border border-white/10 bg-[#142440] p-4">
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="font-semibold">{label.title}</h2>
        <p className="text-sm text-slate-300">{label.help}</p>
      </div>
      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${state.tone}`}>{state.text}</span>
    </header>

    {channel?.chat_id && <p className="text-sm text-slate-300">Bot <strong className="text-white">@{channel.bot_username}</strong> en <strong className="text-white">{channel.chat_title}</strong></p>}
    {channel?.failed_at && <p className="rounded-lg border border-rose-400/30 bg-rose-950/30 p-3 text-sm text-rose-100">
      Desde el {date.format(new Date(channel.failed_at))} Telegram no acepta los avisos: {channel.last_error || "sin detalle"}. Revisá que el bot siga en el chat y mandá una prueba.
    </p>}

    {channel && !channel.chat_id && <div className="space-y-2 rounded-lg border border-amber-400/25 bg-black/25 p-3 text-sm">
      <p>Bot <strong>@{channel.bot_username}</strong> guardado. Para elegir dónde llegan los avisos:</p>
      <ol className="list-decimal space-y-1 pl-5 text-slate-200">
        <li>Agregá el bot al grupo o canal de Telegram (en un canal, como administrador).</li>
        <li>Mandá ahí este mensaje: <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-amber-100">/conectar {channel.link_code}</code></li>
        <li>Tocá Comprobar.</li>
      </ol>
      <HouseSubmissionForm action={linkTelegramChat} label="Comprobar" formClassName="pt-1" buttonClassName="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold disabled:opacity-50"><Kind kind={kind} /></HouseSubmissionForm>
    </div>}

    {channel?.chat_id && <div className="flex flex-wrap gap-2">
      <HouseSubmissionForm action={testTelegram} label="Enviar prueba" formClassName="" fieldsetClassName="" buttonClassName={small}><Kind kind={kind} /></HouseSubmissionForm>
      <HouseSubmissionForm action={setTelegramEnabled} label={channel.enabled ? "Pausar" : "Activar"} formClassName="" fieldsetClassName="" buttonClassName={small}>
        <Kind kind={kind} /><input type="hidden" name="enabled" value={channel.enabled ? "false" : "true"} />
      </HouseSubmissionForm>
    </div>}

    <details className="rounded-lg border border-white/10">
      <summary className="cursor-pointer px-3 py-2 text-sm">{channel ? "Cambiar bot o desconectar" : "Conectar un bot"}</summary>
      <div className="space-y-3 px-3 pb-3">
        <HouseSubmissionForm action={saveTelegramBot} label={channel ? "Guardar bot nuevo" : "Guardar bot"} formClassName="space-y-2">
          <Kind kind={kind} />
          <label className="grid gap-1 text-sm">Token del bot
            <input name="token" type="password" autoComplete="off" required placeholder="123456789:AA…" className={field} />
            <span className="text-xs text-slate-400">Crealo en Telegram con @BotFather (/newbot). Podés usar el mismo bot en varios canales.</span>
          </label>
        </HouseSubmissionForm>
        {channel && <HouseSubmissionForm action={removeTelegram} label="Desconectar este canal" formClassName="" fieldsetClassName=""
          buttonClassName="rounded-lg border border-rose-400/40 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/10 disabled:opacity-50"><Kind kind={kind} /></HouseSubmissionForm>}
      </div>
    </details>
  </section>;
}

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{async (slug) => {
    const account = await adminPageSession(slug);
    if (!account) return null;
    await configureTelegramDispatch().catch(() => undefined);
    const [channels, [rules], status] = await Promise.all([
      supabaseRequest<Channel[]>(
        `/rest/v1/telegram_channels?select=kind,bot_username,link_code,chat_id,chat_title,enabled,last_error,failed_at&casino_id=eq.${account.casino.id}`, "service",
      ),
      supabaseRequest<AlertRules[]>(
        `/rest/v1/telegram_alert_rules?select=treasury_low_cents,stale_minutes,large_withdrawal_cents&casino_id=eq.${account.casino.id}`, "service",
      ),
      supabaseRequest<QueueStatus>("/rest/v1/rpc/telegram_queue_status", "service", { target_casino: account.casino.id }).catch(() => null),
    ]);
    const alerts = rules ?? { treasury_low_cents: 0, stale_minutes: 15, large_withdrawal_cents: 0 };
    const byKind = new Map(channels.map((row) => [row.kind, row]));
    return <section className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Telegram</h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">Avisos de la casa en Telegram. Son solo avisos: cargas y retiros se aprueban desde el panel.</p>
      </div>
      {!telegramConfigured() && <p role="status" className="rounded-xl border border-amber-400/30 bg-black/30 p-4 text-sm text-amber-100">
        Falta configurar <code>TELEGRAM_SECRET</code> en el servidor. Hasta entonces no se pueden conectar bots.
      </p>}
      {process.env.NODE_ENV !== "production" && telegramConfigured() && <HouseSubmissionForm action={sendPendingTelegram} label="Enviar avisos pendientes"
        formClassName="house-admin-card space-y-2 rounded-xl border border-sky-400/30 bg-black/30 p-4 text-sm" buttonClassName="rounded-lg bg-sky-600 px-4 py-2 font-semibold disabled:opacity-50">
        <p><strong>Modo local.</strong> La base de datos no puede llamar a esta computadora, así que los avisos automáticos esperan en la cola. Mandalos desde acá para probar. En el sitio publicado salen solos.</p>
      </HouseSubmissionForm>}
      {status && channels.some((row) => row.chat_id) && <DeliveryStatus status={status} />}
      {account.casino.status === "active" && telegramKinds.map((kind) => <ChannelCard key={kind} kind={kind} channel={byKind.get(kind)} />)}
      {account.casino.status === "active" && <HouseSubmissionForm action={saveTelegramAlerts} label="Guardar alertas"
        formClassName="house-admin-card space-y-3 rounded-xl border border-white/10 bg-[#142440] p-4">
        <h2 className="font-semibold">Cuándo mandar alertas</h2>
        <p className="text-sm text-slate-300">Llegan al canal de Alertas generales. Vacío o 0 apaga cada una. Bloqueos, saldos que no coinciden, premios esperando fichas y canales con fallas avisan siempre.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="grid gap-1 text-sm">Tesorería baja (fichas)
            <input name="treasuryLow" inputMode="decimal" defaultValue={amount(alerts.treasury_low_cents)} placeholder="Sin aviso" className={field} />
            <span className="text-xs text-slate-400">Avisa una vez al bajar de este saldo.</span>
          </label>
          <label className="grid gap-1 text-sm">Pedido sin atender (minutos)
            <input name="staleMinutes" inputMode="numeric" defaultValue={alerts.stale_minutes || ""} placeholder="Sin aviso" className={field} />
            <span className="text-xs text-slate-400">Cargas o retiros que nadie tomó.</span>
          </label>
          <label className="grid gap-1 text-sm">Retiro grande (fichas)
            <input name="largeWithdrawal" inputMode="decimal" defaultValue={amount(alerts.large_withdrawal_cents)} placeholder="Sin aviso" className={field} />
            <span className="text-xs text-slate-400">{alerts.large_withdrawal_cents ? `Hoy: desde ${formatChips(alerts.large_withdrawal_cents)} fichas.` : "Retiros desde este monto."}</span>
          </label>
        </div>
      </HouseSubmissionForm>}
    </section>;
  }}</HouseGate>;
}
