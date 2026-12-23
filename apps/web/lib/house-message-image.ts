import { guestChatIdentity } from "./guest-house-chat";
import { operationsSession } from "./platform";
import { portalPlayer } from "./player-support";
import { messageIdPattern } from "./house-messages";
import { signedHouseDocument, supabaseRequest } from "./supabase";

export async function openHouseMessageImage(slug: string, id: string, side: "admin" | "player") {
  const headers = { "Cache-Control": "private, no-store" };
  const missing = () => new Response(null, { status: 404, headers });
  if (!messageIdPattern.test(id)) return missing();
  const account = side === "admin" ? await operationsSession(slug) : await portalPlayer(slug);
  const guest = !account && side === "player" ? await guestChatIdentity(slug) : null;
  if (!account && !guest?.guestId) return missing();
  const casino = account?.casino ?? guest!.casino;
  const auth = account?.session.auth ?? "service";
  const playerFilter = side === "player" ? `&player_id=eq.${account?.session.profile.id ?? guest!.guestId}` : "";
  try {
    const [message] = await supabaseRequest<{ image_path: string | null; player_id: string }[]>(
      `/rest/v1/house_messages?select=image_path,player_id&id=eq.${id}&casino_id=eq.${casino.id}${playerFilter}&limit=1`,
      auth,
    );
    if (!message?.image_path?.startsWith(`${casino.id}/${message.player_id}/messages/${id.toLowerCase()}-`)) return missing();
    const url = await signedHouseDocument(message.image_path);
    return new Response(null, { status: 302, headers: { ...headers, Location: url, "Referrer-Policy": "no-referrer" } });
  } catch {
    return missing();
  }
}
