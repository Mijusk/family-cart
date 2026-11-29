# Pendientes para más adelante

Ideas que salieron de la investigación de apps parecidas (28 nov 2026, PDF en la carpeta del
proyecto, `investigacion/propuestas-apps-parecidas.pdf`) y que Luis dejó para después el 29 nov. Las
cuatro primeras (tareas en el calendario, calendario en el móvil, cumpleaños y pasillos de la
compra) ya están hechas. Están en el orden del PDF, de más a menos viable; cuando se retome una,
se decide con Luis y se pasa a su `docs/*.md`.

## Muy viable (un PR pequeño cada una)

- [ ] **Resumen del día por aviso**, a la hora que elija cada uno: «Hoy: 3 eventos, 2 tareas, falta
  leche». Con la cola de `notifications` y pg_cron, como el recordatorio de Respiración.
- [ ] **Festivos** de España y de la comunidad en Mes, Semana y Hoy, para ver los puentes. Datos
  públicos (p. ej. Nager.Date) o una tabla por año.
- [ ] **El tiempo en Hoy** (máx./mín., lluvia) con un consejo («coged paraguas»). Open-Meteo, gratis y
  sin clave; la ciudad del grupo.
- [ ] **Responder a un evento:** voy / no voy / quizá, y «Quitarme de este evento». Los permisos ya lo
  dejan; falta el botón.
- [ ] **Dictar** a la compra o a las tareas con el micrófono: «leche, pan y dos de tomate». API de voz
  del navegador: bien en Android, irregular en iPhone.

## Viable (PR mediano, con migración y decisiones de diseño)

- [ ] **Estrellas y premios para los hijos** (idea de Luis del 19 nov): ganan estrellas al hacer
  tareas o rutinas y las canjean por premios («peli el viernes»). La racha sirve de base.
- [ ] **Rutinas visuales para niños** (mañana, noche, mochila): pasos con dibujo y check, para los
  que aún no leen. Reutiliza la sesión guiada de Estiramientos.
- [ ] **Tareas de casa que se repiten y rotan:** «sacar la basura, cada martes, le toca a…» (turnos,
  el que quiera o fija). Hoy las tareas son de una vez, por diseño (`docs/tareas.md`).
- [ ] **Menú de la semana** (comida y cena) con «añadir ingredientes a la compra»; recetas desde un
  enlace en una segunda fase.
- [ ] **Pantalla de cocina:** una tablet o un móvil viejo siempre encendido con Hoy de todos, la compra
  y el tiempo (wakeLock, como en Respiración).
- [ ] **Recordatorio con «Hecho»:** repite el aviso hasta que se marca y los demás ven si se hizo (la
  pastilla de la abuela).
- [ ] **Comentarios en un evento** («¿quién lleva a Pablo?»), con aviso a los participantes y en
  tiempo real.
- [ ] **Precios y total de la compra:** el precio se recuerda por producto; total al ir marcando y
  gasto por mes en Historial.
- [ ] **Ficha de cada persona:** alergias, médico, teléfonos de emergencia, tallas. Datos delicados:
  permisos finos.
- [ ] **Más repeticiones:** cada 3 semanas, «último viernes del mes», turnos 4×4. Toca
  `recurrence.ts`, el modo ocupado, el `.ics` y el conector de IA.

## Poco viable ahora

- [ ] **IA dentro de la app** (foto de la circular del cole → eventos): cada uso cuesta dinero (API de
  Claude). Hoy se hace desde Claude con el conector (`docs/ia.md`).
- [ ] **Importar calendarios de fuera** (cole, trabajo) y mantenerlos al día: sincronización
  periódica, duplicados y cambios.
- [ ] **Ubicación y avisos de llegada:** una web instalada no lee la ubicación en segundo plano;
  necesita Capacitor.
- [ ] **Widgets, reloj, Siri o Alexa:** solo con app nativa (Capacitor).
- [ ] **Despensa, caducidades y escáner de códigos:** mucho mantenimiento para poco uso.
- [ ] **Ofertas, folletos y compra online:** los súper de España no tienen API pública.

## Otras ideas que siguen en pie

- [ ] Líneas por persona en Hoy.
- [ ] Buscar (eventos, tareas, compra).
- [ ] Pasillos: un orden por súper (Mercadona y Lidl no son iguales) y aprender el pasillo de lo que
  se va marcando en el carrito (`docs/compra.md`).
