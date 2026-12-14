# Family-App (repo `family-cart`)

App web familiar: lista de la compra compartida, tareas puntuales en listas compartibles y
calendario por persona (rutina diaria, horario semanal, eventos puntuales) compartible con grupos. La app se
llama **Family-App** (el repo sigue siendo `family-cart`).

**Antes de tocar nada del calendario, lee `docs/calendario.md`**: diseño completo,
decisiones tomadas con Luis y plan de PRs (§12). Las tareas, en `docs/tareas.md`; las
notificaciones (Web Push), en `docs/notificaciones.md`; la sección Respiración, en `docs/respiracion.md`; Estiramientos, en `docs/estiramientos.md`; Hábitos, en `docs/habitos.md`; el conector para chats de IA (MCP + OAuth),
en `docs/ia.md`; el asistente dentro de la app (chat con la API de Claude), en `docs/asistente.md`.

## Stack

- Vue 3 + Vite + TypeScript estricto (`vue-tsc`, `noUnusedLocals`) + Pinia + vue-router.
- Supabase: Postgres, Auth (email + contraseña), Realtime, Storage, RLS, RPCs
  `security definer`, pg_cron. Despliegue en Vercel.
- Sin librería de UI: CSS propio en `src/styles`, iconos en `AppIcon.vue`.

## Modelo de datos (ver `supabase/migrations/`)

- `auth.users` → `people` (una por humano; `user_id` null = perfil sin cuenta, p. ej. un
  niño; se reclama con el código de `claim_codes`, que nadie lee: solo las RPC) → `members` (persona en grupo: `role` admin/member,
  `status` pending/active, `left_at`; nunca se borran) → `groups` (`timezone`,
  `shopping_enabled`, `tasks_enabled`, `calendar_enabled`; al menos una activa).
- Compra: `products`, `items`, `trips` apuntan a `members` para conservar el historial. Carpetas de la
  lista en `shopping_folders` («Casa», «Coche»…): son del grupo (cualquier miembro las crea, renombra y
  borra; al borrar una, lo suyo pasa a «General», que es `items.folder_id` null). La de por defecto es la
  última en la que añadí, `members.last_shopping_folder_id`, que ponen el trigger de `items` y `merge_item`.
  Un mismo producto en dos carpetas son dos líneas. La carpeta abierta va en la URL (`?carpeta=`,
  `src/composables/shoppingFolder.ts`) y el modo compra enseña la misma.
- Calendario: `calendars` (carpetas de una persona) → `events` (repetición en columnas
  simples; `reminder_only` = «Recordatorio», solo su aviso: fuera de Semana, Mes y `busy_events`) + `event_exceptions`, `event_participants`. Se comparte con grupos vía
  `calendar_shares` (`full`/`busy`) y `event_shares`. El modo ocupado se lee solo con la RPC
  `busy_events(gid)`. Borrado suave con `deletion_batch` y RPCs de papelera; `event_history`
  lo escriben triggers.
- Tareas: `task_lists` (de una persona, como las carpetas) → `tasks` (orden en `position`
  numérica; varias personas en `assignees`; `done_at`/`done_by` solo por la RPC `set_task_done`). Se comparten enteras con
  grupos vía `task_list_shares`; sin grupos es privada. Borrado suave como en el calendario.
- Notificaciones: `push_subscriptions` (dispositivos) y la cola `notifications`, que llenan
  triggers y pg_cron (`events.reminder_minutes`, tareas con fecha) y vacía la Edge Function
  `send-notifications`. Cada persona apaga tipos en `people.muted_notifications`. La campana del header
  lista los suyos (30 días; no leídos desde `people.notifications_seen_at`).
- Respiración (`docs/respiracion.md`), en el menú del header: ejercicios guiados sin retenciones
  (`src/lib/breathing.ts`), ajustes en el dispositivo y recordatorio diario opcional
  (`people.breathing_reminder_time`, RPC `set_breathing_reminder`).
- Estiramientos (`docs/estiramientos.md`), en el mismo menú: rutinas guiadas con dibujos SVG propios
  hechos desde las articulaciones (`src/lib/stretchFigure.ts`; rutinas y tiempos en
  `src/lib/stretching.ts`). El tiempo elegido se guarda en el dispositivo. Racha por persona con
  comodín semanal: `stretch_sessions` (solo la RPC `log_stretch_session` escribe; la leen los del
  mismo grupo, página Rachas al tocar el fuego del header) y el cálculo en `src/lib/streak.ts`.
