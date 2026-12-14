import { HouseGate } from "@/components/house-gate";
import { WithdrawalQueue } from "@/components/withdrawal-queue";
import { operationsSession } from "@/lib/platform";

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{async (slug) => {
    const account = await operationsSession(slug);
    return account ? <WithdrawalQueue /> : null;
  }}</HouseGate>;
}
