import { normalizeName } from '@/utils/text'

// The supermarket's aisles for the shopping list (docs/compra.md): each product goes to one,
// guessed from its name with a Spanish dictionary, unless the group put it somewhere else
// (products.aisle). Modo compra walks them in the group's order (groups.aisle_order) or this one.
// The ids are also in the migration's checks (20261129120000_feed_birthdays_aisles.sql; aisles.test.ts
// compares both lists).

export const AISLES = [
  { id: 'fruta', name: 'Fruta y verdura' },
  { id: 'panaderia', name: 'Panadería' },
  { id: 'carne', name: 'Carne' },
  { id: 'pescado', name: 'Pescado' },
  { id: 'charcuteria', name: 'Charcutería y quesos' },
  { id: 'lacteos', name: 'Lácteos y huevos' },
  { id: 'despensa', name: 'Despensa' },
  { id: 'desayuno', name: 'Desayuno y dulces' },
  { id: 'bebidas', name: 'Bebidas' },
  { id: 'congelados', name: 'Congelados' },
  { id: 'limpieza', name: 'Limpieza y hogar' },
  { id: 'higiene', name: 'Higiene y farmacia' },
  { id: 'bebe', name: 'Bebé' },
  { id: 'mascotas', name: 'Mascotas' },
  { id: 'otros', name: 'Otros' },
] as const

export type AisleId = (typeof AISLES)[number]['id']

const IDS = new Set<string>(AISLES.map((a) => a.id))

export function isAisleId(value: unknown): value is AisleId {
  return typeof value === 'string' && IDS.has(value)
}

export function aisleName(id: AisleId): string {
  return AISLES.find((a) => a.id === id)!.name
}

/**
 * Words (without accents, singular) for each aisle. Several words are a phrase; the longest
 * phrase found in a name wins, so «tomate frito» goes to Despensa and «tomate» to Fruta y verdura.
 */
