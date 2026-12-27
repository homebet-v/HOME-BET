import { formatChips } from "./house-chips.ts";

export const telegramKinds = ["deposits", "withdrawals", "verifications", "rollover", "alerts"] as const;
export type TelegramKind = (typeof telegramKinds)[number];

export const telegramKindLabels: Record<TelegramKind, { title: string; help: string }> = {
  deposits: { title: "Cargas", help: "Cada carga nueva con su comprobante, y si se aprobó o rechazó." },
  withdrawals: { title: "Retiros", help: "Cada retiro nuevo con los datos de pago, y si se pagó o rechazó." },
  verifications: { title: "Verificaciones", help: "Jugadores que mandaron sus datos para verificar. Sin fotos del documento." },
  rollover: { title: "Rollover completados", help: "Jugadores que completaron el bono de bienvenida." },
  alerts: { title: "Alertas generales", help: "Tesorería baja, pedidos sin atender, retiros grandes, bloqueos y fallas." },
};

export type NoticeData = Record<string, unknown>;

/** Telegram HTML: only &, < and > need escaping. */
export function escapeTelegram(value: unknown): string {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const cents = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : Number(value ?? 0) || 0);
const chips = (value: unknown) => `${formatChips(Math.trunc(cents(value)))} fichas`;

function player(data: NoticeData, name = "player", number = "player_number") {
  const label = escapeTelegram(text(data[name]) || "Jugador sin nombre");
  return data[number] ? `${label} · ID <code>${escapeTelegram(data[number])}</code>` : label;
}

function lines(...items: (string | false | null | undefined)[]) {
  return items.filter(Boolean).join("\n");
}

function footer(data: NoticeData) {
  return `<i>${escapeTelegram(text(data.house) || "Homebet")}</i>`;
}

function payout(data: NoticeData) {
  if (data.method === "bank") {
    return lines(
      `Banco: ${escapeTelegram(data.bank)}`,
      `Titular: ${escapeTelegram(data.holder)}`,
      `Cuenta: <code>${escapeTelegram(data.account)}</code>`,
      `CI: <code>${escapeTelegram(data.identity)}</code>`,
    );
  }
  if (data.method === "alias") return `Alias: <code>${escapeTelegram(data.identity || data.destination)}</code>`;
  return text(data.destination) ? `Destino: ${escapeTelegram(data.destination)}` : null;
}

const clock = new Intl.DateTimeFormat("es-PY", {
  day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Asuncion",
});

/** "27/12 · 17:04", in Paraguay time. */
function time(value: unknown): string | null {
  const stamp = typeof value === "string" ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(stamp)) return null;
  const parts = Object.fromEntries(clock.formatToParts(new Date(stamp)).map((part) => [part.type, part.value]));
  return `${parts.day}/${parts.month} · ${parts.hour}:${parts.minute}`;
}

const blockedLabels: Record<string, string> = { cuenta: "la cuenta", cargas: "las cargas", retiros: "los retiros" };

