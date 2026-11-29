# Lista de la compra

El modelo de la compra (`products`, `items`, `trips`, carpetas, sin conexión) está resumido en
`CLAUDE.md`. Aquí, lo que se ha ido decidiendo después.

## Pasillos (29 nov 2026)

En **Modo compra**, «Por coger» va por pasillos del súper, en el orden en que la familia lo
recorre, para no ir y volver. Salió de la investigación de apps parecidas (28 nov; lo hacen
AnyList, OurGroceries y Bring!) y Luis lo eligió el 29 nov. La lista normal sigue igual (por
carpetas y lo último añadido arriba): los pasillos solo ayudan dentro del súper.

- **Pasillos fijos** (`AISLES` en `src/lib/aisles.ts`): Fruta y verdura, Panadería, Carne, Pescado,
  Charcutería y quesos, Lácteos y huevos, Despensa, Desayuno y dulces, Bebidas, Congelados, Limpieza
  y hogar, Higiene y farmacia, Bebé, Mascotas y Otros. Los mismos ids están en los `check` de la
  migración `20261129120000` (un test compara las dos listas).
- **Adivinar el pasillo** (`guessAisle()`): un diccionario en español de casi 600 productos y
  marcas comunes, sin acentos y en singular (acepta plurales: «tomates», «limones», «nueces»). Gana la
  frase más larga que aparezca en el nombre, así «tomate frito» va a Despensa y «tomate» a Fruta y
  verdura. Lo que no encaja va a Otros. Sin llamadas a ningún servicio: funciona sin conexión.
- **Corregirlo para el grupo:** al editar un producto de la lista, el desplegable «Pasillo». Se
  guarda en `products.aisle` con la RPC `set_product_aisle(gid, nombre, pasillo)` (cualquier miembro
  activo, como el resto de la lista; crea el producto si aún no existía, con `times_used = 0`). Elegir
  el pasillo que la app adivina, o no pasar pasillo, vuelve a la adivinanza (`aisle` null). Va por la
  cola de `persist()`, así que también espera sin conexión.
- **Orden del súper:** en Modo compra, «Ordenar pasillos» junto a «Por coger» abre la lista de
  pasillos con flechas para subir y bajar. Se guarda para todo el grupo en `groups.aisle_order`
  con la RPC `set_aisle_order(gid, pasillos)` (cualquier miembro activo; sin lista o vacía, vuelve al
  orden de la app). Los pasillos que no están en la lista guardada van detrás, en el orden de la app
  (`aisleOrder()`).
- Las cabeceras de pasillo no salen si todo lo que queda es de Otros.

Más adelante, si se pide: un orden por súper (Mercadona y Lidl no son iguales), y aprender el
pasillo de lo que la familia va marcando en el carrito.