const WORDS: Record<Exclude<AisleId, 'otros'>, string[]> = {
  fruta: [
    'fruta', 'verdura', 'hortaliza', 'manzana', 'pera', 'platano', 'banana', 'naranja', 'mandarina', 'clementina', 'limon',
    'lima', 'pomelo', 'uva', 'fresa', 'freson', 'frambuesa', 'arandano', 'mora', 'cereza', 'picota', 'melocoton', 'nectarina',
    'albaricoque', 'ciruela', 'kiwi', 'mango', 'pina', 'melon', 'sandia', 'papaya', 'aguacate', 'granada', 'higo', 'caqui',
    'chirimoya', 'coco', 'tomate', 'tomate cherry', 'lechuga', 'cogollo', 'escarola', 'canonigo', 'rucula', 'espinaca',
    'acelga', 'col', 'repollo', 'lombarda', 'brocoli', 'coliflor', 'romanesco', 'kale', 'zanahoria', 'patata', 'boniato',
    'batata', 'cebolla', 'cebolleta', 'chalota', 'ajo', 'puerro', 'apio', 'pimiento', 'guindilla', 'pepino', 'calabacin',
    'calabaza', 'berenjena', 'judia verde', 'judias verdes', 'guisante fresco', 'haba fresca', 'alcachofa', 'esparrago',
    'champinon', 'seta', 'perejil', 'cilantro', 'albahaca', 'hierbabuena', 'menta fresca', 'jengibre', 'remolacha',
    'rabano', 'nabo', 'endibia', 'germinado', 'ensalada', 'maiz dulce fresco',
  ],
  panaderia: [
    'pan', 'barra', 'baguette', 'chapata', 'hogaza', 'pan de molde', 'pan integral', 'pan rallado', 'biscote', 'tostada',
    'colin', 'pico', 'regana', 'bollo', 'croissant', 'cruasan', 'napolitana', 'ensaimada', 'magdalena', 'bizcocho',
    'tarta', 'empanada', 'empanadilla', 'tortita', 'pita', 'wrap', 'tortilla de trigo', 'tortilla mexicana', 'hamburguesa pan',
    'pan de hamburguesa', 'pan de perrito',
  ],
  carne: [
    'carne', 'pollo', 'pechuga', 'muslo', 'contramuslo', 'alita', 'pavo', 'ternera', 'vacuno', 'buey', 'cerdo', 'lomo',
    'solomillo', 'chuleta', 'costilla', 'panceta', 'secreto', 'presa', 'cordero', 'conejo', 'filete', 'entrecot',
    'carne picada', 'picada', 'hamburguesa', 'albondiga', 'salchicha', 'longaniza', 'butifarra', 'morcilla', 'chistorra',
    'pinchito', 'escalope', 'cachopo', 'higado', 'rabo', 'osobuco', 'carrillada', 'codillo',
  ],
  pescado: [
    'pescado', 'merluza', 'bacalao', 'salmon', 'dorada', 'lubina', 'rape', 'lenguado', 'gallo', 'sardina', 'boqueron',
    'anchoa fresca', 'caballa', 'jurel', 'atun fresco', 'bonito fresco', 'emperador', 'pez espada', 'trucha', 'sepia', 'calamar',
    'chipiron', 'pulpo', 'gamba', 'langostino', 'cigala', 'mejillon', 'almeja', 'berberecho', 'navaja', 'marisco',
    'surimi', 'gula', 'palito de cangrejo',
  ],
  charcuteria: [
    'jamon', 'jamon serrano', 'jamon iberico', 'jamon york', 'jamon cocido', 'paleta', 'fiambre', 'pechuga de pavo', 'lomo embuchado',
    'chorizo', 'salchichon', 'fuet', 'longaniza curada', 'sobrasada', 'mortadela', 'bacon', 'beicon', 'cecina', 'pate',
    'foie', 'queso', 'queso fresco', 'queso rallado', 'mozzarella', 'burrata', 'parmesano', 'manchego', 'cheddar', 'brie',
    'camembert', 'roquefort', 'gouda', 'emmental', 'edam', 'requeson', 'tranchete', 'hummus', 'guacamole',
  ],
  lacteos: [
    'leche', 'leche entera', 'leche semidesnatada', 'leche desnatada', 'leche sin lactosa', 'yogur', 'yogurt', 'kefir',
    'mantequilla', 'margarina', 'nata', 'nata para cocinar', 'nata para montar', 'cuajada', 'natilla', 'flan', 'arroz con leche',
    'actimel', 'danone', 'petit suisse', 'huevo', 'docena de huevos', 'bebida de avena', 'bebida de soja', 'bebida de almendra',
    'leche de avena', 'leche de soja', 'leche de almendra', 'batido', 'postre',
  ],
  despensa: [
    'arroz', 'pasta', 'macarron', 'espagueti', 'spaghetti', 'tallarin', 'fideo', 'fideua', 'lasana', 'canelon', 'ravioli',
    'tortellini', 'cuscus', 'quinoa', 'legumbre', 'lenteja', 'garbanzo', 'alubia', 'judia blanca', 'judia pinta', 'harina',
    'levadura', 'maicena', 'azucar', 'sal', 'pimienta', 'oregano', 'pimenton', 'comino', 'canela', 'curry', 'especia',
    'avecrem', 'pastilla de caldo', 'caldo', 'sopa', 'aceite', 'aceite de oliva', 'aceite de girasol', 'vinagre', 'tomate frito',
    'tomate triturado', 'tomate natural', 'salsa', 'ketchup', 'mayonesa', 'mostaza', 'alioli', 'soja salsa', 'salsa de soja',
    'conserva', 'lata', 'atun', 'bonito', 'atun en lata', 'sardinas en lata', 'mejillones en lata', 'berberechos en lata',
    'anchoa', 'aceituna', 'pepinillo', 'alcaparra', 'pimiento del piquillo', 'maiz', 'garbanzos cocidos', 'lentejas cocidas',
    'pure', 'pure de patata', 'patatas fritas', 'snack', 'frutos secos', 'almendra', 'nuez', 'cacahuete', 'pistacho',
    'avellana', 'pipa', 'anacardo', 'pasa', 'datil', 'crema de cacahuete', 'tahini', 'nachos', 'palomitas', 'gazpacho',
    'salmorejo', 'caldo de pollo',
  ],
  desayuno: [
    'cafe', 'cafe molido', 'capsula', 'capsulas de cafe', 'descafeinado', 'te', 'infusion', 'manzanilla', 'poleo', 'tila',
    'cacao', 'colacao', 'nesquik', 'cereal', 'muesli', 'avena', 'copos de avena', 'galleta', 'mermelada', 'confitura', 'miel',
    'crema de cacao', 'nocilla', 'nutella', 'chocolate', 'bombon', 'caramelo', 'chicle', 'gominola', 'chuche', 'turron',
    'polvoron', 'mantecado', 'barrita', 'tortitas de arroz', 'sirope', 'donut', 'bolleria',
  ],
  bebidas: [
    'agua', 'agua con gas', 'agua mineral', 'refresco', 'coca cola', 'cocacola', 'fanta', 'sprite', 'aquarius', 'nestea',
    'tonica', 'gaseosa', 'zumo', 'nectar', 'cerveza', 'cerveza sin alcohol', 'vino', 'vino tinto', 'vino blanco', 'cava',
    'sidra', 'vermut', 'licor', 'ron', 'ginebra', 'whisky', 'vodka', 'tinto de verano', 'bebida isotonica', 'isotonica',
    'bebida energetica', 'red bull', 'kombucha', 'horchata', 'granizado',
  ],
  congelados: [
    'congelado', 'helado', 'polo', 'pizza', 'pizza congelada', 'croqueta', 'nugget', 'san jacobo', 'varitas de merluza',
    'palitos de pescado', 'gyoza', 'patatas congeladas', 'verdura congelada', 'menestra', 'salteado', 'guisantes congelados',
    'lasana congelada', 'masa de hojaldre', 'hojaldre', 'masa de pizza', 'empanadillas congeladas', 'cubitos', 'hielo picado',
  ],
  limpieza: [
    'detergente', 'suavizante', 'lejia', 'amoniaco', 'friegasuelos', 'limpiador', 'limpiacristales', 'desengrasante',
    'lavavajillas', 'pastillas lavavajillas', 'abrillantador', 'sal lavavajillas', 'jabon de lavadora', 'quitamanchas', 'estropajo',
    'bayeta', 'fregona', 'escoba', 'recogedor', 'guante', 'bolsa de basura', 'bolsas de basura', 'papel de cocina',
    'papel de aluminio', 'papel aluminio', 'film', 'papel film', 'papel de horno', 'servilleta', 'pañuelo', 'panuelo',
    'insecticida', 'ambientador', 'vela', 'pila', 'bombilla', 'cerilla', 'mechero', 'pinza', 'tupper', 'cubo',
    'antical', 'wc pato', 'pato wc', 'quitagrasas', 'mopa',
  ],
  higiene: [
    'papel higienico', 'gel', 'gel de ducha', 'champu', 'acondicionador', 'mascarilla', 'jabon', 'jabon de manos', 'desodorante',
    'colonia', 'perfume', 'crema', 'crema hidratante', 'crema solar', 'protector solar', 'body milk', 'pasta de dientes',
    'dentifrico', 'cepillo de dientes', 'cepillo', 'enjuague', 'colutorio', 'hilo dental', 'cuchilla', 'maquinilla',
    'espuma de afeitar', 'compresa', 'tampon', 'salvaslip', 'algodon', 'bastoncillo', 'tirita', 'apósito', 'aposito',
    'ibuprofeno', 'paracetamol', 'aspirina', 'termometro', 'suero', 'suero fisiologico', 'alcohol', 'agua oxigenada',
    'betadine', 'vitamina', 'leche limpiadora', 'desmaquillante', 'toallita desmaquillante', 'laca', 'gomina', 'tinte',
    'pañuelos de papel', 'panuelos de papel', 'preservativo', 'lentillas', 'liquido de lentillas',
  ],
  bebe: [
    'pañal', 'panal', 'toallita', 'toallitas', 'potito', 'papilla', 'leche de continuacion', 'leche infantil', 'biberon',
    'chupete', 'tetina', 'crema de pañal', 'crema de panal', 'colonia de bebe', 'gel de bebe', 'champu de bebe',
  ],
  mascotas: [
    'pienso', 'comida de perro', 'comida para perro', 'comida de gato', 'comida para gato', 'arena', 'arena de gato',
    'arena para gato', 'lata de gato', 'lata de perro', 'snack de perro', 'premio para perro', 'antiparasitario', 'collar',
    'golosina para perro',
  ],
}

