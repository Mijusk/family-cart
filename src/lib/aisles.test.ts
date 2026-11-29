import sql from '../../supabase/migrations/20261129120000_feed_birthdays_aisles.sql?raw'
import { describe, expect, it } from 'vitest'
import { AISLES, aisleOrder, byAisle, guessAisle, moveAisle, type AisleId } from './aisles'

describe('guessAisle', () => {
  const cases: [string, AisleId][] = [
    ['Plátanos', 'fruta'],
    ['limones', 'fruta'],
    ['Tomates', 'fruta'],
    ['Tomate frito', 'despensa'],
    ['Pan', 'panaderia'],
    ['Pan de molde integral', 'panaderia'],
    ['Pechugas de pollo', 'carne'],
    ['Carne picada', 'carne'],
    ['Merluza', 'pescado'],
    ['Atún', 'despensa'],
    ['Atún fresco', 'pescado'],
    ['Jamón york', 'charcuteria'],
    ['Queso rallado', 'charcuteria'],
    ['Leche', 'lacteos'],
    ['Yogures', 'lacteos'],
    ['Huevos', 'lacteos'],
    ['Leche limpiadora', 'higiene'],
    ['Macarrones', 'despensa'],
    ['Aceite de oliva', 'despensa'],
    ['Sal', 'despensa'],
    ['Salsa barbacoa', 'despensa'],
    ['Café molido', 'desayuno'],
    ['Galletas', 'desayuno'],
    ['Barritas de cereales', 'desayuno'],
    ['Agua', 'bebidas'],
    ['Aguacates', 'fruta'],
    ['Cervezas', 'bebidas'],
    ['Helado de vainilla', 'congelados'],
    ['Pizza', 'congelados'],
    ['Detergente', 'limpieza'],
    ['Bolsas de basura', 'limpieza'],
    ['Papel higiénico', 'higiene'],
    ['Pasta de dientes', 'higiene'],
    ['Pañales', 'bebe'],
    ['Pienso', 'mascotas'],
    ['Arena para gato', 'mascotas'],
    ['Pilas AA', 'limpieza'],
    ['Regalo para Javi', 'otros'],
    ['Pantalón', 'otros'],
  ]
  for (const [name, aisle] of cases) {
    it(`${name} → ${aisle}`, () => expect(guessAisle(name)).toBe(aisle))
  }
})

describe('aisle order', () => {
  it('the group’s first, then the rest as usual, ignoring unknown ids', () => {
    const order = aisleOrder(['panaderia', 'pasillo 7', 'fruta'])
    expect(order.slice(0, 3)).toEqual(['panaderia', 'fruta', 'carne'])
    expect(order).toHaveLength(AISLES.length)
    expect(aisleOrder(null)).toEqual(AISLES.map((a) => a.id))
  })

  it('groups items by aisle in that order, without empty aisles', () => {
    const items = ['Leche', 'Pan', 'Manzanas', 'Yogur']
    expect(byAisle(items, guessAisle, aisleOrder(['lacteos']))).toEqual([
      { aisle: 'lacteos', items: ['Leche', 'Yogur'] },
      { aisle: 'fruta', items: ['Manzanas'] },
      { aisle: 'panaderia', items: ['Pan'] },
    ])
  })

  it('moves an aisle a step, not past the ends', () => {
    const order = aisleOrder(null)
    expect(moveAisle(order, 'panaderia', -1).slice(0, 2)).toEqual(['panaderia', 'fruta'])
    expect(moveAisle(order, 'fruta', -1)).toEqual(order)
    expect(moveAisle(order, 'otros', 1)).toEqual(order)
  })

  it('the ids are the ones the database accepts', () => {
    const lists = [...sql.matchAll(/(?:aisle in \(|<@ array\[)([^)\]]+)/g)].map((m) => [...m[1]!.matchAll(/'([a-z]+)'/g)].map((x) => x[1]))
    expect(lists).toHaveLength(2)
    for (const list of lists) expect(list).toEqual(AISLES.map((a) => a.id))
  })
})
