"use client";
import { useState } from "react";
import type { SlotGame, SlotTheme } from "@homebet/proveedores/catalog";
import { FREE_SPINS_AWARD } from "@homebet/proveedores/engine";
import { slotEngineProfile } from "@/lib/slot-engine-profile";
import { slotSymbolStyle } from "@/lib/slot-visual-profile";
export function SlotEditionRules({ game, theme, bet, format, cashJackpot = false }: { game: SlotGame; theme: SlotTheme; bet: number; format: (cents: number) => string; cashJackpot?: boolean }) {
  const engine = slotEngineProfile(game);
  const PAYLINES = engine.paylines, PAYTABLE = engine.paytable;
  const jokers = (game.themeSlug ?? game.slug) === "bufon-de-onix";
  const paySymbols = PAYTABLE.map((_, symbol) => symbol);
  const [page, setPage] = useState(0);
  const pageSize = engine.rows === 5 ? 10 : PAYLINES.length;
  const pages = Math.ceil(PAYLINES.length / pageSize);
  const currentPage = Math.min(page, pages - 1);
  const firstLine = currentPage * pageSize;
  const [tab, setTab] = useState<"pays" | "lines" | "features">("pays");
  return <>
    <h2 className="font-bold">{jokers ? "Reglas del juego" : `Edición ${engine.edition} · Reglas y pagos`}</h2>
    <p className="slot-rules-intro">{engine.rules}</p>
    <p className="slot-edition-bet-note">Los multiplicadores se aplican a la <strong>apuesta total: {format(bet)} fichas</strong>. No se divide entre {PAYLINES.length} ni se cobra por línea.</p>
    <div className="slot-edition-rule-tabs" role="group" aria-label="Contenido de las reglas">
      <button type="button" aria-pressed={tab === "pays"} onClick={() => setTab("pays")}>Pagos</button>
      <button type="button" aria-pressed={tab === "lines"} onClick={() => setTab("lines")}>{PAYLINES.length} líneas</button>
      <button type="button" aria-pressed={tab === "features"} onClick={() => setTab("features")}>Funciones</button>
    </div>
    {tab === "pays" && jokers ? <div className="jokers-rules-payouts">
      {paySymbols.toReversed().map((symbol) => <div key={symbol} className="jokers-rules-payout" role="group" aria-label={game.symbols[symbol]}>
        <span aria-hidden="true" className="slot-symbol jokers-rules-payout-symbol" style={slotSymbolStyle(game, symbol)} />
        <ul className="jokers-rules-payout-amounts">
          {engine.counts.map((count, index) => ({ count, multiplier: PAYTABLE[symbol][index] })).reverse().map(({ count, multiplier }) =>
            multiplier > 0 && <li key={count}>
              <span>{count}<span aria-hidden="true"> –</span><span className="sr-only"> iguales:</span></span>
              <strong>{format(bet * multiplier)}<span className="sr-only"> fichas</span></strong>
            </li>
          )}
        </ul>
      </div>)}
    </div> : tab === "pays" ? <div className="slot-pay-table slot-edition-paytable">
      {paySymbols.map((symbol) => <div key={symbol} className="slot-pay-card">
        <span role="img" aria-label={game.symbols[symbol]} className="slot-symbol slot-pay-symbol" style={slotSymbolStyle(game, symbol)} />
        <p className="slot-pay-name">{game.symbols[symbol]}</p>
        {engine.counts.map((count, index) => {
          const multiplier = PAYTABLE[symbol][index];
          return <div key={count} className="slot-edition-pay-row">
            <strong>{count} · {multiplier ? `${multiplier}×` : "—"}</strong><span>{multiplier ? format(bet * multiplier) : "—"}</span>
          </div>;
        })}
      </div>)}
    </div> : tab === "lines" ? <div className={jokers ? "jokers-rule-lines" : "slot-edition-lines"} role="group" aria-label={`Recorrido de las ${PAYLINES.length} líneas fijas`}>
      {PAYLINES.slice(firstLine, firstLine + pageSize).map((line, offset) => {
        const number = firstLine + offset + 1;
        const label = `Línea ${number}: filas ${line.map(cell => Math.floor(cell / engine.columns) + 1).join(", ")}`;
        const cells = engine.columns * engine.rows;
        if (jokers) return <div className="jokers-rule-line" key={number}>
          <span aria-hidden="true">{number}</span>
          <div className="jokers-rule-line-grid" role="img" aria-label={label}>
            {Array.from({ length: cells }, (_, cell) => <span key={cell} data-active={line.includes(cell) || undefined} />)}
          </div>
        </div>;
        return <div key={number}><span>{number}</span><svg viewBox={`0 0 ${engine.columns * 10} ${engine.rows * 10}`} role="img" aria-label={label}>
          {Array.from({ length: cells }, (_, cell) => <circle key={cell} cx={cell % engine.columns * 10 + 5} cy={Math.floor(cell / engine.columns) * 10 + 5} r="1.2" fill="#ffffff40" />)}
          <polyline points={line.map(cell => `${cell % engine.columns * 10 + 5},${Math.floor(cell / engine.columns) * 10 + 5}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg></div>;
      })}
    </div> : jokers ? <div className="slot-edition-specials">
      <p><strong>Joker (comodín).</strong> Reemplaza a los seis símbolos normales. También tiene su propio premio por 3, 4 o 5 Jokers consecutivos en una línea, desde el primer rodillo. Se acredita el premio más alto de cada línea y se suman los premios de todas las líneas ganadoras.</p>
      <p><strong>{theme.bonus.title}.</strong> Se activa con 3 o más Jokers consecutivos desde el primer rodillo en una línea ganadora, o con 3 Jokers repartidos por la grilla en un giro sin premio de línea. Antes de volver a girar, elegí uno de los tres Jokers para revelar un premio de 1× a 5× la apuesta de ese giro. El importe se fija al activarse el bono. Si el giro también pagó por línea, cobrás ambos premios.</p>
      <p><strong>Corona Bonus.</strong> Paga según la tabla con 3, 4 o 5 coronas consecutivas en una línea activa desde el primer rodillo. Cada posición debe tener una corona. Joker’s Swells no otorga giros gratis.</p>
      {cashJackpot && <p><strong>Jackpot.</strong> Tres o más Coronas Bonus en cualquier posición de los rodillos abren un tablero 5×3. Elegí una casilla por vez hasta revelar tres del mismo nivel. El multiplicador se aplica a la apuesta del giro. Si también ganaste por línea, se suman ambos premios.</p>}
    </div> : <div className="slot-edition-specials">
      <p><strong>WILD:</strong> sustituye símbolos normales y se toma el mayor pago de cada línea. Tres WILD activan «{theme.bonus.title}», con un premio de 1× a 5× fijado antes de elegir.</p>
      <p><strong>Giros gratis:</strong> Tres sellos en cualquier posición dan {FREE_SPINS_AWARD} giros con la apuesta y RTP que los activaron. No se descuentan fichas ni se reactivan funciones durante esos giros.</p>
    </div>}
    {tab === "lines" && pages > 1 && <div className="slot-edition-line-pages"><button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} aria-label="Ver líneas anteriores">Anterior</button><span aria-live="polite">{firstLine + 1}–{Math.min(firstLine + pageSize, PAYLINES.length)} de {PAYLINES.length}</span><button type="button" disabled={currentPage === pages - 1} onClick={() => setPage(currentPage + 1)} aria-label="Ver líneas siguientes">Siguiente</button></div>}
    {!(jokers && tab === "features") && <p className="slot-pay-caption">{tab === "pays" ? jokers ? "Símbolos iguales · premio en fichas" : "Cada fila indica cantidad · multiplicador y premio en fichas." : tab === "lines" ? `Las ${PAYLINES.length} líneas están incluidas en cada giro.` : "Durante los giros gratis no se vuelven a activar bonos ni giros gratis."}</p>}
  </>;
}
