import { describe, expect, it } from 'vitest'
import { ageOn, familyOrder, isAdult } from './familyOrder'

const today = '2026-12-02'
const p = (name: string, hasAccount: boolean, birthDate: string | null = null) => ({ name, hasAccount, birthDate })

describe('ageOn', () => {
  it('counts whole years, the birthday included', () => {
    expect(ageOn('2018-12-02', today)).toBe(8)
    expect(ageOn('2018-12-03', today)).toBe(7)
    expect(ageOn('2008-02-29', '2026-02-28')).toBe(17)
    expect(ageOn('2008-02-29', '2026-03-01')).toBe(18)
  })
})

describe('isAdult', () => {
  it('goes by age when the date is known', () => {
    expect(isAdult(p('Abuela', false, '1950-04-01'), today)).toBe(true)
    expect(isAdult(p('Lucía', true, '2012-05-01'), today)).toBe(false)
  })

  it('without a date, whoever has an account', () => {
    expect(isAdult(p('Marta', true), today)).toBe(true)
    expect(isAdult(p('Pablo', false), today)).toBe(false)
  })
})

describe('familyOrder', () => {
  it('grown-ups first, then the children, each oldest first', () => {
    const order = familyOrder(
      [p('Hugo', false, '2023-01-10'), p('Marta', true, '1985-06-01'), p('Sofía', false, '2017-09-09'), p('Daniel', true, '1983-02-02'), p('Martina', false, '2013-03-03')],
      today,
    )
    expect(order.map((x) => x.name)).toEqual(['Daniel', 'Marta', 'Martina', 'Sofía', 'Hugo'])
  })

  it('without a date, last in their part, by name', () => {
    const order = familyOrder([p('Pablo', false), p('Zoe', true), p('Ana', true), p('Hugo', false, '2023-01-10'), p('Marta', true, '1985-06-01')], today)
    expect(order.map((x) => x.name)).toEqual(['Marta', 'Ana', 'Zoe', 'Hugo', 'Pablo'])
  })

  it('a child who has their own account is still a child', () => {
    const order = familyOrder([p('Lucía', true, '2012-05-01'), p('Abuela', false, '1950-04-01')], today)
    expect(order.map((x) => x.name)).toEqual(['Abuela', 'Lucía'])
  })

  it('leaves the list it gets as it was', () => {
    const list = [p('Pablo', false), p('Marta', true)]
    familyOrder(list, today)
    expect(list[0]!.name).toBe('Pablo')
  })
})
