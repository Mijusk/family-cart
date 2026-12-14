import { describe, expect, it } from 'vitest'
import { endDay, habitStreak, isActive, isFinished, monthSummary, progressText, shareText, type Habit } from './habits'

const habit = (over: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  title: 'Leer 15 minutos',
  emoji: '📖',
  targetDays: null,
  startDay: '2026-11-01',
  archivedOn: null,
  ...over,
})

describe('habitStreak', () => {
  it('starts at zero', () => {
    expect(habitStreak([], '2026-12-14')).toEqual({ current: 0, best: 0, doneToday: false })
  })

  it('counts today once ticked', () => {
    expect(habitStreak(['2026-12-12', '2026-12-13', '2026-12-14'], '2026-12-14')).toEqual({ current: 3, best: 3, doneToday: true })
  })

  it('today not ticked yet keeps the streak', () => {
    expect(habitStreak(['2026-12-12', '2026-12-13'], '2026-12-14')).toMatchObject({ current: 2, doneToday: false })
  })

  it('a missed day ends it but keeps the best', () => {
    expect(habitStreak(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-12'], '2026-12-14')).toEqual({ current: 0, best: 3, doneToday: false })
  })
})

describe('propósitos', () => {
  const p = habit({ targetDays: 30, startDay: '2026-12-01' })

  it('end on their last day', () => {
    expect(endDay(p)).toBe('2026-12-30')
    expect(isActive(p, '2026-12-30')).toBe(true)
    expect(isActive(p, '2026-12-31')).toBe(false)
    expect(isFinished(p, '2026-12-31')).toBe(true)
  })

  it('say which day they are on', () => {
    expect(progressText(p, '2026-12-14')).toBe('Día 14 de 30')
    expect(progressText(p, '2027-01-10')).toBe('Día 30 de 30')
    expect(progressText(habit(), '2026-12-14')).toBeNull()
  })

  it('a habit left aside is no longer active', () => {
    expect(isActive(habit({ archivedOn: '2026-12-10' }), '2026-12-14')).toBe(false)
  })
})

describe('monthSummary', () => {
  it('counts the days of the month it was on, up to today', () => {
    const s = monthSummary([habit()], { h1: ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-05'] }, '2026-12-14', '2026-12-05')
    // 1 to 5 December, today ticked: 3 of 5.
    expect(s.habits[0]).toMatchObject({ done: 3, possible: 5, percent: 60, bestRun: 2 })
  })

  it('leaves today out while not ticked', () => {
    const s = monthSummary([habit()], { h1: ['2026-12-01'] }, '2026-12-01', '2026-12-02')
    expect(s.habits[0]).toMatchObject({ done: 1, possible: 1, percent: 100 })
  })

  it('a whole past month, from the day it started', () => {
    const days = Array.from({ length: 10 }, (_, i) => `2026-11-${String(21 + i)}`)
    const s = monthSummary([habit({ startDay: '2026-11-21' })], { h1: days }, '2026-11-01', '2026-12-14')
    expect(s.habits[0]).toMatchObject({ done: 10, possible: 10, percent: 100, bestRun: 10 })
  })

  it('leaves out habits not on that month and stops a propósito at its end', () => {
    const later = habit({ id: 'h2', startDay: '2026-12-01' })
    const p = habit({ id: 'h3', targetDays: 7, startDay: '2026-11-27' })
    const s = monthSummary([later, p], { h3: ['2026-11-27', '2026-11-28'] }, '2026-11-01', '2026-12-14')
    expect(s.habits.map((r) => r.habit.id)).toEqual(['h3'])
    expect(s.habits[0]).toMatchObject({ done: 2, possible: 4 })
  })

  it('makes a message to share', () => {
    const s = monthSummary([habit()], { h1: ['2026-11-01', '2026-11-02', '2026-11-03'] }, '2026-11-01', '2026-12-14')
    const text = shareText(s, 'Luis', '2026-12-14')
    expect(text).toContain('Luis: mis hábitos de noviembre 2026')
    expect(text).toContain('📖 Leer 15 minutos: 3 de 30 días (10 %) · racha de 3 días')
    expect(text).toContain('En total: 10 %.')
  })
})
