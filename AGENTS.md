# Homebet

Manual del proyecto. Claude y Codex siguen este archivo. El detalle de Next.js 16 está en `apps/web/AGENTS.md` y en `apps/web/node_modules/next/dist/docs/`. Esta versión de Next no es la de los datos de entrenamiento: leé esa docs antes de usar una API.

## Qué es

Homebet es la casa padre. Desde Home se crean casas hijas (`bet1`, `bet2`, `bet3`). Cada hija tiene un panel de administrador y una casa donde entran los jugadores.

Un solo deploy sirve a todas las casas. Crear una casa es una fila en Supabase, no un proyecto nuevo.

## Stack

- TypeScript en todo el código.
- Next.js 16 (App Router) y React. Tailwind para la UI. shadcn/ui cuando haya pantallas reales.
- Supabase: Postgres, Auth, Realtime y Storage. Un solo proyecto.
- Vercel: un proyecto, dominio raíz más `*.dominio`. Runtime Node (Fluid Compute). El borde de la app es `apps/web/proxy.ts`. No existe `middleware.ts`.
- npm workspaces. La app es `@homebet/web`. El taller de juegos es `@homebet/proveedores`.

No uses Vite como app de la plataforma. No agregues Rust en esta etapa.

## Superficies

El host decide la superficie. Un comodín `*.dominio` cubre un solo nivel, así que el panel del hijo no va en `admin.bet1.dominio`.

| Quién | Host de producción | Host local |
|---|---|---|
| Home, el padre | `home.dominio` y el ápice | `http://localhost:3000` y `http://home.localhost:3000` |
| Admin de una casa | `bet1-admin.dominio` | `http://bet1-admin.localhost:3000` |
| Jugadores | `bet1.dominio` | `http://bet1.localhost:3000` |

La única función que interpreta el host es `resolveHost` en `apps/web/lib/tenant.ts`. El proxy reescribe por dentro a `/s/home`, `/s/admin/{slug}` y `/s/casa/{slug}`. Esas rutas no se enlazan ni se visitan a mano: si alguien pide `/s/...`, el proxy lo manda a `/` y el host vuelve a decidir.

Reservados, no son una casa: `home`, `www`, `api`, `app`, `localhost`.

## Dónde va el código

```text
AGENTS.md                         este manual
CLAUDE.md                         apunta acá
apps/web/                         Next.js: Home, admin hijo, casa
  proxy.ts                        host → superficie
  lib/tenant.ts                   regla de host, con tests
  lib/game-library.ts             metadatos y recursos de los juegos incluidos
  lib/platform.ts                 lecturas de Supabase con sesión y permisos
  app/s/home/                     /  /casas  /dominios  /juegos  /catalogo
  app/s/admin/[slug]/             /  /juegos  /jugadores  /dominio
  app/s/casa/[slug]/              /  /juegos  /cuenta
packages/proveedores/             taller de juegos, sin base propia
supabase/migrations/              esquema y RLS de la plataforma
```

Las pantallas son rutas concretas. Un path sin página responde 404.

El acceso, las casas y las fichas se leen desde Supabase. El taller y las partidas de prueba de los juegos tienen fichas aisladas de `ledger_entries`. El catálogo de juegos incluidos aporta arte y metadatos. Las publicaciones y activaciones por casa se guardan en Supabase.

La UI habla español. Los identificadores del código van en inglés.

El panel Home tiene dos fábricas en la misma navegación. Casinos: `/casas` y `/dominios`. Juegos: `/juegos` es el taller (`packages/proveedores`) y `/catalogo` es donde viven los publicados. No mezcles el alta de un casino con el taller de un juego.

## Juegos

Los juegos viven en Home, en el mismo Supabase de la plataforma.

- `public.games` y `public.game_versions` son el catálogo. Los escribe Home.
- `public.casino_games` dice qué casa tiene qué juego publicado, activo o no.
- `public.game_rounds` es la partida. Siempre lleva `casino_id`.
- `packages/proveedores` es el taller. Ahí se construye el juego. Publicar escribe en el catálogo. El paquete no abre una base de datos.

No copies el juego dentro de cada casa. No pongas un segundo Supabase en el camino de la apuesta: el débito y la ronda tienen que quedar en la misma base. Un Supabase aparte, solo para borradores del estudio que el jugador nunca lee, se discute el día que el taller sea otro equipo. No se crea ahora.

## Dinero y permisos

