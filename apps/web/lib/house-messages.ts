import { supabaseRequest } from "./supabase";

export const messageIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type InboxQueue = "pending" | "attending" | "resolved";
export type MessageStatus = "open" | "resolved";
export type MessageThread = {
  player_id: string;
  is_guest: boolean;
  status: MessageStatus;
  last_message_at: string;
  profiles: { display_name: string | null; identity_number: string | null } | null;
};
export type HouseMessage = { id: string; author_side: "house" | "player"; body: string; created_at: string; edited_at: string | null; hasImage: boolean; canEdit: boolean };
type MessageRow = Omit<HouseMessage, "hasImage" | "canEdit"> & { image_path: string | null; author_id: string | null };
type InboxThread = MessageThread & { recent: Pick<MessageRow, "author_side" | "body" | "image_path">[] };

export const messagePageSize = 30;
export function messagePage(value: string | string[] | undefined) {
  const number = typeof value === "string" && /^\d{1,6}$/.test(value) ? Number(value) : 1;
  return Math.max(1, number);
}

type Access = { token: string };

export function houseMessageInbox(casinoId: string, auth: Access, queue: InboxQueue, page: number, search: string, oldestFirst: boolean) {
  const query = new URLSearchParams({
    select: "player_id,is_guest,status,last_message_at,profiles(display_name,identity_number),recent:house_messages(author_side,body,image_path)",
    casino_id: `eq.${casinoId}`,
    status: queue === "resolved" ? "eq.resolved" : "eq.open",
    order: oldestFirst ? "last_message_at.asc,player_id.asc" : "last_message_at.desc,player_id.asc",
    limit: String(messagePageSize + 1),
    offset: String((page - 1) * messagePageSize),
    "recent.order": "created_at.desc,id.desc",
    "recent.limit": "1",
  });
  if (queue !== "resolved") query.set("last_author_side", queue === "pending" ? "eq.player" : "eq.house");
  if (search && messageIdPattern.test(search)) query.set("player_id", `eq.${search}`);
  else if (search) {
    query.set("profiles.or", `(display_name.ilike.*${search}*,identity_number.ilike.*${search}*)`);
    if (["desconocido", "xxxxxxxx"].some(label => label.includes(search.toLowerCase()))) query.set("or", "(profiles.not.is.null,is_guest.eq.true)");
    else query.set("profiles", "not.is.null");
  }
  return supabaseRequest<InboxThread[]>(`/rest/v1/house_message_threads?${query}`, auth);
}

export async function houseMessageTotals(casinoId: string, auth: Access) {
  const [totals] = await supabaseRequest<{ pending: number; attending: number; resolved_today: number }[]>(
    "/rest/v1/rpc/house_message_inbox_totals", auth, { target_casino: casinoId },
  );
  return totals;
}

export async function houseMessageThread(casinoId: string, playerId: string, auth: Access | "service", page: number, editorId?: string) {
  const scope = `casino_id=eq.${casinoId}&player_id=eq.${playerId}`;
  const [threads, messages] = await Promise.all([
    supabaseRequest<MessageThread[]>(`/rest/v1/house_message_threads?select=player_id,is_guest,status,last_message_at,profiles(display_name,identity_number)&${scope}`, auth),
    supabaseRequest<MessageRow[]>(`/rest/v1/house_messages?select=id,author_side,author_id,body,created_at,edited_at,image_path&${scope}&order=created_at.desc,id.desc&limit=${messagePageSize + 1}&offset=${(page - 1) * messagePageSize}`, auth),
  ]);
  return {
    thread: threads[0],
    messages: messages.slice(0, messagePageSize).reverse().map(({ image_path, author_id, ...message }): HouseMessage => ({
      ...message, hasImage: Boolean(image_path), canEdit: message.author_side === "house" && author_id === editorId,
    })),
    hasOlder: messages.length > messagePageSize,
  };
}
