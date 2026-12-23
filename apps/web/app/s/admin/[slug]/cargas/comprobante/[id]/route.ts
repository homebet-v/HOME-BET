import { openDepositReceipt } from "@/lib/house-operations-actions";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
  try {
    const url = await openDepositReceipt(id);
    if (url) return new Response(null, { status: 302, headers: { ...headers, Location: url } });
  } catch {
    // Do not expose private storage paths or permission errors.
  }
  return new Response(null, { status: 404, headers });
}
