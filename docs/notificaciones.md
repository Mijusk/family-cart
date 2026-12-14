# Notificaciones — Diseño V1

Avisos en el móvil (Web Push) aunque la app esté cerrada. Funcionan en Android y en el ordenador
desde el navegador; en iPhone/iPad (iOS 16.4 o posterior) solo con la app añadida a la pantalla de
inicio y abierta desde ese icono.

## 1. Decisiones (con Luis, 18-oct)

1. **Qué avisa:** recordatorios de eventos, cambios en tus eventos, tareas que te asignan, tareas
   para hoy, solicitudes para entrar en un grupo (a sus administradores) y que te acepten en uno.
   La compra no avisa (decisión de Luis, 19-oct).
2. **Recordatorio por evento**, uno solo, en el formulario: Sin aviso · Al empezar · 15 minutos ·
   1 hora · 1 día · 1 semana antes · Personalizado (días, horas y minutos; como mucho 30 días).
   Es del evento, no de cada persona. En los que se repiten, avisa en cada repetición; un día
   cambiado o cancelado se respeta.
3. **A quién avisa un evento:** al dueño de la carpeta y a los participantes ("Con quién") que
   tengan cuenta. Compartir la carpeta con un grupo no avisa a nadie más. Si el dueño o un
   participante es un perfil sin cuenta (un niño), avisa a los administradores de los grupos con
   los que está compartido el evento (por la carpeta o como grupo extra) en los que está ese perfil.
4. **Evento de todo el día:** cuenta como si empezara a las 09:00 (hora del evento).
5. **Tareas:** avisa a cada persona que se añade a la tarea, salvo a quien se añade a sí mismo. Un
   perfil sin cuenta no recibe nada.
6. **Cada dispositivo se activa aparte**, desde Cuenta → «Avisos en este dispositivo». Al cerrar
   sesión, ese dispositivo deja de recibir los avisos de esa cuenta.
7. **Cambios en eventos:** a los mismos que el recordatorio (dueño y participantes, o los admins
   por un perfil sin cuenta), menos a quien hace el cambio. Avisa al cambiar hora, fecha, título,
   lugar, repetición o carpeta, al cancelar o cambiar un solo día y al borrar; las notas no. Solo si
   al evento le quedan días por delante. Varios guardados seguidos o un «Deshacer» dejan solo la
   última noticia (lo que aún no se ha enviado se descarta).
8. **Tareas para hoy:** a las 09:00 del día de la tarea (zona del primer grupo con el que está
   compartida la lista, o de un grupo de su dueña), a los asignados; sin asignados, a la dueña de la
   lista. Las hechas o borradas no avisan.
9. **Qué te avisa:** en Cuenta, cada persona apaga los tipos que no quiere
   (`people.muted_notifications`); vale para todos sus dispositivos.

## 2. Cómo funciona

```
pg_cron (cada minuto) → dispatch_notifications()
   ├─ enqueue_event_reminders(): escribe en notifications los recordatorios que tocan
   ├─ enqueue_task_reminders(): las tareas para hoy, a las 09:00
   └─ si hay algo pendiente: pg_net → Edge Function send-notifications
triggers en tasks, members, events y event_exceptions → notifications (tarea asignada, solicitud,
   aceptado en un grupo, cambio en un evento)
send-notifications: marca como enviadas las pendientes y las manda a cada dispositivo (web-push)
public/sw.js (en el móvil): muestra el aviso; al tocarlo abre la app en esa pantalla
```

- **`push_subscriptions`**: un dispositivo de una persona (`endpoint`, claves). Se guarda con la RPC
  `save_push_subscription` (si el dispositivo era de otra cuenta, pasa a la nueva); cada uno ve y
  borra solo los suyos. La función borra los que el navegador ya no acepta (404/410).
- **`notifications`**: la cola. Solo la base de datos y la función (service role, con `grant`
  explícito: Supabase Cloud no se lo da solo) la tocan. Una
  `dedupe_key` evita escribir dos veces el mismo recordatorio. Las de más de 1 hora sin enviar ya no
  se envían, y todas se borran a los 7 días.
- **Recordatorios**: `enqueue_event_reminders(at)` mira los últimos 15 minutos (por si una vuelta de
  pg_cron se retrasa) y repite en SQL la lógica de `src/lib/recurrence.ts` (`is_series_date`).
- **`events.reminder_minutes`**: minutos antes del inicio; `null` = sin aviso.
- **Texto**: título del evento y «Hoy a las 17:30 · Clínica Sonrisas», «Mañana, todo el día»,
  «lun 20 oct a las 09:00».