/** The text of each notice, and the receipt to attach when there is one. */
export function formatNotice(event: string, data: NoticeData): { text: string; receiptPath: string | null } {
  const number = data.number ? ` #${escapeTelegram(data.number)}` : "";
  const reviewer = text(data.reviewer) ? escapeTelegram(data.reviewer) : null;
  const reason = text(data.reason) ? `Motivo: ${escapeTelegram(data.reason)}` : null;
  const message = (() => {
    switch (event) {
      case "deposit_created": {
        const bonus = cents(data.bonus_cents);
        return lines(
          `🟡 <b>Carga nueva${number}</b>`,
          time(data.created_at) && `🕒 ${time(data.created_at)}`,
          `👤 ${escapeTelegram(text(data.player) || "Jugador sin nombre")}`,
          Boolean(data.player_number) && `🆔 ID <code>${escapeTelegram(data.player_number)}</code>`,
          `💰 Monto: <b>${chips(data.amount_cents)}</b>`,
          bonus > 0 && `🎁 ${escapeTelegram(text(data.bonus) || "Bono")}: +${chips(bonus)}`,
          bonus > 0 && "━━━━━━━━━━━━━━",
          bonus > 0 && `Total a acreditar: <b>${chips(cents(data.amount_cents) + bonus)}</b>`,
          !data.receipt_path && "Sin comprobante adjunto.",
        );
      }
      case "deposit_accepted": return lines(`✅ <b>Carga${number} aprobada</b>`, `Jugador: ${player(data)}`,
        `Monto: <b>${chips(data.amount_cents)}</b>${cents(data.bonus_cents) ? ` + bono ${chips(data.bonus_cents)}` : ""}`,
        reviewer && `Aprobó: ${reviewer}`);
      case "deposit_rejected": return lines(`❌ <b>Carga${number} rechazada</b>`, `Jugador: ${player(data)}`,
        `Monto: ${chips(data.amount_cents)}`, reason, reviewer && `Rechazó: ${reviewer}`);
      case "deposit_manual": return lines(`💵 <b>Carga manual${number}</b>`, `Jugador: ${player(data)}`,
        `Monto: <b>${chips(data.amount_cents)}</b>`, reviewer && `Cajero: ${reviewer}`);
      case "withdrawal_created": return lines(`🟠 <b>Retiro nuevo${number}</b>`, `Jugador: ${player(data)}`,
        `Monto: <b>${chips(data.amount_cents)}</b>`, payout(data));
      case "withdrawal_accepted": return lines(`✅ <b>Retiro${number} pagado</b>`, `Jugador: ${player(data)}`,
        `Monto: <b>${chips(data.amount_cents)}</b>`, reviewer && `Pagó: ${reviewer}`);
      case "withdrawal_rejected": return lines(`❌ <b>Retiro${number} rechazado</b>`, `Jugador: ${player(data)}`,
        `Monto: ${chips(data.amount_cents)}`, reason, reviewer && `Rechazó: ${reviewer}`, "Las fichas volvieron al jugador.");
      case "withdrawal_manual": return lines(`💸 <b>Retiro manual${number}</b>`, `Jugador: ${player(data)}`,
        `Monto: <b>${chips(data.amount_cents)}</b>`, reviewer && `Cajero: ${reviewer}`);
      case "verification_submitted": return lines(`🪪 <b>Verificación pendiente</b>`, `Jugador: ${player(data)}`,
        text(data.ci) && `CI: <code>${escapeTelegram(data.ci)}</code>`, "Revisala en Jugadores.");
      case "rollover_completed": return lines(`🎉 <b>Rollover completado</b>`, `Jugador: ${player(data)}`,
        `Bono: ${chips(data.amount_cents)} · Jugado: ${chips(data.played_cents)}`, `Acreditado: <b>${chips(data.credited_cents)}</b>`);
      case "treasury_low": return lines(`⚠️ <b>Tesorería baja</b>`, `Quedan <b>${chips(data.available_cents)}</b> en la casa.`,
        `El aviso está en ${chips(data.threshold_cents)}. Cargá fichas para que no se frenen las cargas.`);
      case "referral_waiting": return lines(`⚠️ <b>Premio de recomendado esperando fichas</b>`,
        `Recomendado: ${player(data)}`, `Recomendador: ${player(data, "referrer", "referrer_number")}`,
        `Hacen falta ${chips(data.amount_cents)} en la tesorería. Se paga solo cuando haya.`);
      case "deposit_stale": return lines(`⏰ <b>Carga${number} sin atender</b>`, `Jugador: ${player(data)}`,
        `Monto: ${chips(data.amount_cents)}`, `Lleva más de ${escapeTelegram(data.minutes)} minutos pendiente.`);
      case "withdrawal_stale": return lines(`⏰ <b>Retiro${number} sin atender</b>`, `Jugador: ${player(data)}`,
        `Monto: ${chips(data.amount_cents)}`, `Lleva más de ${escapeTelegram(data.minutes)} minutos pendiente.`);
      case "withdrawal_large": return lines(`🔺 <b>Retiro grande${number}</b>`, `Jugador: ${player(data)}`,
        `Monto: <b>${chips(data.amount_cents)}</b>`, payout(data));
      case "wallet_mismatch": return lines(`🚨 <b>Saldo que no coincide</b>`, `Jugador: ${player(data)}`,
        "Su saldo guardado no coincide con el historial. Sus retiros quedan frenados hasta revisarlo.");
      case "player_blocked": {
        const blocked = Array.isArray(data.blocked) ? data.blocked.map((item) => blockedLabels[String(item)] ?? String(item)) : [];
        return lines(`🔒 <b>Jugador bloqueado</b>`, `Jugador: ${player(data)}`,
          blocked.length ? `Se bloquearon ${escapeTelegram(blocked.join(", "))}.` : null,
          text(data.actor_name) && `Por: ${escapeTelegram(data.actor_name)}`);
      }
      case "player_disabled": return lines(`⛔ <b>Cuenta deshabilitada</b>`, `Jugador: ${player(data)}`,
        text(data.reason) && `Motivo: ${escapeTelegram(data.reason)}`, text(data.actor_name) && `Por: ${escapeTelegram(data.actor_name)}`);
      case "player_enabled": return lines(`✅ <b>Cuenta habilitada de nuevo</b>`, `Jugador: ${player(data)}`,
        text(data.actor_name) && `Por: ${escapeTelegram(data.actor_name)}`);
      case "ip_blocked": return lines(`🔒 <b>IP bloqueada</b>`, `IP: <code>${escapeTelegram(data.ip)}</code>`,
        `Último jugador en usarla: ${player(data)}`, text(data.actor_name) && `Por: ${escapeTelegram(data.actor_name)}`);
      case "channel_failing": {
        const kind = telegramKindLabels[data.channel as TelegramKind]?.title ?? String(data.channel ?? "");
        return lines(`📵 <b>El canal de ${escapeTelegram(kind)} dejó de funcionar</b>`,
          text(data.error) && `Telegram respondió: ${escapeTelegram(data.error)}`,
          "Revisalo en el panel, sección Telegram.");
      }
      case "test": return lines(`🔔 <b>Mensaje de prueba</b>`, `Canal: ${escapeTelegram(telegramKindLabels[data.channel as TelegramKind]?.title ?? "")}`,
        "Si lo ves, los avisos llegan bien.");
      default: return `Aviso: ${escapeTelegram(event)}`;
    }
  })();
  const receiptPath = event === "deposit_created" && typeof data.receipt_path === "string" && data.receipt_path ? data.receipt_path : null;
  return { text: `${message}\n${footer(data)}`, receiptPath };
}

/** "/conectar 4F7K2Q", also "/conectar@MiBot 4f7k2q". */
export function readLinkCode(message: string): string | null {
  const match = /^\/conectar(?:@\w+)?\s+([A-Za-z0-9]{6})\s*$/.exec(message.trim());
  return match ? match[1].toUpperCase() : null;
}

export function isBotToken(value: string): boolean {
  return /^\d{5,15}:[A-Za-z0-9_-]{30,60}$/.test(value.trim());
}
