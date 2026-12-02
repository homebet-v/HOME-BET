import Link from "next/link";
import { HouseGate } from "@/components/house-gate";
import { HouseMessageThread, messageDate, messageStatusLabel } from "@/components/house-message-thread";
import { HouseSubmissionForm } from "@/components/house-submission-form";
import { MessageRefresh } from "@/components/message-refresh";
import { NavIcon } from "@/components/nav-icon";
import { setHouseMessageStatus } from "@/lib/house-message-actions";
import { houseMessageInbox, houseMessageThread, houseMessageTotals, messageIdPattern, messagePage, messagePageSize, type InboxQueue } from "@/lib/house-messages";
import { adminSession } from "@/lib/platform";

export const metadata = { title: "Mensajes · Mi casino" };
type Query = { buscar?: string; estado?: string; jugador?: string; pagina?: string; historial?: string; orden?: string };

const queues = [
  { id: "pending", label: "Pendientes", heading: "Conversaciones pendientes", summary: "Sin responder", color: "text-amber-300" },
  { id: "attending", label: "En atención", heading: "Conversaciones en atención", summary: "En atención", color: "text-sky-300" },
  { id: "resolved", label: "Resueltas", heading: "Conversaciones resueltas", summary: "Resueltas hoy", color: "text-emerald-300" },
] as const;

const avatarStyles = ["bg-violet-400/15 text-violet-200", "bg-teal-400/15 text-teal-200", "bg-sky-400/15 text-sky-200", "bg-amber-400/15 text-amber-200"];

function Avatar({ name }: { name: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toLocaleUpperCase("es");
  const style = avatarStyles[(initials.codePointAt(0) ?? 0) % avatarStyles.length];
  return <span aria-hidden="true" className={`grid size-10 shrink-0 place-items-center rounded-full text-xs font-semibold ${style}`}>{initials}</span>;
}

function lastActivity(date: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(date)) / 60_000));
  if (minutes === 0) return "Ahora";
  if (minutes < 60) return `Hace ${minutes} min`;
  if (minutes < 1440) return `Hace ${Math.floor(minutes / 60)} h`;
  return messageDate(date);
}

