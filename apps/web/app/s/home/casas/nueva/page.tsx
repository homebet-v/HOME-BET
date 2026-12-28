import Link from "next/link";
import { CreateCasinoWizard } from "@/components/create-casino-wizard";

export const metadata = { title: "Crear casino · Homebet" };

export default function NewHousePage() {
  return <div className="flex flex-col gap-5" data-screen="home-casino-nuevo">
    <Link href="/casas" className="w-fit text-sm text-violet-200 hover:text-white">← Volver a Casinos</Link>
    <h1 className="text-3xl font-bold">Crear casino</h1>
    <CreateCasinoWizard root={process.env.NEXT_PUBLIC_ROOT_DOMAIN} />
  </div>;
}
