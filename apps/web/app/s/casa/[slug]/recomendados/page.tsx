import Link from "next/link";
import { HouseGate } from "@/components/house-gate";
import { MissingHouse } from "@/components/missing-house";
import { NavIcon } from "@/components/nav-icon";
import { PlayerLogin } from "@/components/player-profile";
import { ReferralCodeForm } from "@/components/referral-code-form";
import { ReferralShare } from "@/components/referral-share";
import { defaultAppearance } from "@/lib/appearance";
import { formatChips } from "@/lib/house-chips";
import { houseLoginBanner } from "@/lib/house-lobby-banners";
import { casinoBySlug } from "@/lib/platform";
import { portalPlayer } from "@/lib/player-support";
import { playerReferralOverview } from "@/lib/referral-data";
import { describeReward, referralStatusLabels } from "@/lib/referrals";
import { portalPath } from "@/lib/support-path";
import { surfaceOrigin } from "@/lib/tenant";

export const metadata = { title: "Recomendados" };

const date = new Intl.DateTimeFormat("es-PY", { dateStyle: "medium", timeZone: "America/Asuncion" });
const card = "space-y-3 rounded-xl border border-white/10 bg-white/5 p-4 text-sm";

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{async (slug) => {
    const player = await portalPlayer(slug);
    if (!player) {
      const house = await casinoBySlug(slug);
      if (!house) return <MissingHouse slug={slug} />;
      return <PlayerLogin appearance={defaultAppearance(house.name)}
        bannerImage={await houseLoginBanner(house.id, "service").catch(() => null)}
        lead="Ingresá o registrate para recomendar la casa y ganar fichas." />;
    }
    const overview = await playerReferralOverview(player.casino.id, player.session.profile.id).catch(() => null);
    const heading = <h1 className="flex items-center gap-2 text-xl font-semibold"><NavIcon href="/recomendados" />Recomendados</h1>;
    if (!overview) return <section className="mx-auto max-w-lg space-y-4 p-4 text-white">{heading}<p>No se pudieron cargar tus recomendados.</p></section>;

    const rules = overview.rules;
    const referrerReward = rules && describeReward({ mode: rules.referrer_mode, value: rules.referrer_value, capCents: rules.referrer_cap_cents });
    const referredReward = rules && describeReward({ mode: rules.referred_mode, value: rules.referred_value, capCents: rules.referred_cap_cents });
    const link = overview.code ? `${surfaceOrigin("casa", slug, process.env.NEXT_PUBLIC_ROOT_DOMAIN)}/?ref=${overview.code}` : "";
    const ownReferral = overview.referred_by;
    const ownExtra = ownReferral && describeReward({ mode: ownReferral.referred_mode, value: ownReferral.referred_value, capCents: ownReferral.referred_cap_cents });

    return <section className="mx-auto max-w-lg space-y-4 p-4 text-white">
      {heading}

      {overview.enabled && rules ? <article className={card}>
        <h2 className="font-semibold">Invitá y ganá fichas</h2>
        <ol className="list-decimal space-y-1 pl-5 text-white/85">
          <li>Compartí tu código o tu link.</li>
          <li>Tu recomendado lo pone al registrarse o al verificar su cuenta.</li>
          <li>Cuando hace su primera carga de al menos {formatChips(rules.min_deposit_cents)} fichas
            {referrerReward ? <>, vos recibís <strong>{referrerReward}</strong></> : null}
            {referredReward ? <>{referrerReward ? " y " : ", "}tu recomendado recibe <strong>{referredReward}</strong></> : null}.</li>
        </ol>
        <p className="text-xs text-white/65">Las fichas se acreditan solas y se usan para jugar. Tiene {rules.expiry_days} días desde que pone el código para hacer esa carga.</p>
        {overview.code
          ? player.base ? <p className="font-mono text-2xl tracking-[0.3em]">{overview.code}</p>
            : <ReferralShare code={overview.code} link={link} houseName={player.casino.name} />
          : <p className="rounded-lg bg-black/30 p-3">Tu código aparece cuando tu cuenta esté verificada. <Link className="underline" href={portalPath("/verificacion", player.base)}>Verificar mi cuenta</Link></p>}
      </article> : <p className={card}>La casa no tiene recomendados activos en este momento.</p>}

      {overview.can_enter_code && !player.base && <ReferralCodeForm extra={referredReward ?? null} />}
      {ownReferral && <article className={card}>
        <h2 className="font-semibold">Te recomendó {ownReferral.name}</h2>
        <p className="text-white/85">
          {ownReferral.status === "paid"
            ? ownReferral.reward_cents > 0 ? `Recibiste ${formatChips(ownReferral.reward_cents)} fichas por tu primera carga.` : "Tu primera carga quedó registrada."
            : ownReferral.status === "expired" ? "El plazo para la primera carga venció."
            : ownReferral.status === "qualified" ? "Estamos acreditando tu extra."
            : `${ownExtra ? `Recibís ${ownExtra} ` : "Tu recomendador gana fichas "}con tu primera carga de al menos ${formatChips(ownReferral.min_deposit_cents)} fichas, hasta el ${date.format(new Date(ownReferral.expires_at))}.`}
        </p>
      </article>}

      <article className={card}>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-semibold">Tus recomendados</h2>
          <span className="text-white/75">Ganaste <strong className="text-white">{formatChips(overview.earned_cents)}</strong> fichas</span>
        </div>
        {overview.referrals.length ? <ul className="divide-y divide-white/10">
          {overview.referrals.map((referral) => <li key={referral.id} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="font-medium">{referral.name}</p>
              <p className="text-xs text-white/65">Desde el {date.format(new Date(referral.linked_at))}{referral.note ? ` · ${referral.note}` : ""}</p>
            </div>
            <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${referral.status === "paid" ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200" : "border-white/15 text-white/75"}`}>
              {referral.status === "paid" && referral.reward_cents > 0 ? `+${formatChips(referral.reward_cents)}` : referralStatusLabels[referral.status]}
            </span>
          </li>)}
        </ul> : <p className="text-white/75">Todavía no tenés recomendados.</p>}
      </article>
    </section>;
  }}</HouseGate>;
}