- Ejercicios (`/ejercicios`, en el menú) agrupa Respiración y Estiramientos.
- Hábitos y propósitos (`docs/habitos.md`), en el menú: `habits` y `habit_checks`, privados de cada
  persona (RLS); se marca hoy o ayer. Rachas y resumen del mes en `src/lib/habits.ts`; el resumen se
  comparte por WhatsApp desde la app.
- Cambios de estado delicados van por RPC (`create_group`, `approve_member`,
  `set_member_role`, `claim_profile`…), no por update directo.
- Apps de IA conectadas (`docs/ia.md`): Supabase Auth hace de servidor OAuth 2.1 (pantalla de permiso
  `/autorizar`, lista y «Quitar acceso» en Cuenta) y la Edge Function `mcp` es el servidor MCP, con el
  token de la persona (nunca service role). Sus tokens llevan `client_id` (`is_oauth_client()`): la
  función *pre-request* `check_api_request()` solo les deja una lista cerrada de tablas y RPCs y exige
  que su sesión siga viva; Storage y `push_subscriptions` se les cierran con políticas *restrictive*.
  **Si la función `mcp` empieza a usar otra tabla o RPC, añádela a esa lista** (y su test).
- Asistente (`docs/asistente.md`): la Edge Function `assistant` reutiliza las herramientas de `mcp` (sin servidor
  MCP, `assistant/toolbox.ts`) con la sesión normal de la persona y Claude Haiku por la API (secreto
  `ANTHROPIC_API_KEY`). Solo guarda la cuenta diaria (`assistant_requests`, solo por la RPC
  `start_assistant_request`, 60 mensajes en 24 h); la conversación vive en la app.

## Reglas de permisos

- Todas las tablas con RLS. La migración hace `revoke all` a `anon`/`authenticated` y
  concede solo lo necesario (por columna cuando aplica). Supabase da ALL por defecto a
  tablas nuevas: **cada tabla nueva necesita su revoke/grant explícito**.
  En Supabase Cloud `service_role` tampoco recibe nada por defecto: si una Edge Function usa
  una tabla, concédele a `service_role` justo lo que necesita.
- Funciones: `revoke execute on all functions` y lista explícita de `grant execute`.
  Al añadir una RPC, añádela a esa lista.
- Admin del grupo: gestiona miembros, perfiles sin cuenta y el calendario de otros
  (solo calendarios compartidos con ese grupo, nunca los privados).
- Cada cambio de permisos lleva su test en `supabase/tests/permissions.sql`.

## Comandos

```
npm run dev        # front en localhost:5173
npm run db:start   # Supabase local (requiere Docker Desktop arrancado); crea la clave ES256 local si falta
npm run db:reset   # aplica migraciones + seed.sql
npm run db:test    # tests de permisos; debe acabar en "N ok, 0 failed"
npm run db:types   # regenera src/lib/database.types.ts desde la BD local
npm test           # tests unitarios (Vitest): funciones puras y stores (con `src/stores/testSupabase.ts`)
npm run build      # vue-tsc + vite build
```

CI (`.github/workflows/ci.yml`) corre en cada PR: `npm test` y `build`, y en otro job levanta
Supabase desde cero (migraciones + seed) y pasa `db:test`. Los tests de permisos tienen que pasar
cualquier día de la semana: usa las fechas igual que `seed.sql` (`date_trunc('week', current_date)`
para el calendario, `current_date` para las tareas). Las funciones puras (`recurrence`, `days`,
`eventText`, `timeline`, `tasks`…) llevan sus tests al lado (`*.test.ts`); al cambiar una, añade el caso.

Datos de prueba (`seed.sql`), contraseña `demo1234`: `marta@ejemplo.com` (admin),
`daniel@ejemplo.com` (miembro), `lucia@ejemplo.com` (pendiente); perfiles sin cuenta
Abuela Carmen y Pablo (código `PABLO7Q4KM`); grupo "Casa Martín" (invitación `HUERTA7Q4K`). Calendario: "Trabajo" de Marta y "Colegio" de
Pablo compartidos en completo, "Gimnasio" de Daniel en modo ocupado, "Médico" de Marta privado.
Tareas: "Pendientes" de Marta compartida con el grupo y "Amigos con quien quedar" de Daniel privada.

