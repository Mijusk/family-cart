# Asistente dentro de la app — Diseño V1

Un chat dentro de Family-App para apuntar cosas hablando, escribiendo o mandando una foto o un PDF:
«apunta leche y huevos», «dentista el jueves a las 17:30», la foto del horario de natación. Escribe en
la cuenta de quien lo usa, con las mismas herramientas que el conector de IA (`docs/ia.md`).

## 1. Decisiones (con Luis, 13-dic)

1. **Dónde:** primer botón de la barra de abajo, a la izquierda («Asistente», icono de chispa). Abre el
   chat a pantalla completa. No es un botón flotante porque taparía los botones grandes de abajo
   (`.dock`). Se abre con `#asistente` en la URL, así que el botón atrás del móvil lo cierra.
2. **Modelo:** Claude Haiku 5.5 (`claude-haiku-5-5`) por la API de Claude, pagado con los créditos de API
   que trae el plan Max de Luis (100 $/mes, organización «Luis's Individual Org», sin tarjeta: si se acaban,
   el asistente deja de responder hasta el mes siguiente, nunca cobra). Esfuerzo `low` para texto y
   `medium` cuando llega una foto o un PDF (leer bien un horario importa más que la velocidad).
3. **Confirmación solo con fotos y PDF.** Lo que se escribe o se dicta se apunta directamente y luego dice
   qué ha apuntado. Con una foto o un PDF, primero enseña la lista de lo que apuntaría y pregunta
   «¿Lo apunto?». Lo decide el prompt (`assistant/prompt.ts`); a las herramientas se les quita la frase
   de confirmar que llevan para el conector.
4. **Entradas:** texto, dictado, foto y PDF.
   - **Dictado:** el del propio móvil (Web Speech API, `src/lib/dictation.ts`), que pasa la voz a texto
     mientras se habla. Gratis y no se graba nada. **Solo en móviles y tablets** (14-dic): Chrome en
     Android y Safari en iPhone lo hacen bien, pero Chrome en el PC falla a menudo (su servicio de voz
     responde `network`), así que allí no sale el micrófono y se escribe. Una frase cada vez (el modo
     continuo repite palabras en Android); volver a tocar el micrófono añade a lo que ya hay. La API de
     Claude no acepta audio, así que notas de voz grabadas o dictado en el PC necesitarían otro servicio
     de transcripción (Groq u OpenAI, con cuenta aparte): Luis prefirió no añadirlo (14-dic).
   - **Fotos:** se reducen en el móvil a 1568 px de lado (lo que el modelo lee) en JPEG, unos cientos de KB.
   - **PDF:** tal cual, hasta 4 MB.
5. **Límite:** 60 mensajes por persona en 24 horas (`start_assistant_request`), para que una cuenta no gaste
   los créditos. Con 10 al día entre toda la familia, el gasto es de céntimos al mes.
6. **La conversación no se guarda en ningún sitio:** vive en el móvil mientras la app está abierta
   (`src/stores/assistant.ts`) y se borra con «Nueva», al cerrar sesión o al cerrar la app.

## 2. Cómo funciona

```
App (AssistantChat) ── POST /functions/v1/assistant { history, text, attachment } con la sesión de la persona
   Edge Function assistant
     ├─ withSupabase(): comprueba el token → cliente con ESA sesión (nunca service role)
     ├─ start_assistant_request() → cuenta y límite diario
     ├─ mensaje nuevo = [foto o PDF] + «[Enviado: lunes 14 dic 2026, 10:05 (Europe/Madrid)]» + texto
     ├─ bucle con la API de Claude (Haiku): tool_use → ejecuta las herramientas aquí → tool_result …
     └─ devuelve { history, reply, remaining }: la app guarda history y lo manda con el siguiente mensaje
```

- **Herramientas:** las del conector (`supabase/functions/mcp/calendar.ts`, `tasks.ts`, `shopping.ts`),
  sin servidor MCP: `assistant/toolbox.ts` les pasa un sustituto de `McpServer` que solo guarda lo que
  registran, convierte su esquema zod a JSON Schema y las ejecuta en la misma petición. Cualquier cambio
  en una herramienta vale para los dos.
- **Permisos:** la sesión es la normal de la app (sin `client_id`), así que `check_api_request()` no la
  limita: el asistente puede lo mismo que la persona en la app, pero solo a través de esas herramientas,
  que no borran nada. Todo pasa por RLS.
- **La fecha va en cada mensaje**, no en el prompt: el prompt no cambia en toda la conversación y la
  historia solo crece (la API invalida el razonamiento guardado si se edita lo anterior).
- **Ficheros:** `index.ts` (petición, bucle y errores), `conversation.ts` (funciones puras con sus tests:
  validar lo que manda la app, el mensaje con la hora, el texto de la respuesta), `toolbox.ts`, `prompt.ts`.
  En la app: `src/components/AssistantChat.vue`, `src/stores/assistant.ts`, `src/lib/attachments.ts`,
  `src/lib/dictation.ts` y `src/lib/assistantText.ts` (los enlaces de la respuesta se convierten en
  botones que abren el evento, la tarea o la lista dentro de la app).

## 3. Despliegue

1. Aplicar la migración `20261213120000_assistant.sql` en Supabase Cloud.
2. Crear una clave de API en platform.claude.com (organización de Luis) y guardarla como secreto:
   `npx supabase secrets set ANTHROPIC_API_KEY=...`
3. Desplegar: `npx supabase functions deploy assistant --use-api` (importa de `../mcp` y de `src/`, como
   `mcp`; `verify_jwt = false` en `config.toml`, la comprobación la hace `withSupabase()`).

Si no hay clave, el chat responde «El asistente no está configurado todavía».

## 4. Pendiente / ideas

- Notas de voz grabadas (además del dictado), con un servicio de transcripción.
- Si algún día la usan otras familias, revisar las condiciones de los créditos (son para el titular de la
  cuenta) y el gasto.