interface Entry {
  words: string[]
  aisle: AisleId
}

/** Every phrase, split in words, longest (most words, then most letters) first. */
const ENTRIES: Entry[] = Object.entries(WORDS)
  .flatMap(([aisle, phrases]) => phrases.map((p) => ({ words: normalizeName(p).split(' '), aisle: aisle as AisleId })))
  .sort((a, b) => b.words.length - a.words.length || b.words.join(' ').length - a.words.join(' ').length)

/** A word of the name matches a word of the dictionary: the same, its plural, or longer from 5 letters. */
function sameWord(name: string, word: string): boolean {
  if (name === word || name === `${word}s` || name === `${word}es`) return true
  // «limón» → «limones»; «pez» → «peces».
  if (word.endsWith('z') && name === `${word.slice(0, -1)}ces`) return true
  return word.length >= 5 && name.startsWith(word)
}

/** Where a product most likely is, from its name; «Otros» if nothing fits. */
export function guessAisle(name: string): AisleId {
  const words = normalizeName(name).split(' ').filter(Boolean)
  for (const entry of ENTRIES) {
    const n = entry.words.length
    for (let i = 0; i + n <= words.length; i++) {
      if (entry.words.every((w, k) => sameWord(words[i + k]!, w))) return entry.aisle
    }
  }
  return 'otros'
}

/** The group's order: the aisles it put first, then the rest in the usual order. */
export function aisleOrder(custom: readonly string[] | null | undefined): AisleId[] {
  const first = (custom ?? []).filter(isAisleId)
  return [...new Set([...first, ...AISLES.map((a) => a.id)])]
}

/** Items in aisles, in the given order, leaving out the empty ones; inside an aisle they keep theirs. */
export function byAisle<T>(items: readonly T[], aisleOf: (item: T) => AisleId, order: readonly AisleId[]): { aisle: AisleId; items: T[] }[] {
  return order.map((aisle) => ({ aisle, items: items.filter((i) => aisleOf(i) === aisle) })).filter((g) => g.items.length)
}

/** The order after moving one aisle a step up (-1) or down (+1). */
export function moveAisle(order: readonly AisleId[], id: AisleId, step: -1 | 1): AisleId[] {
  const next = [...order]
  const i = next.indexOf(id)
  const j = i + step
  if (i < 0 || j < 0 || j >= next.length) return next
  ;[next[i], next[j]] = [next[j]!, next[i]!]
  return next
}
