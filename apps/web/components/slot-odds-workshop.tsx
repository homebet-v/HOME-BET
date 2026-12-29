"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { newSession, settleBonus, type SlotSession } from "@homebet/proveedores/engine";
import { cashJackpotAverageMultiplier, isCashJackpotTrigger } from "@homebet/proveedores/jokers-cash-jackpot";
import { jokersCashJackpotSlugs } from "@homebet/proveedores/catalog";
import {
  baseOdds, comboShare, fixedRtp, MAX_ONE_IN, MAX_RTP_BPS, MIN_RTP_BPS, validateOdds,
  type SlotCombo, type SlotOddsPlan, type SlotOddsTable,
} from "@homebet/proveedores/odds";
import { pilotMechanics, slotEngineProfile } from "@/lib/slot-engine-profile";
import { oddsGameBySlug } from "@/lib/slot-odds-catalog";
import { publishSlotOdds, restoreSlotOdds } from "@/lib/slot-odds-actions";

export type OddsVersionView = { version: number; odds: Record<string, number>; rtpBps: number; note: string; createdAt: string; author: string | null };
export type OddsGameView = { slug: string; name: string; inCatalog: boolean; versions: OddsVersionView[] };

const number = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 });
const percent = (value: number, digits = 2) => `${value.toLocaleString("es-PY", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
const day = new Intl.DateTimeFormat("es-PY", { dateStyle: "short", timeStyle: "short", timeZone: "America/Asuncion" });
const card = "rounded-2xl border border-white/10 bg-white/[0.02]";
const field = "rounded-lg border border-white/15 bg-black/30 px-3 text-sm text-white tabular-nums";
const SIM_SPINS = 200_000;

function parseOneIn(text: string) {
  const value = Number(text.replace(",", "."));
  return Number.isFinite(value) && value >= 1 && value <= MAX_ONE_IN && Math.round(value * 100) / 100 === value ? value : null;
}

/** A stored table that still fits the engine, or null. */
function usable(table: SlotOddsTable, odds: Record<string, number> | undefined) {
  if (!odds) return null;
  try { validateOdds(table, odds); return odds; } catch { return null; }
}

/** The odds editor of one slot: table, quick adjust, simulator, publish and versions. */
export function GameOdds({ view }: { view: OddsGameView }) {
  const router = useRouter();
  const game = oddsGameBySlug(view.slug)!;
  const profile = useMemo(() => slotEngineProfile(game), [game]);
  const table = profile.odds;
  const base = useMemo(() => baseOdds(table), [table]);
  const localRtp = process.env.NODE_ENV === "development" && game.slug === "chilli-heat"
    ? validateOdds(table, base).rtpBps / 100 : null;
  const current = view.versions[0];
  const published = usable(table, current?.odds) ?? base;
  const broken = Boolean(current) && !usable(table, current?.odds);
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(table.combos.map(combo => [combo.id, String(published[combo.id])])));
  const [manual, setManual] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState(String((current?.rtpBps ?? 9600) / 100));
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const [simulation, setSimulation] = useState<SimResult | null>(null);
  const [simProgress, setSimProgress] = useState<number | null>(null);
  const simRun = useRef(0);

  const mechanic = Object.hasOwn(pilotMechanics, game.slug) ? pilotMechanics[game.slug as keyof typeof pilotMechanics].kind : null;
  const maxPays = Math.max(...table.combos.map(combo => combo.pays));
  const values = Object.fromEntries(table.combos.map(combo => [combo.id, parseOneIn(draft[combo.id] ?? "")]));
  const complete = table.combos.every(combo => values[combo.id] !== null);
  const odds = complete ? values as Record<string, number> : null;
  let plan: SlotOddsPlan | null = null;
  let problem = complete ? "" : "Hay combinaciones vacías o fuera de rango. Corregilas para publicar.";
  if (odds) {
    try { plan = validateOdds(table, odds); } catch (error) { problem = error instanceof Error ? error.message : "La tabla no es válida."; }
  }
  const shares = table.combos.map(combo => values[combo.id] ? comboShare(combo, values[combo.id]!) * 100 : 0);
  const features = fixedRtp(table.fixed) * 100;
  const rtp = shares.reduce((sum, share) => sum + share, features);
  const hits = table.combos.reduce((sum, combo) => sum + (values[combo.id] ? 1 / values[combo.id]! : 0), 0);
  const top = table.combos.reduce((best, combo) => combo.pays > best.pays || (combo.pays === best.pays && combo.count > best.count) ? combo : best);
  const big = table.combos.reduce((sum, combo, index) => sum + (combo.pays * 2 >= maxPays ? shares[index] : 0), 0);
  const bigShare = rtp > 0 ? big / rtp * 100 : 0;
  const edited = table.combos.some(combo => (values[combo.id] ?? NaN) !== published[combo.id]);
  const maxShare = Math.max(...shares, 0.0001);
  const symbolName = (combo: SlotCombo) => game.symbols[combo.symbol] ?? `Símbolo ${combo.symbol + 1}`;
  const comboLabel = (combo: SlotCombo) => mechanic === "forge" ? "Fusión" : mechanic === "cluster" ? "Grupo" : `×${combo.count}`;

  function edit(id: string, text: string) {
    setDraft(old => ({ ...old, [id]: text }));
    setManual(old => new Set(old).add(id));
    setMessage("");
  }

  function rebalance() {
    const goal = Number(target.replace(",", "."));
    if (!(goal * 100 >= MIN_RTP_BPS && goal * 100 <= MAX_RTP_BPS)) { setMessage("Elegí un RTP objetivo entre 80% y 98%."); return; }
    if (!odds) { setMessage("Completá la tabla antes de ajustar."); return; }
    // Keep the top prizes and every row typed by hand; spread the rest.
    const locked = (combo: SlotCombo) => manual.has(combo.id) || combo.pays * 2 >= maxPays;
    const fixedShare = table.combos.reduce((sum, combo, index) => sum + (locked(combo) ? shares[index] : 0), features);
    const free = table.combos.reduce((sum, combo, index) => sum + (locked(combo) ? 0 : shares[index]), 0);
    const factor = (goal - fixedShare) / free;
    if (!(free > 0) || !(factor > 0)) { setMessage("Con los premios fijos no se llega a ese RTP. Bajá la frecuencia de los premios grandes."); return; }
    setDraft(old => Object.fromEntries(table.combos.map(combo => [combo.id, locked(combo) ? old[combo.id]
      : String(Math.min(MAX_ONE_IN, Math.max(1, Math.round(odds[combo.id] / factor * 100) / 100)))])));
    setMessage(`Listo: los premios chicos salen ${factor > 1 ? "más" : "menos"} seguido. Quedaron fijos los premios más altos y las filas que editaste a mano. Revisá la tabla antes de publicar.`);
  }

  function reset(source: "published" | "original") {
    const odds = source === "original" ? base : published;
    simRun.current++;
    setSimulation(null);
    setSimProgress(null);
    setDraft(Object.fromEntries(table.combos.map(combo => [combo.id, String(odds[combo.id])])));
    setManual(new Set());
    setTarget(String(source === "original" ? localRtp : (current?.rtpBps ?? 9600) / 100));
    setMessage("");
  }

  function publish() {
    if (!odds || !plan) return;
    startTransition(async () => {
      const result = await publishSlotOdds(view.slug, odds, note);
      setMessage(result.message);
      if (result.ok) { setNote(""); setManual(new Set()); router.refresh(); }
    });
  }

  function restore(version: number) {
    startTransition(async () => {
      const result = await restoreSlotOdds(view.slug, version);
      setMessage(result.message);
      if (result.ok) router.refresh();
    });
  }

  function simulate() {
    if (!plan) return;
    const run = ++simRun.current;
    const state = newSim();
    const cash = jokersCashJackpotSlugs.has(view.slug);
    const bet = profile.bets[0];
    let session = newSession(2 ** 50);
    setSimulation(null);
    setSimProgress(0);
    const step = () => {
      if (run !== simRun.current) return;
      try {
        for (let index = 0; index < 10_000 && state.spins < SIM_SPINS; index++) session = simSpin(session, profile.spin, bet, plan!, cash, state);
      } catch (error) {
        setSimProgress(null);
        setMessage(error instanceof Error ? error.message : "No se pudo simular.");
        return;
      }
      if (state.spins < SIM_SPINS) { setSimProgress(state.spins / SIM_SPINS); setTimeout(step, 0); return; }
      setSimProgress(null);
      setSimulation({ ...state, rtpBps: plan!.rtpBps });
    };
    setTimeout(step, 0);
  }

  const inRange = rtp * 100 >= MIN_RTP_BPS && rtp * 100 <= MAX_RTP_BPS;
  const canPublish = view.inCatalog && Boolean(plan) && (edited || broken) && !pending;
  return <div className="flex flex-col gap-5">
    {!view.inCatalog && <p role="status" className="rounded-xl border border-amber-300/30 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">Este juego todavía no está en el catálogo de Home. Podés armar y simular la tabla, pero no publicarla.</p>}
    {broken && <p role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-100">La versión publicada ya no corresponde al motor de este juego, y el juego no acepta giros hasta que publiques una tabla nueva. Abajo está la tabla original del motor.</p>}

    <section aria-label="Resumen" className="flex flex-wrap gap-3">
      <Stat label="RTP total" value={complete ? percent(rtp) : "—"} hint={inRange ? `Publicada: ${percent((current?.rtpBps ?? 9600) / 100)}${current ? ` · v${current.version}` : " · tabla original"}` : "Fuera del rango 80% – 98%"} alert={!inRange} />
      <Stat label="Gana algo" value={hits > 0 ? `1 de ${number.format(1 / hits)}` : "—"} hint="giros, sin contar giros gratis ni bonus" />
      <Stat label={`Premio mayor · ${symbolName(top)} ${comboLabel(top)} (${whole.format(top.pays)}×)`} value={values[top.id] ? `1 de ${whole.format(values[top.id]!)}` : "—"} hint="giros, para todas las apuestas" />
      <Stat label="Volatilidad (orientativa)" value={bigShare > 22 ? "Alta" : bigShare > 12 ? "Media" : "Baja"} hint={`${percent(bigShare, 0)} del RTP sale de los premios más altos`} />
    </section>

    <div className="flex flex-wrap items-start gap-5">
      <section aria-labelledby="odds-table" className={`${card} min-w-0 flex-[999_1_640px] overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <h2 id="odds-table" className="font-semibold">Tabla de combinaciones · {game.name}</h2>
          <button type="button" onClick={() => reset("published")} className="min-h-9 rounded-lg border border-white/15 px-3 text-xs hover:bg-white/10">Volver a la versión publicada</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-white/[0.03] text-xs text-zinc-400">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-left font-semibold">Combinación</th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">Paga</th>
                <th scope="col" className="px-3 py-2.5 text-left font-semibold">Sale 1 vez cada</th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">Probabilidad</th>
                <th scope="col" className="px-4 py-2.5 text-left font-semibold">Aporta al RTP</th>
              </tr>
            </thead>
            <tbody>
              {table.combos.map((combo, index) => {
                const value = values[combo.id];
                const changed = (value ?? NaN) !== published[combo.id];
                const name = `${symbolName(combo)} ${comboLabel(combo)}`;
                return <tr key={combo.id} className={`border-t border-white/5 ${value === null ? "bg-red-500/10" : changed ? "bg-amber-300/[0.06]" : ""}`}>
                  <th scope="row" className="px-4 py-2 text-left font-medium">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex min-w-9 justify-center rounded-md bg-white/10 px-1.5 py-0.5 text-xs font-bold">{comboLabel(combo)}</span>
                      <span>{symbolName(combo)}</span>
                      {changed && <span className="text-[11px] text-amber-200">editado</span>}
                      {combo.featureValue > 0 && <span className="text-[11px] text-zinc-400">+ bonus</span>}
                    </span>
                  </th>
                  <td className="px-3 py-2 text-right tabular-nums">{whole.format(combo.pays)}×</td>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-1.5">
                      <input type="text" inputMode="decimal" value={draft[combo.id] ?? ""} onChange={event => edit(combo.id, event.target.value)}
                        aria-label={`Cada cuántos giros sale ${name}`} aria-invalid={value === null}
                        className={`${field} min-h-9 w-28 ${value === null ? "border-red-400" : ""}`} />
                      <span className="text-xs text-zinc-400">giros</span>
                      {changed && <button type="button" aria-label={`Volver ${name} al valor publicado`} onClick={() => edit(combo.id, String(published[combo.id]))}
                        className="inline-flex size-8 items-center justify-center rounded-md border border-white/15 text-zinc-300 hover:bg-white/10">
                        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>
                      </button>}
                    </span>
                    {value === null && <span className="mt-1 block text-xs text-red-200">Entre 1 y {whole.format(MAX_ONE_IN)}, hasta dos decimales. No puede quedar en 0%: si no querés que salga, se saca de la tabla de pagos.</span>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-zinc-300">{value ? percent(100 / value, value > 1000 ? 4 : 2) : "—"}</td>
                  <td className="px-4 py-2">
                    <span className="flex items-center gap-2.5">
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/10"><span className={`block h-full rounded-full ${combo.pays * 2 >= maxPays ? "bg-pink-400" : "bg-violet-500"}`} style={{ width: `${Math.round(shares[index] / maxShare * 100)}%` }} /></span>
                      <span className="w-16 text-right tabular-nums">{percent(shares[index])}</span>
                    </span>
                  </td>
                </tr>;
              })}
            </tbody>
            <tfoot className="border-t border-white/15">
              <tr>
                <th scope="row" className="px-4 py-2.5 text-left font-medium text-zinc-300">Giros gratis, bonus y pozo al azar</th>
                <td className="px-3 py-2.5 text-right text-zinc-500">—</td>
                <td className="px-3 py-2.5 text-xs text-zinc-400">Fijo en este motor</td>
                <td className="px-3 py-2.5 text-right text-zinc-500">—</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{percent(features)}</td>
              </tr>
              <tr className="bg-white/[0.03]">
                <th scope="row" className="px-4 py-3 text-left font-bold">RTP total</th>
                <td />
                <td className="px-3 py-3 text-xs text-zinc-400">Debe quedar entre 80% y 98%</td>
                <td />
                <td className={`px-4 py-3 text-right text-base font-bold tabular-nums ${inRange ? "" : "text-red-300"}`}>{complete ? percent(rtp) : "—"}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-4">
        <section aria-labelledby="odds-adjust" className={`${card} flex flex-col gap-3 p-4`}>
          <h2 id="odds-adjust" className="font-semibold">Ajuste rápido</h2>
          {localRtp !== null && <div className="grid gap-1">
            <button type="button" onClick={() => reset("original")} className="min-h-10 rounded-lg border border-violet-400/50 text-sm font-semibold hover:bg-violet-400/10">
              Cargar tabla original · {percent(localRtp)}
            </button>
            <p className="text-xs text-zinc-400">Reemplaza el borrador de esta pestaña. Podés simular los giros sin publicar.</p>
          </div>}
          <p className="text-xs leading-5 text-zinc-400">Deja fijos los premios más altos y las filas que editaste a mano, y reparte el resto para llegar al RTP que elijas.</p>
          <label className="flex flex-col gap-1 text-xs text-zinc-300">RTP objetivo (%)
            <input type="text" inputMode="decimal" value={target} onChange={event => setTarget(event.target.value)} className={`${field} min-h-10`} />
          </label>
          <button type="button" onClick={rebalance} className="min-h-11 rounded-lg bg-violet-600 text-sm font-semibold hover:bg-violet-700">Ajustar premios chicos</button>
        </section>

        <section aria-labelledby="odds-sim" className={`${card} flex flex-col gap-3 p-4`}>
          <h2 id="odds-sim" className="font-semibold">Cada 1.000.000 de fichas apostadas</h2>
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 text-sm">
            <dt className="text-zinc-400">El juego paga</dt><dd className="text-right tabular-nums">{complete ? `${whole.format(rtp * 10_000)} fichas` : "—"}</dd>
            <dt className="text-zinc-400">Queda para la casa</dt><dd className="text-right font-bold tabular-nums text-emerald-300">{complete ? `${whole.format((100 - rtp) * 10_000)} fichas` : "—"}</dd>
          </dl>
          <button type="button" disabled={!plan || simProgress !== null} onClick={simulate} className="min-h-10 rounded-lg border border-white/15 text-sm hover:bg-white/10 disabled:opacity-50">
            {simProgress !== null ? `Simulando… ${Math.round(simProgress * 100)}%` : `Simular ${whole.format(SIM_SPINS)} giros con el motor`}
          </button>
          {simulation && <SimSummary result={simulation} />}
          <p className="text-[11px] leading-5 text-zinc-500">La simulación corre el motor real con esta tabla, en tu navegador. Con premios muy grandes y raros, el resultado puede alejarse del RTP calculado: es la volatilidad, no un error.</p>
        </section>

        <section aria-labelledby="odds-publish" className={`${card} flex flex-col gap-3 p-4`}>
          <h2 id="odds-publish" className="font-semibold">Publicar</h2>
          <ul className="list-disc space-y-1 pl-5 text-xs leading-5 text-zinc-300">
            <li>Misma tabla para todas las apuestas y todas las casas.</li>
            <li>Vale desde el próximo giro. Los giros gratis siempre pagan el 100%.</li>
            <li>El jugador ve el RTP nuevo al pie del juego.</li>
            <li>Queda en la lista de versiones, con autor y fecha.</li>
          </ul>
          <label className="flex flex-col gap-1 text-xs text-zinc-300">Nota (opcional)
            <input type="text" maxLength={200} value={note} onChange={event => setNote(event.target.value)} className={`${field} min-h-10`} />
          </label>
          {problem && <p role="alert" className="text-xs text-red-200">{problem}</p>}
          <button type="button" disabled={!canPublish} onClick={publish} className="min-h-11 rounded-lg bg-violet-600 text-sm font-semibold hover:bg-violet-700 disabled:bg-zinc-700 disabled:text-zinc-300">
            {pending ? "Guardando…" : `Publicar versión ${(current?.version ?? 0) + 1}`}
          </button>
          {message && <p role="status" className="text-xs text-violet-200">{message}</p>}
        </section>

        <section aria-labelledby="odds-versions" className={`${card} flex flex-col gap-3 p-4`}>
          <h2 id="odds-versions" className="font-semibold">Versiones</h2>
          {view.versions.length === 0
            ? <p className="text-xs text-zinc-400">Todavía no se publicó ninguna tabla: el juego usa la tabla original del motor (96%).</p>
            : <ol className="flex flex-col gap-2 text-xs">
              {view.versions.slice(0, 12).map((item, index) => <li key={item.version} className="flex items-start justify-between gap-2 border-b border-white/5 pb-2 last:border-0">
                <span className="min-w-0">
                  <span className="font-semibold">v{item.version} · {percent(item.rtpBps / 100)}</span>{index === 0 && <span className="text-emerald-300"> · en uso</span>}
                  <span className="block text-zinc-400">{day.format(new Date(item.createdAt))}{item.author ? ` · ${item.author}` : ""}</span>
                  {item.note && <span className="block text-zinc-500">{item.note}</span>}
                </span>
                {index > 0 && <button type="button" disabled={pending} onClick={() => restore(item.version)} className="min-h-8 shrink-0 rounded-md border border-white/15 px-2.5 hover:bg-white/10 disabled:opacity-50">Restaurar</button>}
              </li>)}
            </ol>}
        </section>
      </aside>
    </div>
  </div>;
}

