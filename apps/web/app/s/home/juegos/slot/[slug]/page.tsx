import Link from "next/link";
import { notFound } from "next/navigation";
import { baseOdds, validateOdds } from "@homebet/proveedores/odds";
import { GameOdds } from "@/components/slot-odds-workshop";
import { GameShowcasePicker } from "@/components/game-showcase-picker";
import { GameSoundFields } from "@/components/game-sound-fields";
import { JokersFrameFields } from "@/components/jokers-frame-fields";
import { SlotDemoLauncher } from "@/components/slot-demo-launcher";
import { SlotLayoutPicker } from "@/components/slot-layout-picker";
import { TallerGameTabs, type TallerTab } from "@/components/taller-game-tabs";
import { listGameSounds } from "@/lib/game-sound-store";
import { homeSession } from "@/lib/platform";
import { slotEngineProfile } from "@/lib/slot-engine-profile";
import { tallerGameData } from "@/lib/taller-data";
import { familyLabels, tallerEditionLabel, tallerFamilyOf, tallerGame } from "@/lib/taller-library";

type Params = { slug: string };
type Query = { pestana?: string | string[] };
const tabs: TallerTab[] = ["resumen", "probabilidades", "apariencia", "sonido", "publicacion"];
const card = "rounded-2xl border border-[#2c263b] bg-[#191823]";
const whole = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 });
const day = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion" });
const percent = (bps: number) => `${(bps / 100).toFixed(2).replace(".", ",")}%`;
const statusLabel = { published: "En catálogo", draft: "En taller", retired: "Retirado" } as const;

export async function generateMetadata({ params }: { params: Promise<Params> }) {
  const game = tallerGame((await params).slug);
  return { title: `${game?.name ?? "Juego"} · Taller · Homebet` };
}

