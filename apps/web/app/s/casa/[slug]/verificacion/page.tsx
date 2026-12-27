import type { CSSProperties } from "react";
import Link from "next/link";
import { HouseGate } from "@/components/house-gate";
import { PlayerIdentityForm } from "@/components/player-identity-form";
import { ReferralCodeForm } from "@/components/referral-code-form";
import { defaultAppearance, palettes } from "@/lib/appearance";
import { readPlayerIdentity } from "@/lib/house-operations";
import { playerReferralOverview } from "@/lib/referral-data";
import { describeReward } from "@/lib/referrals";
import { portalPlayer } from "@/lib/player-support";
import { emptyDetails } from "@/lib/verification";

export const metadata = { title: "Mi perfil · Verificación" };

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{async (slug) => {
    const account = await portalPlayer(slug);
    if (!account) return <Link className="inline-block p-4 underline" href="/cuenta">Ingresá con tu CI para verificar tu cuenta</Link>;
    const { casino, session } = account;
    const [details, referrals] = await Promise.all([
      readPlayerIdentity(casino.id, session.profile.id, session.auth),
      account.base ? null : playerReferralOverview(casino.id, session.profile.id).catch(() => null),
    ]);
    const referralRules = referrals?.can_enter_code ? referrals.rules : null;
    if (!details) return <p className="p-4">No se pudieron leer los datos de la cuenta.</p>;
    const theme = defaultAppearance(casino.name);
    const palette = palettes[theme.palette];
    const verified = Boolean(session.profile.verified_at);
    const rejected = details.verification_decision === "rejected";
    const waiting = Boolean(details.verification_submitted_at && details.verification_decision === "pending");
    const needsCorrection = details.verification_decision === "denied";
    const status = verified ? "Cuenta verificada" : rejected ? "Solicitud rechazada" : waiting ? "En revisión"
      : needsCorrection ? "Datos por corregir" : "Datos por completar";
    const photoDirectory = `${casino.id}/${session.profile.id}/identity/`;
    const savedPhotos = (["front", "back", "selfie"] as const)
      .filter((key) => details.identity_files[key]?.startsWith(photoDirectory));
    const initial = {
      ...emptyDetails,
      firstName: session.profile.display_name ?? "",
      ...details.identity_details,
    };

    return <section className="mx-auto max-w-3xl space-y-5 p-3 text-white sm:p-5" style={{
      "--identity-accent": palette.accent,
      "--identity-ink": palette.ink,
      "--identity-line": `color-mix(in srgb, ${palette.accent} 35%, transparent)`,
    } as CSSProperties}>
      <header className="rounded-[6px] border border-white/10 bg-black px-5 py-6 sm:px-8 sm:py-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {theme.logoImage ? <img src={theme.logoImage} alt={casino.name} className="h-10 w-36 object-contain object-left" />
            : <span className="font-semibold text-[color:var(--identity-accent)]">{casino.name}</span>}
          <span className={verified ? "rounded-full bg-[#00c853] px-3 py-1 text-xs font-semibold text-black" : "rounded-full border border-white/15 bg-black px-3 py-1 text-xs font-semibold text-white"}>{status}</span>
        </div>
        <h1 className="text-2xl font-bold sm:text-3xl">Verificación de identidad</h1>
        <p className="mt-2 max-w-md text-sm leading-6 text-white/85">
          {verified ? "Tu identidad está confirmada." : rejected ? "Contactá al administrador de tu casa si necesitás ayuda."
            : waiting ? "El administrador de tu casa está revisando tus datos y fotos."
            : "Completá los datos que faltan y adjuntá las fotos para activar tu cuenta."}
        </p>
      </header>

      {referralRules && <ReferralCodeForm extra={describeReward({
        mode: referralRules.referred_mode, value: referralRules.referred_value, capCents: referralRules.referred_cap_cents,
      })} />}
      {details.verification_reason && <p className="rounded-[6px] border border-white/10 bg-black p-4 text-sm text-amber-100">{details.verification_reason}</p>}
      {verified || waiting || rejected || account.base
        ? <section className="space-y-3 rounded-[6px] border border-white/10 bg-black p-4 sm:p-6">
          <h2 className="font-semibold">Datos de mi cuenta</h2>
          <dl className="divide-y divide-white/10 text-sm">
            {([
              ["Número de CI", details.identity_number], ["Nombre", [initial.firstName, initial.lastName].filter(Boolean).join(" ")],
              ["Correo electrónico", initial.email], ["Teléfono", initial.phone], ["Fecha de nacimiento", initial.birthDate],
            ] as const).filter(([, value]) => value).map(([label, value]) =>
              <div key={label} className="grid gap-1 py-2 sm:grid-cols-2">
                <dt className="text-white/70">{label}</dt><dd className="break-words">{value}</dd>
              </div>)}
          </dl>
        </section>
        : <PlayerIdentityForm initial={initial} ci={details.identity_number} savedPhotos={savedPhotos} hasDraft={Boolean(details.identity_draft_saved_at)} />}
    </section>;
  }}</HouseGate>;
}
