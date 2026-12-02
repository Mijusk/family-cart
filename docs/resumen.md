# Resumen del mes — Diseño V1

Pedido de Luis (2-dic): un resumen del mes sencillo y bonito, que salga solo, «como una historia de
Instagram» que se va pasando, y que se pueda compartir. Centrado en tareas y estiramientos.

## 1. Qué enseña

Pantallas a pantalla completa (`src/views/RecapView.vue`, `/resumen/:mes?`, p. ej. `/resumen/2026-11`;
sin mes, el último terminado), cada una con su color:

1. **Portada**: «Tu noviembre».
2. **Tareas** (si el grupo usa Tareas): las que marqué yo en el mes, comparación con el mes anterior
   («+20 % que en octubre») y cuántas de las que tenían fecha hice a tiempo.
3. **Estiramientos**: días que estiré, comparación, calendario del mes (días hechos y comodines),
   mejor racha alcanzada en el mes (una racha que viene de antes cuenta entera) y comodines usados.
4. **En familia** (si hay más personas con cuenta en el grupo y alguien hizo algo): tareas y días
   estirando de cada uno. Solo cuentan las tareas de listas compartidas con el grupo (las privadas
   de los demás no se ven).
5. **Cierre**: una frase de ánimo según el mes, «Compartir» y «Ver otra vez».

Cada pantalla dura 6 s con barras arriba. Tocar a la derecha pasa, a la izquierda vuelve; deslizar
de lado también; mantener el dedo pausa; deslizar hacia abajo o la ✕ cierran.

## 2. Cuándo sale

- **Solo**: la primera semana de cada mes (días 1–7 en la zona del grupo), la primera vez que se abre
  la app en una pestaña (Hoy, Semana, Mes, Tareas, Compra, Grupo), si el mes anterior tiene algo
  que contar. Una vez por mes y dispositivo (`recapSeen`, guardado con `saveSnapshot`; se borra al cerrar sesión).
- **Siempre** desde el menú: «Resumen del mes».
- Sin aviso push en esta V1.

## 3. Compartir

`src/lib/recapImage.ts` dibuja en un canvas una imagen de 1080 × 1920 (tamaño historia) con mis
números (sin nombres de nadie) y la comparte con la Web Share API; donde no se puede, la descarga.

## 4. Datos

Sin migración: `src/stores/recap.ts` lee con los permisos de la persona las tareas hechas en el mes
y el anterior (`tasks.done_at`, `done_by`, `due_date`), las listas compartidas con el grupo y los
días de `stretch_sessions` (los suyos y los de su grupo). El cálculo es puro, en
`src/lib/monthRecap.ts` (con tests); la racha sale de `streakDays()` de `src/lib/streak.ts`, la misma
que usa el fuego.
