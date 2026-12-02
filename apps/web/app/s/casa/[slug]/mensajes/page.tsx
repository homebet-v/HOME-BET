import Link from "next/link";
import { HouseGate } from "@/components/house-gate";
import { HouseMessageThread, messageStatusLabel } from "@/components/house-message-thread";
import { RefreshHouseMessages } from "@/components/house-message-realtime";
import { MessageRefresh } from "@/components/message-refresh";
import { houseMessageThread, messagePage } from "@/lib/house-messages";
import { playerHouseSession } from "@/lib/platform";

export const metadata = { title: "Mensajes · Mi cuenta" };

export default function PlayerMessagesPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ historial?: string | string[] }>;
}) {
  return <HouseGate params={params}>{async slug => {
    const [account, query] = await Promise.all([playerHouseSession(slug), searchParams]);
    if (!account) return <p className="p-5">Ingresá desde <Link className="underline" href="/cuenta">tu cuenta</Link> para escribirle a la casa.</p>;
    const page = messagePage(query.historial);
    const conversation = await houseMessageThread(account.casino.id, account.session.profile.id, account.session.auth, page).catch(() => null);
    return <section className="mx-auto max-w-2xl space-y-5 p-4 sm:p-6">
      {page === 1 && <RefreshHouseMessages />}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/cuenta" className="text-sm text-sky-300">← Mi cuenta</Link>
          <h1 className="mt-2 text-2xl font-semibold">Mensajes</h1>
          <p className="mt-1 text-sm text-slate-300">Atención de {account.casino.name}{conversation?.thread && ` · ${messageStatusLabel[conversation.thread.status]}`}</p>
        </div>
        <MessageRefresh />
      </header>
      {conversation ? <HouseMessageThread side="player" canWrite={account.casino.status === "active"}
        messages={conversation.messages} status={conversation.thread?.status}
        olderHref={conversation.hasOlder ? `/mensajes?historial=${page + 1}` : undefined}
        newerHref={page > 1 ? `/mensajes?historial=${page - 1}` : undefined}
      /> : <p role="alert" className="rounded-lg border border-white/10 p-4 text-sm">No se pudieron cargar los mensajes. Usá Actualizar para volver a intentar.</p>}
    </section>;
  }}</HouseGate>;
}