## Convenciones

- Interfaz y mensajes en español de España. Semana empieza en lunes, formato 24 h,
  zona `Europe/Madrid` por defecto (cada grupo tiene la suya).
- Código, nombres y comentarios en inglés.
- Errores al usuario vía `friendlyError()` (`src/utils/errors.ts`); añade ahí los
  mensajes de nuevas excepciones SQL.
- Colores de persona: `src/utils/colors.ts` y `random_person_color()` en SQL deben
  coincidir (contraste suficiente con texto blanco).
- Preparada para PWA/Capacitor más adelante: nada que dependa solo de escritorio.
- Sin conexión: `public/sw.js` guarda la app (páginas primero a la red, `/assets/` con hash desde
  la caché; la lista la escribe el build en `/sw-precache.js`; con red muy lenta, a los 4 s abre la copia). `src/lib/offline.ts` guarda en el
  dispositivo lo último que mandó el servidor (sesión, grupo, lista de la compra), por cuenta, y
  lo borra al cerrar sesión. Sin red al abrir, `group.savedCopy` abre esa copia y al volver la red
  carga de verdad sin pantalla de carga. Los cambios de la compra esperan en la cola de
  `persist()` hasta que vuelva la red, o hasta que lleguen si hay mala cobertura (mientras la app siga
  abierta). Calendario y tareas no
  tienen copia: sin red muestran su error con «Reintentar».

## Forma de trabajar

- Luis (frontend dev) revisa todo. Un PR por bloque del plan, en rama `feat/...`;
  nunca commits directos a `main`.
- Migraciones: una nueva por PR (Luis las aplica en Supabase Cloud). Mientras no haya datos
  reales se puede rehacer una migración que aún no esté aplicada.
- Si el entorno de Claude no puede instalar dependencias ni levantar Docker (sandbox en
  la nube), probar el SQL en un Postgres local con un stub de Supabase **incluyendo
  `alter default privileges ... grant all on tables to anon, authenticated`** y un `realtime.send(payload, event, topic, private)` falso, y pedir a
  Luis que ejecute `db:reset`, `db:test`, `db:types` y `build`. Para probar la interfaz sin
  Docker sirve PostgREST (binario estático) sobre ese Postgres, con un proxy de Vite de
  `/rest/v1` y una sesión con JWT firmado a mano en `localStorage`.
- La Edge Function `mcp` importa de `src/` las funciones puras (`recurrence`, `eventText`, `mappers`,
  `types`, `text`, `errors`, `utils/isoDays.ts`): en esos ficheros, **imports relativos con `.ts` y sin
  Vue** (lo vigila `supabase/functions/mcp/imports.test.ts`). Las fechas puras están en `isoDays.ts`;
  `days.ts` las reexporta y añade el «hoy» reactivo. Se despliega con `--use-api` por eso.
- Lógica del calendario fuera de los componentes: fechas en `src/utils/days.ts`, repeticiones
  en `src/lib/recurrence.ts` (funciones puras), textos en `src/lib/eventText.ts` (y el texto de
  «Planificar con IA» en `src/lib/planText.ts`), datos en
  `src/stores/calendar.ts`. El store carga enteras las carpetas y los eventos que se repiten, pero
  los puntuales y las excepciones solo de un rango de días que crece cuando una vista pide días
  cerca del borde: las vistas llaman a `ensureLoaded(grupo, desde, hasta)` con lo que muestran y
  las del evento a `ensureEvent()` (trae el evento aunque esté fuera, p. ej. desde un aviso).
- Volver atrás siempre con `goBack()` de `src/router/back.ts` (como el botón atrás del móvil), no con
  un enlace fijo; el estado de las vistas (día, semana, filtros, día elegido del mes) va en la URL.
- Al desplegar en Supabase Cloud: proveedor Email activado, inicio de sesión anónimo
  desactivado, Site URL y Redirect URLs (`https://<app>.vercel.app/**`) configurados.