El saldo no es una columna que se pisa. La verdad es `public.ledger_entries` (`amount_cents` distinto de cero: apuesta, premio, ajuste).

`public.player_wallets` es el resumen del ledger por jugador. Lo escriben solo los triggers del ledger, en la misma transacción. Para leer un saldo usá esa tabla o `read_player_wallet`: no sumes ni recorras `ledger_entries`. Al ledger solo se le agregan filas: `update` y `truncate` están bloqueados, y borrar una fila (rechazar un retiro) reconstruye el saldo de ese jugador. `recompute_player_wallet` rearma un saldo desde el ledger, y `verify_player_wallet` frena un retiro si los dos no coinciden.

Los recomendados (`0092_referrals.sql`) se pagan solos al aprobarse la primera carga que alcanza el mínimo: el trigger `qualify_referral_deposit` sobre `deposit_requests` y el barrido `sweep_referrals` llaman a `pay_referral`. Cada referido guarda una copia de las reglas vigentes al poner el código, y cada premio tiene su `adjustment_ref` único, así que no se puede pagar dos veces. Al tocar ese pago, respetá el orden de locks: primero billeteras, después tesorería. La aprobación de la carga ya tiene la tesorería tomada, por eso ahí la billetera del recomendador se pide con `nowait` y, si está ocupada, paga el barrido. Una falta de fichas en la casa nunca frena la carga.

`house_cash_rules` (`0093_house_cash_rules.sql`) guarda la carga mínima y lo que un jugador tiene que tener cargado antes de su primer retiro; 0 apaga cada regla. Los triggers sobre `deposit_requests` y `withdrawal_requests` las aplican con `PT412`, así que valen aunque la app no las revise. No limitan las cargas ni los retiros manuales del cajero, y las cargas manuales cuentan para el requisito.

Los avisos de Telegram (`0094_telegram_notices.sql`) son solo avisos: desde Telegram no se aprueba nada. Un evento se encola en `telegram_outbox` con `queue_telegram`, dentro de su propia transacción y con una `dedupe_key` única. Para un aviso nuevo, sumá un trigger que llame a `queue_telegram`, sus datos en `telegram_notice_data` y su texto en `lib/telegram-format.ts`. No mandes a Telegram desde un trigger ni desde una acción. Una acción que genera un aviso llama a `flushTelegramSoon()`: con eso sale al instante, porque `pg_net` a veces falla al reusar conexiones HTTP/2 ("Error in the HTTP2 framing layer") y queda solo como respaldo cada minuto. La app envía desde `/telegram/dispatch`, que `proxy.ts` enruta en cualquier host, y la base llama al host de producción desde el que un admin abrió la página Telegram; la llaman `pg_net` al confirmarse la transacción y `telegram_tick` cada minuto. Los tokens de los bots se guardan cifrados con `TELEGRAM_SECRET`, que también firma esa llamada: cambiarlo obliga a conectar los bots de nuevo. Local y Vercel comparten la base, así que tienen que usar el mismo `TELEGRAM_SECRET`. Solo producción (`VERCEL_ENV=production`) le dice a la base adónde llamar; en local, los avisos se mandan con el botón "Enviar avisos pendientes".

Una cuenta de jugador no se borra: se deshabilita (`player_restrictions.disabled_at`, con `set_player_disabled`, solo admins). Una cuenta deshabilitada no ingresa, no juega, no carga, no retira y no escribe al soporte, y sale de las listas. Sus datos, saldo e historial quedan, y se puede habilitar de nuevo. Un control nuevo de acceso o de operación tiene que tratar `disabled_at` igual que `permanently_blocked`.

El inicio de cada casa tiene dos cintas encima de Destacados: Juegos nuevos y Próximamente (`components/house-showcase.tsx`). Home marca cada juego en la pestaña Publicación de su ficha del Taller, y eso queda en `game_showcase` (0098). Un juego nuevo solo se ve en las casas que lo tienen activo, y uno próximo solo en las que todavía no lo tienen. Del próximo, al navegador viaja solo la portada, sin nombre ni slug. Próximamente corre al revés que Juegos nuevos. Sin la tabla, las cintas no se muestran y la casa sigue funcionando. Lo que cada casa prende en su inicio desde Apariencia vive en `house_home_settings` (0098): la barra de tiempo de Juegos nuevos y la tira de proveedores. Las dos empiezan apagadas, y la página de Juegos muestra los proveedores siempre.

