import { HouseGate } from "@/components/house-gate";
import { MissingHouse } from "@/components/missing-house";
import { casinoBySlug } from "@/lib/platform";

export const metadata = { title: "Términos y condiciones" };

const updated = "31 de diciembre de 2026";

type Section = { id: string; title: string; body: readonly string[]; list?: readonly string[]; after?: readonly string[] };

const sections: readonly Section[] = [
  { id: "definiciones", title: "Definiciones", body: [
    "Para que estos términos no se presten a otra lectura, las palabras siguientes significan siempre lo mismo:",
  ], list: [
    "«Sitio»: esta página web, todas sus pantallas, juegos y funciones, en cualquier dominio o dispositivo desde el que se use.",
    "«Estudio»: el estudio independiente de desarrollo de juegos que creó y administra el Sitio.",
    "«Usuario» o «vos»: toda persona que entra al Sitio, con cuenta o sin ella.",
    "«Fichas»: las unidades virtuales que se usan para jugar dentro del Sitio.",
    "«Simulación»: el funcionamiento del Sitio como un todo, que reproduce la experiencia de un casino sin dinero real.",
  ] },
  { id: "aceptacion", title: "Aceptación de estos términos", body: [
    "Al entrar al Sitio, registrarte o jugar, aceptás estos términos completos. Si no estás de acuerdo con alguna parte, no uses el Sitio.",
    "Estos términos se aplican junto con cualquier regla que el Sitio muestre dentro de cada juego. Si una regla de un juego y estos términos dicen cosas distintas, valen estos términos.",
  ] },
  { id: "que-es", title: "Qué es el Sitio y qué no es", body: [
    "El Sitio es un simulador de juegos de casino creado por un estudio independiente de desarrollo de juegos. Su único fin es el entretenimiento y la demostración de juegos propios.",
  ], list: [
    "No es un casino, no es una casa de apuestas y no es una plataforma de juegos de azar.",
    "No ofrece juegos de azar con dinero real, ni apuestas, ni premios con valor económico.",
    "No tiene ni necesita licencia de juego, porque no organiza juegos de azar con dinero.",
    "No es un servicio financiero, de pagos ni de custodia de dinero.",
  ], after: [
    "Los nombres que el Sitio usa dentro de la Simulación, como «casa», «saldo», «recarga», «retiro», «bóveda», «premio» o «regalo», describen funciones del simulador y no implican dinero real.",
  ] },
  { id: "edad", title: "Solo para mayores de 18 años", body: [
    "Aunque sea una simulación y las Fichas no tengan valor, el Sitio es solo para personas mayores de 18 años.",
  ], list: [
    "Al registrarte o usar el Sitio declarás, bajo tu responsabilidad, que tenés 18 años o más.",
    "Si sos menor de 18 años, no podés registrarte ni usar el Sitio, aunque una persona adulta lo autorice.",
    "El Estudio puede pedirte que verifiques tu edad en cualquier momento.",
    "El Estudio cierra sin aviso toda cuenta de una persona menor de edad, o de alguien que no verifique su edad cuando se le pida.",
  ] },
  { id: "fichas", title: "Fichas virtuales", body: [
    "Todas las partidas se juegan con Fichas. Las Fichas son una herramienta del juego y nada más.",
  ], list: [
    "Las Fichas no tienen valor monetario, ni en guaraníes ni en ninguna otra moneda.",
    "Las Fichas no se compran, no se venden y no se cambian por dinero, bienes, servicios, criptomonedas ni premios de ningún tipo, ni dentro ni fuera del Sitio.",
    "Las Fichas no son dinero electrónico, ni un depósito, ni un crédito a tu favor, ni una deuda del Estudio con vos.",
    "Las Fichas no son tuyas: son una licencia de uso dentro del Sitio que el Estudio puede cambiar o retirar.",
    "Las Fichas no se transfieren a otras personas, salvo con las funciones que el propio Sitio ofrece para eso, y aun así siguen sin tener valor.",
    "Vender, comprar o cambiar Fichas o cuentas por dinero o cualquier otra cosa fuera del Sitio está prohibido y no tiene ningún efecto frente al Estudio.",
  ] },
  { id: "recargas", title: "Recargas, retiros y bóveda", body: [
    "Las pantallas de recarga, retiro y bóveda forman parte de la Simulación y están en desarrollo. Reproducen cómo funcionaría un casino, pero el Sitio no procesa pagos.",
  ], list: [
    "No hagas transferencias, depósitos ni envíos de dinero real para recibir Fichas.",
    "No esperes recibir dinero, bienes ni ningún pago por tus Fichas: un «retiro» no entrega dinero.",
    "Los datos de cuentas bancarias o comprobantes que aparezcan en esas pantallas son parte de la prueba del simulador.",
    "Si alguien te pide dinero real en nombre del Sitio, no lo envíes: no proviene del Sitio.",
  ], after: [
    "El Estudio no se hace responsable por ningún dinero que una persona envíe a pesar de esta advertencia.",
  ] },
  { id: "entretenimiento", title: "Solo entretenimiento", body: [
    "Los juegos del Sitio son solo para entretenimiento.",
  ], list: [
    "Ganar o perder Fichas no significa ganar o perder dinero.",
    "Los resultados del simulador no predicen ni indican cómo te iría en juegos de azar reales.",
    "Nada en el Sitio es una invitación ni un consejo para apostar dinero en otro lugar.",
  ] },
  { id: "juegos", title: "Cómo funcionan los juegos", body: [
    "Cada juego decide sus resultados con un generador de números aleatorios y con las probabilidades que el Estudio configura para ese juego. Los valores de retorno (RTP) que el Sitio muestra son teóricos y se cumplen sobre un número muy grande de partidas, no en una sesión.",
  ], list: [
    "En las partidas con tu cuenta, el resultado queda decidido en el servidor; lo que ves en pantalla lo muestra. Las demos sin cuenta corren en tu navegador.",
    "El Estudio puede cambiar probabilidades, premios, apuestas y reglas de cualquier juego en cualquier momento.",
    "Si un error técnico produce un resultado que no corresponde a las reglas del juego, el Estudio puede anular esa partida y corregir el saldo de Fichas.",
  ] },
  { id: "cuentas", title: "Cuentas", body: [
    "Para jugar con Fichas necesitás una cuenta.",
  ], list: [
    "La cuenta es personal: una sola por persona, y no se presta, no se comparte y no se vende.",
    "Los datos que cargues tienen que ser verdaderos.",
    "Sos responsable de cuidar tu acceso y de todo lo que se haga desde tu cuenta.",
    "El Estudio puede pedirte que verifiques tu identidad o tu edad.",
  ] },
  { id: "conducta", title: "Conductas prohibidas", body: [
    "Está prohibido usar el Sitio para cualquiera de estas cosas:",
  ], list: [
    "Usar programas, robots, scripts o cualquier medio automático para jugar o para obtener Fichas.",
    "Aprovechar errores del Sitio en lugar de avisarlos.",
    "Intentar acceder a cuentas, datos o partes del Sitio que no te corresponden.",
    "Copiar, descompilar o analizar el código de los juegos para reproducirlos.",
    "Crear varias cuentas, o usar cuentas de otras personas, para sumar Fichas o regalos.",
    "Ofrecer, comprar o vender Fichas o cuentas a cambio de dinero o cualquier otra cosa.",
    "Molestar, insultar o engañar a otros usuarios o al personal del Sitio.",
  ] },
  { id: "propiedad", title: "Propiedad intelectual", body: [
    "Los juegos, sus motores, sus reglas, gráficos, animaciones, sonidos, textos, nombres, logos y el diseño del Sitio son obra original del Estudio y están protegidos por derechos de propiedad intelectual.",
  ], list: [
    "Usar el Sitio no te da ningún derecho sobre esa obra, salvo jugar dentro del Sitio.",
    "No se puede copiar, distribuir, modificar, publicar ni usar comercialmente nada del Sitio sin autorización escrita del Estudio.",
  ] },
  { id: "datos", title: "Tus datos", body: [
    "El Sitio guarda los datos que cargás al registrarte y al usarlo, y el historial de tus partidas con Fichas.",
  ], list: [
    "Esos datos se usan solo para que el Sitio funcione, para cuidar la seguridad de las cuentas y para mejorar los juegos.",
    "El Estudio no vende tus datos.",
    "Podés pedir que se borre tu cuenta desde el soporte del Sitio.",
  ] },
  { id: "suspension", title: "Suspensión y cierre", body: [
    "El Estudio puede, en cualquier momento y sin aviso previo:",
  ], list: [
    "suspender o cerrar cualquier cuenta, sobre todo si no cumple estos términos;",
    "reiniciar, corregir o borrar saldos de Fichas;",
    "cambiar, pausar o retirar juegos y funciones;",
    "cerrar el Sitio por completo.",
  ], after: [
    "Como las Fichas no tienen valor, nada de esto genera derecho a pago, reembolso ni compensación de ningún tipo.",
  ] },
  { id: "garantias", title: "Sin garantías", body: [
    "El Sitio se ofrece tal como está, en desarrollo continuo.",
  ], list: [
    "Puede tener errores, interrupciones, pérdidas de datos o cambios sin previo aviso.",
    "El Estudio no garantiza que el Sitio esté siempre disponible ni que funcione sin fallas.",
  ] },
  { id: "responsabilidad", title: "Límite de responsabilidad", body: [
    "En la mayor medida que permita la ley, el Estudio no responde por:",
  ], list: [
    "pérdidas de Fichas, partidas o datos;",
    "daños que resulten del uso del Sitio o de no poder usarlo;",
    "dinero que una persona envíe a terceros o al Sitio en contra de la advertencia de la sección «Recargas, retiros y bóveda»;",
    "lo que hagan otros usuarios o terceros.",
  ] },
  { id: "juego-responsable", title: "Juego responsable", body: [
    "Aunque no haya dinero en juego, jugá con moderación y tomá pausas. Si sentís que el juego, real o simulado, te genera un problema, dejá de jugar y buscá ayuda profesional.",
  ] },
  { id: "cambios", title: "Cambios a estos términos", body: [
    "El Estudio puede actualizar estos términos en cualquier momento. La versión vigente es siempre la publicada en esta página, con su fecha de actualización. Seguir usando el Sitio después de un cambio significa que aceptás la nueva versión.",
  ] },
  { id: "validez", title: "Validez de cada parte", body: [
    "Si alguna parte de estos términos no fuera válida, el resto sigue vigente. Que el Estudio no haga valer una regla en un caso no significa que renuncie a ella.",
  ] },
  { id: "contacto", title: "Contacto", body: [
    "Para cualquier consulta sobre estos términos, escribí al soporte desde el propio Sitio.",
  ] },
];

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <HouseGate params={params}>{async (slug) => {
    const house = await casinoBySlug(slug);
    if (!house) return <MissingHouse slug={slug} />;
    return <article className="mx-auto max-w-2xl space-y-8 px-4 py-6 text-[color:var(--lobby-text)]">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">Términos y condiciones</h1>
        <p className="text-sm text-[color:var(--lobby-muted)]">{house.name} · Simulador de juegos con fichas virtuales · Última actualización: {updated}</p>
        <p className="rounded-xl border border-current/20 p-3 text-sm leading-relaxed">
          <strong>En resumen:</strong> esto es un simulador. Las fichas no valen dinero, no se compran ni se cobran, el sitio no procesa pagos y es solo para mayores de 18 años.
        </p>
      </header>
      <nav aria-labelledby="terms-index">
        <h2 id="terms-index" className="mb-2 text-sm font-semibold">Contenido</h2>
        <ol className="grid gap-1 text-sm sm:grid-cols-2">
          {sections.map((section, index) => <li key={section.id}><a href={`#${section.id}`} className="inline-flex min-h-8 items-center underline underline-offset-4 text-[color:var(--lobby-muted)]">{index + 1}. {section.title}</a></li>)}
        </ol>
      </nav>
      {sections.map((section, index) => <section key={section.id} id={section.id} className="scroll-mt-20 space-y-2">
        <h2 className="text-base font-semibold">{index + 1}. {section.title}</h2>
        {section.body.map(text => <p key={text} className="text-sm leading-relaxed text-[color:var(--lobby-muted)]">{text}</p>)}
        {section.list && <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[color:var(--lobby-muted)]">
          {section.list.map(item => <li key={item}>{item}</li>)}
        </ul>}
        {section.after?.map(text => <p key={text} className="text-sm leading-relaxed text-[color:var(--lobby-muted)]">{text}</p>)}
      </section>)}
    </article>;
  }}</HouseGate>;
}