function Stat({ label, value, hint, alert = false }: { label: string; value: string; hint: string; alert?: boolean }) {
  return <div className={`${card} flex min-w-0 flex-[1_1_220px] flex-col gap-1 p-4 ${alert ? "!border-red-400/60" : ""}`}>
    <span className="text-xs text-zinc-400">{label}</span>
    <strong className={`text-3xl font-bold tabular-nums ${alert ? "text-red-300" : ""}`}>{value}</strong>
    <span className="text-xs text-zinc-400">{hint}</span>
  </div>;
}

type SimState = { spins: number; paidSpins: number; staked: number; paid: number; wins: number; maxWin: number; streak: number; longestStreak: number; bet: number };
type SimResult = SimState & { rtpBps: number };
const newSim = (): SimState => ({ spins: 0, paidSpins: 0, staked: 0, paid: 0, wins: 0, maxWin: 0, streak: 0, longestStreak: 0, bet: 0 });

function simSpin(session: SlotSession, spin: (session: SlotSession, bet: number, rtp: number, plan?: SlotOddsPlan) => SlotSession,
  bet: number, plan: SlotOddsPlan, cash: boolean, state: SimState) {
  const free = session.freeSpins > 0;
  let next = spin(session, bet, 9600, plan);
  const round = next.lastRound!;
  let won = round.payoutCents;
  if (next.pendingBonus) { won += next.pendingBonus.rewardCents; next = settleBonus(next); }
  if (cash && isCashJackpotTrigger(round)) won += round.betCents * cashJackpotAverageMultiplier;
  state.spins += 1;
  state.bet = bet;
  state.paid += won;
  state.maxWin = Math.max(state.maxWin, won / round.betCents);
  if (!free) {
    state.paidSpins += 1;
    state.staked += bet;
    if (won > 0) { state.wins += 1; state.streak = 0; } else { state.streak += 1; state.longestStreak = Math.max(state.longestStreak, state.streak); }
  }
  return next;
}

function SimSummary({ result }: { result: SimResult }) {
  return <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 rounded-lg bg-black/25 p-3 text-xs">
    <dt className="text-zinc-400">RTP simulado</dt><dd className="text-right font-bold tabular-nums">{percent(result.paid / result.staked * 100)} <span className="font-normal text-zinc-500">(tabla {percent(result.rtpBps / 100)})</span></dd>
    <dt className="text-zinc-400">Ganó algo</dt><dd className="text-right tabular-nums">1 de {number.format(result.paidSpins / Math.max(1, result.wins))} giros</dd>
    <dt className="text-zinc-400">Premio más alto</dt><dd className="text-right tabular-nums">{whole.format(result.maxWin)}× la apuesta</dd>
    <dt className="text-zinc-400">Racha más larga sin ganar</dt><dd className="text-right tabular-nums">{whole.format(result.longestStreak)} giros</dd>
  </dl>;
}
