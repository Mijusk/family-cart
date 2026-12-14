import type { IsoDate } from '@/types'
import { addDays, addMonths, daysBetween, monthLabel } from '@/utils/days'

// Hábitos y propósitos (docs/habitos.md): what a habit's ticked days add up to. Pure, so the
// streak and the month's summary come out the same on every device from the days alone.
//
// - A habit has no end; a «propósito» lasts target_days from its start day (both included).
// - Today is still open: not having ticked it yet breaks nothing.
// - A habit left aside (archived_on) counts up to the day before it was left.

export interface Habit {
  id: string
  title: string
  emoji: string
  /** Null for a habit; the days a «propósito» lasts. */
  targetDays: number | null
  startDay: IsoDate
  archivedOn: IsoDate | null
}

export interface HabitSuggestion {
  title: string
  emoji: string
  targetDays: number | null
}

/** The ten offered when adding one; anything else can be written by hand. */
export const SUGGESTIONS: HabitSuggestion[] = [
  { emoji: '📖', title: 'Leer 15 minutos', targetDays: null },
  { emoji: '🚶', title: 'Caminar 10.000 pasos', targetDays: null },
  { emoji: '💧', title: 'Beber 2 litros de agua', targetDays: null },
  { emoji: '🤸', title: 'Estirar 5 minutos', targetDays: null },
  { emoji: '🌬️', title: 'Respirar con calma 5 minutos', targetDays: null },
  { emoji: '🛏️', title: 'Acostarme antes de las 23:00', targetDays: null },
  { emoji: '🍎', title: 'Comer una pieza de fruta', targetDays: null },
  { emoji: '🙏', title: 'Dar gracias por 3 cosas', targetDays: null },
  { emoji: '🍬', title: 'Sin azúcar', targetDays: 30 },
  { emoji: '📵', title: 'Sin móvil la última hora del día', targetDays: 21 },
]

/** Lengths offered for a «propósito». */
export const TARGET_OPTIONS = [7, 21, 30, 66] as const

/** The last day a «propósito» runs; null for a habit. */
export function endDay(h: Habit): IsoDate | null {
  return h.targetDays ? addDays(h.startDay, h.targetDays - 1) : null
}

/** The last day the habit could be ticked: its end, the day before it was left, or none. */
function lastDay(h: Habit): IsoDate | null {
  const end = endDay(h)
  const left = h.archivedOn ? addDays(h.archivedOn, -1) : null
  if (end && left) return end < left ? end : left
  return end ?? left
}

/** Whether it can still be ticked today. */
export function isActive(h: Habit, today: IsoDate): boolean {
  const last = lastDay(h)
  return !h.archivedOn && (!last || today <= last)
}

/** A «propósito» whose days are over. */
export function isFinished(h: Habit, today: IsoDate): boolean {
  const end = endDay(h)
  return !h.archivedOn && !!end && today > end
}

/** Days ticked in a row up to today (today only once ticked), and the longest run ever. */
export function habitStreak(days: Iterable<IsoDate>, today: IsoDate): { current: number; best: number; doneToday: boolean } {
  const done = [...new Set(days)].filter((d) => d <= today).sort()
  let best = 0
  let run = 0
  let prev: IsoDate | null = null
  for (const d of done) {
    run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1
    best = Math.max(best, run)
    prev = d
  }
  const doneToday = prev === today
  const current = prev && (doneToday || prev === addDays(today, -1)) ? run : 0
  return { current, best, doneToday }
}

/** "Día 5 de 30" for a «propósito» under way. */
export function progressText(h: Habit, today: IsoDate): string | null {
  if (!h.targetDays) return null
  const day = Math.min(daysBetween(h.startDay, today) + 1, h.targetDays)
  return `Día ${day} de ${h.targetDays}`
}

export interface HabitMonth {
  habit: Habit
  /** Days ticked in the month. */
  done: number
  /** Days it was on in the month, up to today. */
  possible: number
  /** done / possible, 0–100, rounded. */
  percent: number
  /** Longest run of ticked days inside the month. */
  bestRun: number
}

export interface MonthSummary {
  /** First day of the month. */
  month: IsoDate
  habits: HabitMonth[]
  done: number
  possible: number
  percent: number
}

const percentOf = (done: number, possible: number) => (possible ? Math.round((done / possible) * 100) : 0)

/** The month of `month` (any of its days) for these habits; those not on that month are left out. */
export function monthSummary(habits: Habit[], checks: Record<string, IsoDate[]>, month: IsoDate, today: IsoDate): MonthSummary {
  const first = addMonths(month, 0)
  const last = addDays(addMonths(month, 1), -1)
  const rows: HabitMonth[] = []
  for (const h of habits) {
    const from = h.startDay > first ? h.startDay : first
    let to = last < today ? last : today
    const hLast = lastDay(h)
    if (hLast && hLast < to) to = hLast
    if (from > to) continue
    const inMonth = new Set((checks[h.id] ?? []).filter((d) => d >= from && d <= to))
    let bestRun = 0
    let run = 0
    for (let d = from; d <= to; d = addDays(d, 1)) {
      run = inMonth.has(d) ? run + 1 : 0
      bestRun = Math.max(bestRun, run)
    }
    // Today still open: it only counts as possible once ticked.
    const possible = daysBetween(from, to) + 1 - (to === today && !inMonth.has(today) ? 1 : 0)
    if (possible <= 0 && !inMonth.size) continue
    rows.push({ habit: h, done: inMonth.size, possible, percent: percentOf(inMonth.size, possible), bestRun })
  }
  rows.sort((a, b) => b.percent - a.percent || b.done - a.done || a.habit.title.localeCompare(b.habit.title, 'es'))
  const done = rows.reduce((n, r) => n + r.done, 0)
  const possible = rows.reduce((n, r) => n + r.possible, 0)
  return { month: first, habits: rows, done, possible, percent: percentOf(done, possible) }
}

/** A word for how the month went. */
export function verdict(percent: number): string {
  if (percent >= 90) return '¡Mes de campeonato! 🏆'
  if (percent >= 70) return '¡Muy buen mes! 💪'
  if (percent >= 40) return 'Buen camino, a seguir 🙂'
  return 'Cada día cuenta: el mes que viene, más 🌱'
}

const daysWord = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`

/** The summary as a message for the family's WhatsApp. */
export function shareText(s: MonthSummary, name: string, today: IsoDate): string {
  const ongoing = today <= addDays(addMonths(s.month, 1), -1)
  const lines = [
    `📊 ${name ? `${name}: ` : ''}mis hábitos de ${monthLabel(s.month).toLowerCase()}${ongoing ? ' (hasta hoy)' : ''}`,
    '',
    ...s.habits.map((r) => `${r.habit.emoji} ${r.habit.title}: ${r.done} de ${daysWord(r.possible)} (${r.percent} %)${r.bestRun >= 3 ? ` · racha de ${daysWord(r.bestRun)}` : ''}`),
    '',
    `En total: ${s.percent} %. ${verdict(s.percent)}`,
  ]
  return lines.join('\n')
}