## 3. Puesta en marcha en Supabase Cloud (una vez)

En PowerShell, en la carpeta del repo:

1. **Claves VAPID** (identifican a la app ante Google/Apple/Mozilla):
   `npx web-push generate-vapid-keys`. Guarda la pública y la privada; la privada no va al repo.
2. **Secretos de la función** (cambia los valores):
   ```
   npx supabase secrets set VAPID_PUBLIC_KEY=<pública> VAPID_PRIVATE_KEY=<privada> VAPID_SUBJECT=mailto:<tu email> NOTIFICATIONS_SECRET=<una contraseña larga inventada>
   ```
3. **Subir la función**, sin comprobación de JWT (la protege `NOTIFICATIONS_SECRET`):
   `npx supabase functions deploy send-notifications --no-verify-jwt`
4. **Migración**: `npx supabase db push`.
5. **Dos secretos en Vault** (Dashboard → SQL Editor), para que pg_cron sepa a quién llamar:
   ```sql
   select vault.create_secret('https://rbyevwmyusknlrltijxe.supabase.co/functions/v1/send-notifications', 'notifications_function_url');
   select vault.create_secret('<la misma NOTIFICATIONS_SECRET>', 'notifications_secret');
   ```
6. **Vercel**: variable de entorno `VITE_VAPID_PUBLIC_KEY` = la clave pública (Production y Preview)
   y volver a desplegar.

Hasta el paso 5 no se envía nada: los avisos esperan en la cola (y caducan en 1 hora).

Comprobar: activa los avisos en tu móvil, asígnate una tarea desde otra cuenta o pon un evento con
«Al empezar» dentro de 2 minutos. Si no llega: Dashboard → Edge Functions → send-notifications →
Logs, y en SQL `select * from notifications order by created_at desc limit 10`.

En local (`npm run db:start`) la función no arranca (`edge-runtime` está excluido) y no hay secretos
en Vault, así que los avisos solo se quedan en la cola; los tests lo cubren.

## 4. Fuera de esta V1

- Silenciar un grupo o un evento concreto.
- Varios recordatorios por evento, o recordatorios personales distintos del evento.
- Avisos de la compra.
- App nativa (Capacitor): cambiaría el envío a FCM/APNs, no la cola.

## 5. La campana: últimos avisos (12-nov)

- En el header (`AppHeader.vue`), con un número rojo con los no leídos. Abre `/avisos`
  (`NotificationsView.vue`): los de los últimos 30 días, por día, y al tocar uno abre su pantalla.
- Cada persona lee las suyas de `notifications` (política «see my notifications»; solo `id`,
  `person_id`, `kind`, `title`, `body`, `url`, `created_at`). Salen aunque el dispositivo no tenga
  los avisos push activados. Las apps de IA no las leen (`check_api_request`).
- No leídos: los posteriores a `people.notifications_seen_at`, que mueve la RPC
  `mark_notifications_seen()` al abrir la lista (vale para todos los dispositivos).
- La cola guarda 30 días (antes 7); la función sigue enviando solo los de menos de 1 hora.
- La lista se recarga al volver a la app y cuando llega un push con la app abierta (`sw.js` avisa
  a la ventana con `postMessage`).

## 6. Recordatorio para respirar (12-nov)

- `people.breathing_reminder_time` (hora local, `null` = ninguno), solo con la RPC
  `set_breathing_reminder(at)`; se elige en Respiración (`docs/respiracion.md`).
- `enqueue_breathing_reminders(at)`, desde `dispatch_notifications()` cada minuto: tipo
  `breathing_reminder`, «Un momento para respirar», a `/respiracion`, en la zona del grupo más
  antiguo de la persona (`Europe/Madrid` sin grupo). Ventana de 15 minutos y `dedupe_key` por día.
- No sale en «Qué te avisa» de Cuenta: ya es opcional y se quita desde Respiración.

## Aviso de instalar la app

`src/components/InstallBanner.vue` (lógica en `src/lib/install.ts`), arriba de la pantalla con la sesión
abierta. En Chrome, Edge y Samsung Internet sale con un botón **Instalar** cuando el navegador lanza
`beforeinstallprompt` (y así no sale además su barra propia). En Safari de iPhone/iPad explica
Compartir → Añadir a pantalla de inicio. No sale si la app ya está abierta desde el icono, ni en
otros navegadores. La ✕ lo quita para siempre en ese dispositivo (`localStorage`).
