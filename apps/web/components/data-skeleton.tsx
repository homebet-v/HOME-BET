const tones = {
  home: {
    bone: "bg-[#322b42]",
    card: "rounded-2xl border border-[#2a273b] bg-[#1b1a24]",
    line: "divide-[#2a273b]",
    shell: "bg-[#131219] text-[#eeecf5]",
    aside: "border-[#2c263b] bg-[#191823]",
    width: "md:w-[188px]",
  },
  admin: {
    bone: "bg-white/10",
    card: "house-admin-card rounded-2xl border border-white/10 bg-[#142440]",
    line: "divide-white/10",
    shell: "bg-black text-slate-100",
    aside: "border-white/[0.07] bg-black",
    width: "md:w-56",
  },
} as const;

type Tone = keyof typeof tones;

const metrics = [0, 1, 2, 3];
const rows = [0, 1, 2, 3, 4, 5];
const nav = [0, 1, 2, 3, 4, 5, 6, 7];

function boneClass(tone: Tone, className: string) {
  return `block animate-pulse rounded-md motion-reduce:animate-none ${tones[tone].bone} ${className}`;
}

export function DataSkeleton({
  tone = "home",
  label = "Cargando datos",
  announce = true,
}: {
  tone?: Tone;
  label?: string;
  announce?: boolean;
}) {
  const style = tones[tone];
  return (
    <div role={announce ? "status" : undefined} aria-live={announce ? "polite" : undefined} aria-busy={announce ? true : undefined} aria-hidden={announce ? undefined : true} className="space-y-4" data-skeleton={tone}>
      {announce ? <p className="sr-only">{label}</p> : null}
      <span className={boneClass(tone, "h-7 w-52 max-w-full")} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map((slot) => (
          <div key={slot} className={`${style.card} space-y-3 p-4`}>
            <span className={boneClass(tone, "h-3 w-24")} />
            <span className={boneClass(tone, "h-7 w-16")} />
          </div>
        ))}
      </div>
      <div className={`${style.card} divide-y px-4 ${style.line}`}>
        {rows.map((slot) => (
          <div key={slot} className="flex items-center gap-4 py-4">
            <span className={boneClass(tone, "size-8 shrink-0 rounded-full")} />
            <span className="min-w-0 flex-1 space-y-2">
              <span className={boneClass(tone, "h-3 w-2/5")} />
              <span className={boneClass(tone, "h-3 w-1/4")} />
            </span>
            <span className={boneClass(tone, "hidden h-3 w-16 sm:block")} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function SkeletonLines({ tone = "admin", label, lines = 3 }: { tone?: Tone; label: string; lines?: number }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-2">
      <p className="sr-only">{label}</p>
      {Array.from({ length: lines }, (_, index) => (
        <span key={index} className={boneClass(tone, `h-3 ${index === lines - 1 ? "w-2/3" : "w-full"}`)} />
      ))}
    </div>
  );
}

export function PanelSkeleton({ tone }: { tone: Tone }) {
  const style = tones[tone];
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={`admin-panel flex min-h-dvh flex-col md:flex-row ${style.shell}`}>
      <p className="sr-only">{tone === "home" ? "Cargando Home" : "Cargando la casa"}</p>
      <header className={`flex items-center gap-3 border-b px-4 py-3 md:hidden ${style.aside}`}>
        <span className={boneClass(tone, "size-9 shrink-0")} />
        <span className={boneClass(tone, "h-4 w-32")} />
      </header>
      <aside aria-hidden="true" className={`sticky top-0 hidden h-dvh shrink-0 flex-col gap-3 border-r px-3 py-6 md:flex ${style.width} ${style.aside}`}>
        <span className={boneClass(tone, "mx-2 h-8 w-28")} />
        {nav.map((slot) => <span key={slot} className={boneClass(tone, "h-8")} />)}
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 lg:px-7">
        <DataSkeleton tone={tone} announce={false} />
      </main>
    </div>
  );
}