export default async function TallerGamePage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<Query> }) {
  const [{ slug }, query, session] = await Promise.all([params, searchParams, homeSession()]);
  if (!session) return null;
  const game = tallerGame(slug);
  if (!game) notFound();
  const [data, sounds] = await Promise.all([tallerGameData(session.auth, game.slug), listGameSounds()]);
  const profile = slotEngineProfile(game);
  const family = tallerFamilyOf(game);
  const jokers = (game.themeSlug ?? game.slug) === "bufon-de-onix";
  const current = data.versions[0];
  let valid = true;
  try { if (current) validateOdds(profile.odds, current.odds); } catch { valid = false; }
  const odds = current && valid ? current.odds : baseOdds(profile.odds);
  const top = profile.odds.combos.reduce((best, combo) => combo.pays > best.pays || (combo.pays === best.pays && combo.count > best.count) ? combo : best);
  const topName = `${game.symbols[top.symbol] ?? `Símbolo ${top.symbol + 1}`} ×${top.count}`;
  const bets = profile.bets.map(cents => cents / 100);
  const soundSet = sounds[game.slug];
  const loadedSounds = soundSet ? [soundSet.music, soundSet.reels, soundSet.win].filter(Boolean).length : 0;
  const status = data.status ?? "draft";
  const initial = tabs.find(tab => tab === query.pestana) ?? "resumen";

  const checklist: { ok: boolean; text: string }[] = [
    { ok: valid, text: !valid ? "Probabilidades: la tabla publicada ya no corresponde al motor; el juego no acepta giros." : current ? `Probabilidades: tabla v${current.version}, ${percent(current.rtpBps)}` : "Probabilidades: usa la tabla original del motor (96%)" },
    { ok: loadedSounds === 3, text: loadedSounds === 3 ? "Sonido: música, rodillos y premio cargados" : `Sonido: ${loadedSounds} de 3 cargados` },
    { ok: data.id !== null, text: data.id ? `Catálogo: ${statusLabel[status]}` : "Catálogo: todavía no está en la base de Home" },
  ];

  const summary = <div className="flex flex-col gap-4">
    <section aria-label="Datos clave" className="flex flex-wrap gap-3">
      <Stat label="RTP publicado" value={valid ? percent(current?.rtpBps ?? 9600) : "—"} hint={current ? `Tabla v${current.version}` : "Tabla original del motor"} />
      <Stat label="Premio mayor" value={`${topName} · ${whole.format(top.pays)}×`} hint={`Sale 1 de cada ${whole.format(odds[top.id])} giros`} />
      <Stat label="Apuestas" value={`${whole.format(bets[0])} – ${whole.format(bets.at(-1)!)}`} hint="fichas por giro" />
      <Stat label="Casas que lo tienen activo" value={String(data.activeHouses)} hint="Cada casa lo activa desde su panel" />
    </section>
    <div className="flex flex-wrap items-start gap-4">
      <section aria-labelledby="checklist" className={`${card} flex min-w-0 flex-[1_1_420px] flex-col gap-3 p-5`}>
        <h2 id="checklist" className="font-semibold">Estado del juego</h2>
        <ul className="flex flex-col gap-2.5 text-sm">
          {checklist.map(item => <li key={item.text} className="flex items-start gap-2.5">
            <span aria-hidden="true" className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold ${item.ok ? "bg-emerald-400/20 text-emerald-200" : "bg-amber-300/20 text-amber-200"}`}>{item.ok ? "✓" : "!"}</span>
            <span><span className="sr-only">{item.ok ? "Listo: " : "Revisar: "}</span>{item.text}</span>
          </li>)}
        </ul>
      </section>
      <section aria-labelledby="changes" className={`${card} flex min-w-0 flex-[1_1_420px] flex-col gap-3 p-5`}>
        <h2 id="changes" className="font-semibold">Últimas tablas publicadas</h2>
        {data.versions.length ? <ol className="flex flex-col gap-2.5 text-sm">
          {data.versions.slice(0, 4).map(item => <li key={item.version} className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
            <span>v{item.version} · {percent(item.rtpBps)}{item.note ? ` · ${item.note}` : ""}</span>
            <span className="text-[#a5a0b9]">{day.format(new Date(item.createdAt))}{item.author ? ` · ${item.author}` : ""}</span>
          </li>)}
        </ol> : <p className="text-sm text-[#b9b3c9]">Todavía no se publicó ninguna tabla para este juego.</p>}
      </section>
    </div>
  </div>;

  const look = <div className="flex flex-wrap items-start gap-4">
    <section aria-labelledby="layout" className={`${card} flex min-w-0 flex-[1_1_360px] flex-col gap-3 p-5`}>
      <h2 id="layout" className="font-semibold">Distribución de la pantalla</h2>
      <SlotLayoutPicker slug={game.slug} />
      <p className="text-xs leading-5 text-[#a5a0b9]">La distribución se guarda en este navegador. Comparala en la vista móvil.</p>
    </section>
    {jokers && <section aria-label="Marco del rodillo" className={`${card} min-w-0 flex-[2_1_520px] p-5`}><JokersFrameFields game={game} /></section>}
  </div>;

  const sound = <section aria-labelledby="sound" className={`${card} flex max-w-3xl flex-col gap-3 p-5`}>
    <h2 id="sound" className="font-semibold">Sonido</h2>
    <p className="text-xs leading-5 text-[#a5a0b9]">Música de fondo, el sonido de los rodillos y el de cada jugada ganada.</p>
    <GameSoundFields slug={game.slug} sounds={soundSet} />
  </section>;

  const publish = <section aria-labelledby="publish" className={`${card} flex max-w-3xl flex-col gap-4 p-5`}>
    <h2 id="publish" className="font-semibold">Publicación</h2>
    <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2.5 text-sm">
      <dt className="text-[#a5a0b9]">Estado</dt><dd>{data.id ? statusLabel[status] : "No está en la base de Home"}</dd>
      <dt className="text-[#a5a0b9]">Versión del juego</dt><dd className="tabular-nums">{game.version}</dd>
      <dt className="text-[#a5a0b9]">Probabilidades</dt><dd>{current ? `Tabla v${current.version} · ${percent(current.rtpBps)}` : "Tabla original · 96,00%"}</dd>
      <dt className="text-[#a5a0b9]">Casas que lo tienen activo</dt><dd className="tabular-nums">{data.activeHouses}</dd>
    </dl>
    <ul className="list-disc space-y-1 pl-5 text-xs leading-5 text-[#b9b3c9]">
      <li>Las probabilidades se publican desde su pestaña y valen desde el próximo giro.</li>
      <li>El juego entra al catálogo con &quot;Publicar catálogo incluido&quot;. Después, cada casa decide si lo activa.</li>
    </ul>
    <Link href="/catalogo" className="inline-flex min-h-11 w-fit items-center rounded-xl border border-[#3a3350] px-4 text-sm hover:bg-white/5">Ir al catálogo</Link>
    <div className="border-t border-[#2c263b] pt-4"><GameShowcasePicker slug={game.slug} current={data.showcase} /></div>
  </section>;

  return <div className="flex flex-col gap-6" data-screen="home-juego">
    <nav aria-label="Ruta" className="flex flex-wrap gap-2 text-xs text-[#a5a0b9]">
      <Link href="/juegos" className="text-violet-200 hover:text-white">Taller</Link><span aria-hidden="true">/</span>
      <span>Slots · {familyLabels[family]}</span><span aria-hidden="true">/</span>
      <span aria-current="page" className="text-white">{game.name}</span>
    </nav>
    <header className="flex flex-wrap items-center gap-5">
      <img src={game.cover} alt="" className="aspect-[3/2] w-40 rounded-xl bg-black/30 object-cover" style={{ imageRendering: game.artStyle === "pixel" ? "pixelated" : "auto" }} />
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-2">
        <h1 className="text-3xl font-bold" style={{ color: game.accent }}>{game.name}</h1>
        <p className="text-sm text-[#b9b3c9]">{game.tagline}</p>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <span className="rounded-full bg-[#2a2638] px-2.5 py-1 text-[#e4dcf5]">Edición {tallerEditionLabel(game)}</span>
          <span className="rounded-full bg-[#2a2638] px-2.5 py-1 text-[#e4dcf5]">{profile.paylines.length} líneas fijas</span>
          <span className="rounded-full bg-[#2a2638] px-2.5 py-1 text-[#e4dcf5]">{familyLabels[family]}</span>
          <span className={`rounded-full border px-2.5 py-1 ${status === "published" ? "border-emerald-300/40 text-emerald-200" : status === "retired" ? "border-white/20 text-zinc-300" : "border-amber-300/40 text-amber-200"}`}>{data.id ? statusLabel[status] : "Fuera del catálogo"}</span>
        </div>
      </div>
    </header>
    <TallerGameTabs initial={initial}
      actions={<SlotDemoLauncher game={game} label="Jugar demo" className="min-h-11 rounded-xl border border-[#3a3350] px-4 text-sm font-semibold text-white hover:bg-white/5" />}
      panels={{
        resumen: summary,
        probabilidades: <GameOdds view={{ slug: game.slug, name: game.name, inCatalog: data.id !== null, versions: data.versions }} />,
        apariencia: look, sonido: sound, publicacion: publish,
      }} />
  </div>;
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return <div className={`${card} flex min-w-0 flex-[1_1_220px] flex-col gap-1 p-4`}>
    <span className="text-xs text-[#a5a0b9]">{label}</span>
    <strong className="text-2xl font-bold tabular-nums">{value}</strong>
    <span className="text-xs text-[#b9b3c9]">{hint}</span>
  </div>;
}
