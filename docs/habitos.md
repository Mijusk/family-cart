# Hábitos y propósitos

Pedido por Luis el 14-dic-2026. En el menú de tres rayas, entrada **Hábitos** (`/habitos`), con el
título «Hábitos y propósitos».

## Qué es

- Cada persona apunta lo que se propone hacer cada día y lo marca cuando lo hace.
- **Hábito**: sin fecha de fin («Leer 15 minutos»).
- **Propósito**: lo mismo, pero durante N días desde el día que se apunta («Sin azúcar», 30 días).
  Opciones rápidas 7, 21, 30 y 66 días, u otro número (1–366).
- Al añadir salen **10 ideas** (`SUGGESTIONS` en `src/lib/habits.ts`); se puede escribir uno propio
  con su icono (emoji).
- Se marca **hoy**, y **ayer** si se olvidó (tira de los últimos siete días en cada tarjeta). Los días
  anteriores no se pueden rellenar: lo impide también la base de datos.
- «Dejarlo» lo quita del día a día pero lo deja en los resúmenes de los meses que se llevó; se puede
  «Retomar». «Borrar» lo elimina con sus días (pide tocar dos veces).

## Resumen del mes

`/habitos/resumen?mes=2026-11` (sin `mes`, el mes en curso hasta hoy). Por hábito: días cumplidos de
los posibles, porcentaje y mejor racha dentro del mes; arriba, el total y una frase según cómo ha ido.
Durante los siete primeros días de cada mes, la página de Hábitos enseña la tarjeta «Ya está tu resumen
de …» del mes anterior.

**Compartir por WhatsApp**: con el menú de compartir del móvil (`navigator.share`) y, donde no lo hay
(ordenador), abre `wa.me` con el texto para elegir el grupo de la familia. También «Copiar el texto».
El texto lo hace `shareText()`.

Cuentas (`monthSummary()`):
- Un día es posible si el hábito estaba en marcha: desde su inicio, hasta su fin (propósito) o el día
  antes de dejarlo, y no más allá de hoy.
- Hoy solo cuenta como posible una vez marcado (aún hay tiempo).

## Datos

Migración `20261214120000_habits.sql`:
- `habits` (`person_id` por defecto `my_person_id()`, `title`, `emoji`, `target_days` null = hábito,
  `start_day`, `archived_on`). Privada: cada uno solo ve y cambia los suyos (RLS). `start_day` y
  `person_id` no se pueden cambiar (grants por columna).
- `habit_checks` (`habit_id`, `day`), clave (habit_id, day). Insertar y borrar solo en hábitos propios
  y para días entre `current_date - 2` y `current_date + 1` (el día del dispositivo puede ir uno por
  delante o por detrás).
- Las rachas y los resúmenes se calculan en la app (`src/lib/habits.ts`, con tests).
- No están en la lista de `check_api_request()`: el conector de IA no los ve.

Store `src/stores/habits.ts`: sin copia para sin conexión (como tareas); marcar se ve al instante y se
deshace si falla.

## Ejercicios

En el mismo cambio, **Respiración** y **Estiramientos** salen del menú y pasan a estar dentro de
**Ejercicios** (`/ejercicios`), con una tarjeta para cada una. Sus páginas y rutas no cambian; tienen
un «Volver» a Ejercicios.

## Pendiente / ideas

- Aviso (push) el día 1 de cada mes con el resumen.
- Compartir el resumen como imagen además de texto.
- Ver los hábitos de la familia (ahora son privados y solo se comparten a mano).
