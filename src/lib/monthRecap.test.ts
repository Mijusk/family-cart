import { describe, expect, it } from 'vitest'
import { changeText, closing, daysChangeText, monthName, monthRecap, offerRecap, type RecapInput } from './monthRecap'

const me = { id: 'me', name: 'Marta', color: '#3a6b52' }
const dani = { id: 'dani', name: 'Daniel', color: '#6b4e71' }

function input(over: Partial<RecapInput> = {}): RecapInput {
  return { month: '2026-11-15', today: '2026-12-02', me, others: [], tasks: [], stretchDays: {}, ...over }
}

describe('monthRecap', () => {
  it('names the month and the one before', () => {
    const r = monthRecap(input())
    expect(r).toMatchObject({ month: '2026-11-01', monthName: 'noviembre', prevMonthName: 'octubre', empty: true })
    expect(r.stretch.calendar).toHaveLength(30)
    expect(monthName('2026-01-01')).toBe('enero')
  })

  it('counts my tasks in the month, against the month before, and on time', () => {
    const r = monthRecap(
      input({
        tasks: [
          { doneBy: 'me', doneDay: '2026-11-03', dueDate: '2026-11-05', shared: false },
          { doneBy: 'me', doneDay: '2026-11-10', dueDate: '2026-11-08', shared: true },
          { doneBy: 'me', doneDay: '2026-11-30', dueDate: null, shared: true },
          { doneBy: 'me', doneDay: '2026-10-31', dueDate: null, shared: true },
          { doneBy: 'me', doneDay: '2026-12-01', dueDate: null, shared: true },
          { doneBy: 'dani', doneDay: '2026-11-12', dueDate: null, shared: true },
        ],
      }),
    )
    expect(r.tasks).toEqual({ done: 3, prevDone: 1, withDue: 2, onTime: 1 })
    expect(r.empty).toBe(false)
  })

  it('counts stretching days, the best run in the month and the wildcards', () => {
    // 2026-11-02 is a Monday. A run from October goes on into November.
    const days = ['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-04', '2026-11-05', '2026-11-20']
    const r = monthRecap(input({ stretchDays: { me: days } }))
    expect(r.stretch).toMatchObject({ days: 5, prevDays: 2, best: 6, wildcards: 2 })
    const states = Object.fromEntries(r.stretch.calendar.map((d) => [d.day, d.state]))
    expect(states['2026-11-03']).toBe('wildcard')
    expect(states['2026-11-06']).toBe('missed')
    expect(states['2026-11-20']).toBe('done')
    expect(states['2026-11-21']).toBe('wildcard')
    expect(states['2026-11-22']).toBe('missed')
  })

  it('days after today are still to come', () => {
    const r = monthRecap(input({ month: '2026-12-01', today: '2026-12-02', stretchDays: { me: ['2026-12-01'] } }))
    expect(r.stretch.calendar.slice(0, 4).map((d) => d.state)).toEqual(['done', 'missed', 'future', 'future'])
  })

  it('the family counts only shared lists, most tasks first', () => {
    const r = monthRecap(
      input({
        others: [dani],
        tasks: [
          { doneBy: 'me', doneDay: '2026-11-03', dueDate: null, shared: false },
          { doneBy: 'me', doneDay: '2026-11-04', dueDate: null, shared: true },
          { doneBy: 'dani', doneDay: '2026-11-04', dueDate: null, shared: true },
          { doneBy: 'dani', doneDay: '2026-11-05', dueDate: null, shared: true },
        ],
        stretchDays: { dani: ['2026-11-01', '2026-11-01', '2026-10-01'] },
      }),
    )
    expect(r.family.map((f) => [f.id, f.tasks, f.stretchDays])).toEqual([
      ['dani', 2, 1],
      ['me', 1, 0],
    ])
  })

  it('no family row when I am on my own', () => {
    expect(monthRecap(input({ stretchDays: { me: ['2026-11-01'] } })).family).toEqual([])
  })
})

describe('texts', () => {
  it('compares with the month before', () => {
    expect(changeText(12, 10, 'octubre')).toBe('+20 % que en octubre')
    expect(changeText(5, 10, 'octubre')).toBe('−50 % que en octubre')
    expect(changeText(4, 4, 'octubre')).toBe('Igual que en octubre')
    expect(changeText(3, 0, 'octubre')).toBe('En octubre, ninguna')
    expect(changeText(0, 0, 'octubre')).toBeNull()
    expect(daysChangeText(8, 5, 'octubre')).toBe('+3 días que en octubre')
    expect(daysChangeText(4, 5, 'octubre')).toBe('−1 día que en octubre')
  })

  it('closes with a line that fits the month', () => {
    const base = monthRecap(input())
    expect(closing(base).title).toBe('Un mes tranquilo')
    const more = monthRecap(
      input({
        tasks: [{ doneBy: 'me', doneDay: '2026-11-03', dueDate: null, shared: false }],
        stretchDays: { me: ['2026-11-03'] },
      }),
    )
    expect(closing(more).title).toBe('¡Mes redondo!')
  })

  it('offers the summary the first week of a month', () => {
    expect(offerRecap('2026-12-01')).toBe(true)
    expect(offerRecap('2026-12-07')).toBe(true)
    expect(offerRecap('2026-12-08')).toBe(false)
  })
})
