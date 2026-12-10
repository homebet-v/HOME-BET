import { Suspense } from "react";
import { DataSkeleton } from "@/components/data-skeleton";
import { HomeChipAccounts } from "@/components/home-chip-accounts";
import { homeChipAccounts } from "@/lib/platform";

export const metadata = { title: "Fichas · Homebet" };

async function ChipAccounts() {
  const houses = await homeChipAccounts();
  return houses ? <HomeChipAccounts houses={houses} /> : null;
}

export default function ChipsPage() {
  return <Suspense fallback={<DataSkeleton label="Cargando fichas" />}><ChipAccounts /></Suspense>;
}
