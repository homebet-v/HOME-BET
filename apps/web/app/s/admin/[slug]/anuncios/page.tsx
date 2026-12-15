import { adminPageSession, HouseGate } from "@/components/house-gate";
import { NavIcon } from "@/components/nav-icon";
import { WelcomePopupEditor } from "@/components/welcome-popup-editor";
import { welcomePopupFields, welcomePopupImage, type WelcomePopup } from "@/lib/house-welcome-popups";
import { supabaseRequest } from "@/lib/supabase";

export const metadata = { title: "Anuncios de bienvenida · Mi casino" };

const localTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Asuncion", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});

function popupStatus(popup: WelcomePopup, now: string) {
  if (!popup.enabled) return "Desactivado";
  if (popup.starts_at && popup.starts_at.slice(0, 16) > now) return "Programado";
  if (popup.ends_at && popup.ends_at.slice(0, 16) <= now) return "Finalizado";
  return "Activo";
}

export default function WelcomePopupsPage({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{async (slug) => {
    const account = await adminPageSession(slug);
    if (!account) return null;
    const query = new URLSearchParams({
      select: welcomePopupFields,
      casino_id: `eq.${account.casino.id}`,
      order: "priority.desc,created_at.desc,id.desc",
    });
    const rows = await supabaseRequest<WelcomePopup[]>(`/rest/v1/house_welcome_popups?${query}`, account.session.auth).catch(() => null);
    const now = localTime.format(new Date()).replace(" ", "T");

    return <section className="mx-auto max-w-4xl space-y-4">
      <header className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#253455] text-sky-200"><NavIcon href="/anuncios" /></span>
        <div>
          <h1 className="text-xl font-bold">Anuncios de bienvenida</h1>
          <p className="text-sm text-slate-300">Mostrá una imagen al jugador cuando inicia sesión.</p>
        </div>
      </header>
      {!rows ? <p role="status" className="house-admin-card rounded-xl p-4 text-sm">Los anuncios de bienvenida todavía no están disponibles.</p> : <>
        {account.casino.status === "active" && <details className="house-admin-card rounded-xl border border-white/10">
          <summary className="cursor-pointer px-4 py-3 font-semibold">Nuevo anuncio</summary>
          <WelcomePopupEditor />
        </details>}
        <h2 className="font-semibold">Anuncios guardados</h2>
        {rows.length ? await Promise.all(rows.map(async (popup) => {
          const status = popupStatus(popup, now);
          const { image_path: imagePath, ...fields } = popup;
          return <details key={popup.id} className="house-admin-card rounded-xl border border-white/10">
            <summary className="cursor-pointer px-4 py-3">
              <span className="font-semibold">{popup.name}</span>
              <span className={`ml-3 rounded-full px-2 py-1 text-xs ${status === "Activo" ? "bg-emerald-950 text-emerald-200" : "bg-slate-700 text-slate-100"}`}>{status}</span>
            </summary>
            {account.casino.status === "active" && <WelcomePopupEditor key={popup.version}
              popup={{ ...fields, imageUrl: await welcomePopupImage(account.casino.id, { id: popup.id, image_path: imagePath }) }} />}
          </details>;
        })) : <p className="text-sm text-slate-300">Todavía no hay anuncios guardados.</p>}
      </>}
    </section>;
  }}</HouseGate>;
}