Motor 3-4-3: el rodillo del medio tiene 4 casillas y hay 10 líneas (`STEP_COLUMNS`, `STEP_PAYLINES`, mecánica `"step"` en `slot-engine.ts`). Un juego lo usa con `engine: "3-4-3"` en su entrada del catálogo; el perfil, el Taller (filtro y etiqueta "3-4-3 · 10 líneas") y el reproductor salen de ahí. Usa la misma tabla de premios y probabilidades que el 3x3, así que pasar un juego 3x3 a este motor no invalida sus tablas publicadas. Las casillas se numeran por rodillo (izquierda 0-2, medio 3-6, derecha 7-9); el reproductor las ubica con `reelCells`.

Casinos en Home (`/casas`) es una lista con una fila por casa y una ficha por casa en `/casas/<slug>`, con pestañas Resumen, Fichas, Administradores, Dominios y Estado. Se crea desde `/casas/nueva`, por eso el slug `nueva` no se acepta. `/dominios` redirige a la lista. La regla de saldo bajo (menos de 500 fichas) vive en `houseChipStatus` de `lib/house-chips.ts`, y la usan la lista y Cuentas de fichas. Suspender cambia `casinos.status` y no borra nada.

El Taller de Home (`/juegos`) es una biblioteca: una fila por juego (las tres ediciones de una temática van juntas, `lib/taller-library.ts`) y una ficha por edición en `/juegos/slot/<slug>`, con pestañas Resumen, Probabilidades, Apariencia, Sonido y Publicación. Lo nuevo de un slot va en una pestaña de su ficha, no en la lista. `/juegos?demo=<slug>` sigue abriendo la demo, porque lo usa la vista móvil.

Las probabilidades de los slots se publican desde la pestaña Probabilidades de la ficha (`0097_slot_odds.sql`, `packages/proveedores/src/slot-odds.ts`). Cada motor expone su tabla (`odds`: una fila por símbolo y cantidad, "sale 1 de cada N giros") y su `spin` acepta el plan que arma `validateOdds`. La última versión de `game_odds_versions` vale para todas las apuestas y todas las casas. Sin versión publicada, el motor usa sus pesos de siempre (96%). Una tabla que no valida contra el motor frena el juego: no se juega con otra tabla. Las probabilidades nunca dependen de la apuesta, del jugador ni de lo que pagó el juego antes. Un motor nuevo tiene que exponer `odds` y respetar el plan, con una prueba en `slot-odds.test.ts`.

El navegador no escribe `ledger_entries` ni `game_rounds`. Eso lo hace el servidor con la service role. Esa clave no lleva prefijo `NEXT_PUBLIC` y no entra a un Client Component.

Roles en `public.profiles`:

- `superadmin`: `casino_id` nulo. Ve y opera todas las casas. Entra por Home y puede iniciar sesión en cualquiera de los paneles de administración.
- `casino_admin`: una casa. Entra por `{slug}-admin`. No lee otra casa.
- `cashier`: una casa. Entra por `{slug}-admin` como Cajero. El cajero de la casa activo puede usar Operaciones con los permisos de caja y el saldo de la tesorería.
- `player`: una casa. Entra solo por el host de esa casa.

Toda tabla nueva de datos de una casa lleva `casino_id` y RLS. El aislamiento entre bet1 y bet2 es RLS, no esconder un botón.

`cacheComponents` está activo. `cookies()`, `headers()`, `params` y la sesión van en tiempo de request, detrás de `<Suspense>`. No des por autorizada una página solo porque el proxy reescribió la ruta: la comprobación de rol vive en el servidor, en cada lectura de datos.

## Cómo correr

```bash
npm install
npm test
npm run dev
```

Variables en `apps/web/.env.local` (plantilla en `apps/web/.env.example`):

- `NEXT_PUBLIC_ROOT_DOMAIN` — `localhost` en local. En producción, el dominio raíz, sin protocolo.
- `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — URL y clave publicable.
- `SUPABASE_SECRET_KEY` — solo servidor. Las variables antiguas `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` se aceptan como respaldo.

Las migraciones viven en `supabase/migrations`. No se aplican solas desde este repo hasta que el proyecto Supabase esté enlazado.

## Qué no hacer

- No crear un proyecto Vercel por casa, ni un Supabase por casa.
- No resolver la casa en el cliente.
- No poner lógica de un juego en `app/s/casa`. El portal pide el catálogo; el juego se publica desde `packages/proveedores`.
- No confiar en un rol enviado por el navegador.
- No reintroducir `middleware.ts`.
- No apagar RLS para “hacer que funcione”.
