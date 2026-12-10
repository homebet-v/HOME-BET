import { Suspense, type ReactNode } from "react";
import { PanelSkeleton } from "@/components/data-skeleton";
import { HomeFrame } from "@/components/home-frame";
import { SignOut } from "@/components/platform-login";
import { PlatformPanelLogin } from "@/components/platform-panel-login";
import { homeSession } from "@/lib/platform";

async function AuthorizedHome({ children }: { children: ReactNode }) {
  if (!await homeSession()) return <PlatformPanelLogin title="Ingresar a Home" />;
  return <HomeFrame signOut={<SignOut home />}>{children}</HomeFrame>;
}

export default function HomeLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PanelSkeleton tone="home" />}><AuthorizedHome>{children}</AuthorizedHome></Suspense>;
}