export default function AdminMessagesPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Query>;
}) {
  return <HouseGate params={params}>{async slug => {
    const [account, query] = await Promise.all([adminSession(slug), searchParams]);
    if (!account) return null;
    const queue: InboxQueue = query.estado === "resolved" || query.estado === "attending" ? query.estado : "pending";
    const currentQueue = queues.find(item => item.id === queue)!;
    const order = query.orden === "recent" || (queue !== "pending" && query.orden !== "wait") ? "recent" : "wait";
    const player = typeof query.jugador === "string" && messageIdPattern.test(query.jugador) ? query.jugador : "";
    const search = typeof query.buscar === "string" ? query.buscar.slice(0, 80).replace(/[^\p{L}\p{N} -]/gu, " ").trim().replace(/\s+/g, " ") : "";
    const page = messagePage(query.pagina);
    const history = messagePage(query.historial);
    const { casino, session } = account;
    const href = (options: Record<string, string> = {}) => `/mensajes?${new URLSearchParams({ estado: queue, pagina: String(page), orden: order, ...(search ? { buscar: search } : {}), ...options })}`;

    const [threads, totals, conversation] = await Promise.all([
      player ? null : houseMessageInbox(casino.id, session.auth, queue, page, search, order === "wait").catch(() => null),
      houseMessageTotals(casino.id, session.auth).catch(() => null),
      player ? houseMessageThread(casino.id, player, session.auth, history, casino.status === "active" ? session.profile.id : undefined).catch(() => null) : null,
    ]);
    const counts = { pending: totals?.pending, attending: totals?.attending, resolved: totals?.resolved_today };
    const selected = conversation?.thread;
    const rows = threads?.slice(0, messagePageSize) ?? [];
    const nextPage = (threads?.length ?? 0) > messagePageSize;
    const now = Date.now();

    return <section className="mx-auto max-w-4xl rounded-2xl border border-white/15 bg-[#222427] p-3 shadow-sm sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-400/15 text-sky-200"><NavIcon href="/mensajes" /></span>
          <div>
            <h1 className="text-lg font-semibold leading-tight">Centro de mensajes</h1>
            <p className="text-xs text-slate-300">Atención al jugador · {casino.name}</p>
          </div>
        </div>
        {player ? <MessageRefresh compact /> : <span className="flex items-center gap-1.5 text-xs text-slate-300">
          <span aria-hidden="true" className={`size-1.5 rounded-full ${casino.status === "active" ? "bg-emerald-400" : "bg-amber-400"}`} />
          {casino.status === "active" ? "Casa activa" : "Casa suspendida"}
        </span>}
      </header>

      {player ? selected && conversation ? <article className="mt-4 flex h-[calc(100dvh-13rem)] min-h-96 min-w-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-[#131d2c]">
        <header className="flex shrink-0 items-center gap-3 border-b border-white/10 bg-[#212b39] p-3">
          <Link href={href()} className="shrink-0 rounded-lg p-2 text-sky-200" aria-label="Volver a conversaciones">←</Link>
          <Avatar name={selected.profiles?.display_name || "Jugador"} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold">{selected.profiles?.display_name || "Jugador"}</h2>
            <p className="truncate text-xs text-slate-300">{messageStatusLabel[selected.status]}{selected.profiles?.identity_number && ` · CI ${selected.profiles.identity_number}`}</p>
          </div>
          {casino.status === "active" && <HouseSubmissionForm key={player} action={setHouseMessageStatus}
            label={selected.status === "open" ? "Resolver" : "Reabrir"} formClassName="space-y-1"
            buttonClassName="rounded-lg border border-white/20 px-3 py-2 text-sm hover:bg-white/10">
            <input type="hidden" name="playerId" value={player} />
            <input type="hidden" name="status" value={selected.status === "open" ? "resolved" : "open"} />
          </HouseSubmissionForm>}
        </header>
        <HouseMessageThread side="house" playerId={player} canWrite={casino.status === "active"}
          messages={conversation.messages} status={selected.status} historyKey={`${player}:${history}`}
          olderHref={conversation.hasOlder ? href({ jugador: player, historial: String(history + 1) }) : undefined}
          newerHref={history > 1 ? href({ jugador: player, historial: String(history - 1) }) : undefined}
        />
      </article> : <p role="alert" className="mt-4 text-sm">No se pudo abrir esa conversación. <Link className="text-sky-300 underline" href={href()}>Volver a la bandeja</Link></p> : <>
        <dl className="mt-4 grid grid-cols-3 gap-2">
          {queues.map(item => <div className="rounded-lg bg-[#212a38] px-2 py-2.5 sm:px-3" key={item.id}>
            <dt className="text-[11px] text-slate-300 sm:text-xs">{item.summary}</dt>
            <dd className={`mt-1 text-xl font-semibold tabular-nums ${item.color}`}>{counts[item.id] ?? "—"}</dd>
          </div>)}
        </dl>

        <div className="mt-3 flex flex-wrap items-stretch gap-2">
          <form action="/mensajes" role="search" className="flex min-w-0 flex-1 items-stretch gap-2">
            <input type="hidden" name="estado" value={queue} />
            <input type="hidden" name="orden" value={order} />
            <input type="search" name="buscar" defaultValue={search} maxLength={80} placeholder="Buscar nombre, CI o ID…" aria-label="Buscar por nombre, CI o ID"
              className="min-w-0 flex-1 rounded-lg border border-[#42536a] bg-[#191f2b] px-3 py-2 text-sm placeholder:text-slate-400" />
            <button className="rounded-lg border border-[#42536a] px-3 text-sm text-sky-200 hover:bg-white/10">Buscar</button>
          </form>
          <MessageRefresh compact />
        </div>

        <nav aria-label="Estado de conversaciones" className="mt-2 flex flex-wrap gap-1.5 border-b border-[#3f4d60] pb-3">
          {queues.map(item => <Link key={item.id} href={href({ estado: item.id, pagina: "1", orden: item.id === "pending" ? "wait" : "recent" })}
            aria-current={queue === item.id ? "page" : undefined}
            className={`rounded-md px-2.5 py-1.5 text-xs ${queue === item.id ? "bg-[#2d4864] font-semibold text-sky-100" : "text-slate-300 hover:bg-white/10"}`}>
            {item.label}{item.id !== "resolved" && counts[item.id] != null && ` · ${counts[item.id]}`}
          </Link>)}
        </nav>

        <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-[11px] text-slate-300">
          <h2 className="font-medium uppercase tracking-wide">{currentQueue.heading}</h2>
          <Link className="rounded px-1.5 py-0.5 hover:bg-white/10" href={href({ pagina: "1", orden: order === "wait" ? "recent" : "wait" })}
            aria-label={order === "wait" ? "Ordenar por más recientes" : "Ordenar por mayor espera"}>
            {order === "wait" ? "Mayor espera" : "Más recientes"} ↕
          </Link>
        </div>

        {threads ? rows.length ? <ul className="space-y-2">
          {rows.map(thread => {
            const name = thread.profiles?.display_name || "Jugador";
            const recent = thread.recent[0];
            return <li key={thread.player_id}>
              <Link href={href({ jugador: thread.player_id })}
                className="flex items-center gap-3 rounded-lg bg-[#1b2431] px-3 py-2.5 hover:bg-[#253449] focus-visible:outline-2 focus-visible:outline-sky-300">
                <Avatar name={name} />
                <div className="min-w-0 flex-1">
                  <strong className="block truncate text-sm">{name}</strong>
                  <p className="mt-0.5 truncate text-xs text-slate-300">{recent ? `${recent.author_side === "house" ? "Equipo: " : ""}${recent.body || (recent.image_path ? "Imagen adjunta" : "")}` : "Conversación iniciada"}</p>
                  {thread.profiles?.identity_number && <p className="mt-0.5 text-[11px] text-slate-400">CI {thread.profiles.identity_number}</p>}
                </div>
                <time dateTime={thread.last_message_at} title={messageDate(thread.last_message_at)} className={`shrink-0 self-start text-[11px] ${queue === "pending" ? "text-amber-300" : "text-slate-300"}`}>
                  {lastActivity(thread.last_message_at, now)}
                </time>
              </Link>
            </li>;
          })}
        </ul> : <p className="rounded-lg bg-[#1b2431] p-4 text-sm text-slate-300">{search ? "No hay conversaciones para esa búsqueda." : "No hay conversaciones en este estado."}</p>
          : <p role="alert" className="rounded-lg bg-[#1b2431] p-4 text-sm">No se pudieron cargar las conversaciones. Usá Actualizar para volver a intentar.</p>}

        {threads && <footer className="mt-4 flex items-center justify-between gap-3 border-t border-[#3f4d60] pt-3 text-xs text-slate-300">
          <p>{rows.length} {rows.length === 1 ? "conversación" : "conversaciones"} en esta página</p>
          <nav aria-label="Páginas de conversaciones" className="flex items-center gap-3">
            {page > 1 && <Link href={href({ pagina: String(page - 1) })} aria-label="Página anterior">‹</Link>}
            <span aria-current="page">{page}</span>
            {nextPage && <Link href={href({ pagina: String(page + 1) })} aria-label="Página siguiente">›</Link>}
          </nav>
        </footer>}
      </>}
    </section>;
  }}</HouseGate>;
}
