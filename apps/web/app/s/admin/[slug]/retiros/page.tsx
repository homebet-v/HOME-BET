import { HouseGate } from "@/components/house-gate";
import { WithdrawalQueue } from "@/components/withdrawal-queue";
import { loadHouseWithdrawalQueue } from "@/lib/house-operations-actions";
import { operationsSession } from "@/lib/platform";

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{async (slug) => {
    const account = await operationsSession(slug);
    if (!account) return null;
    const initial = await loadHouseWithdrawalQueue("all", "", 0).catch(() => null);
    return <WithdrawalQueue initial={initial} />;
  }}</HouseGate>;
}
