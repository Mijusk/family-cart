import type { EventException, EventOverrides, EventTiming, IsoDate } from '../types.ts'
import { addDays, dayOfMonth, daysBetween, startOfWeek, weekday } from '../utils/isoDays.ts'

// Expands repeating events into their dates. Pure functions: no Vue, no Supabase, so they can
// move to a native app or a server job as they are. The mcp Edge Function imports this file under
// Deno, so its imports are relative and keep the .ts extension.

/** Whether `day` is a date of the series (before exceptions). */
export function isSeriesDate(t: EventTiming, day: IsoDate): boolean {
  if (day < t.startDate || (t.repeatUntil && day > t.repeatUntil)) return false
  switch (t.repeat) {
    case 'none':
      return day === t.startDate
    case 'daily':
      return true
    case 'weekly':
      return (t.repeatWeekdays ?? []).includes(weekday(day))
    case 'biweekly': {
      const weeks = daysBetween(startOfWeek(t.startDate), startOfWeek(day)) / 7
      return weeks % 2 === 0 && (t.repeatWeekdays ?? []).includes(weekday(day))
    }
    case 'monthly':
      // Same day of the month; months without it (the 31st in April) are skipped.
      return dayOfMonth(day) === dayOfMonth(t.startDate)
    case 'yearly':
      return isAnniversary(t.startDate, day)
  }
}

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

/**
 * Same month and day as `start` (a birthday). Born on 29 February: the 28th in the years without
 * a 29th, so it doesn't go missing three years out of four.
 */
function isAnniversary(start: IsoDate, day: IsoDate): boolean {
  if (day.slice(5) === start.slice(5)) return true
  return start.slice(5) === '02-29' && day.slice(5) === '02-28' && !isLeapYear(Number(day.slice(0, 4)))
}

/**
 * How many years a yearly event turns on that date of its series: the start is the first year
 * (birth, wedding…). Null when it doesn't repeat yearly or on its first year.
 */
export function yearsOn(t: Pick<EventTiming, 'repeat' | 'startDate'>, seriesDate: IsoDate): number | null {
  if (t.repeat !== 'yearly') return null
  const years = Number(seriesDate.slice(0, 4)) - Number(t.startDate.slice(0, 4))
  return years > 0 ? years : null
}

/** Series dates within [from, to], both included. */
export function seriesDates(t: EventTiming, from: IsoDate, to: IsoDate): IsoDate[] {
  const dates: IsoDate[] = []
  const first = from > t.startDate ? from : t.startDate
  const last = t.repeatUntil && t.repeatUntil < to ? t.repeatUntil : to
  if (t.repeat === 'none') return t.startDate >= from && t.startDate <= to ? [t.startDate] : []
  for (let day = first; day <= last; day = addDays(day, 1)) {
    if (isSeriesDate(t, day)) dates.push(day)
  }
  return dates
}

export function crossesMidnight(t: { allDay: boolean; startTime: string | null; endTime: string | null }): boolean {
  return !t.allDay && !!t.startTime && !!t.endTime && t.endTime < t.startTime
}

/**
 * A cheap first look, to leave out most events of a day before expanding them: false when nothing
 * of this one can start on `day` or run into it from the night before.
 */
export function mayHappenOn(t: EventTiming, exceptions: EventException[], day: IsoDate): boolean {
  // A changed day can have been moved anywhere.
  if (exceptions.some((x) => x.overrides.startDate)) return true
  if (t.startDate > day) return false
  const last = t.repeat === 'none' ? t.startDate : t.repeatUntil
  return !last || last >= day || last >= addDays(day, -1)
}

/** One occurrence after applying its exception. */
export interface ExpandedOccurrence {
  seriesDate: IsoDate
  date: IsoDate
  overrides: EventOverrides
  modified: boolean
}

/**
 * Occurrences that start in [from, to], or started the day before and run past midnight into it.
 * An occurrence moved by an exception shows on its new date.
 */
export function occurrencesBetween(
  t: EventTiming,
  exceptions: EventException[],
  from: IsoDate,
  to: IsoDate,
): ExpandedOccurrence[] {
  const byDate = new Map(exceptions.map((x) => [x.occurrenceDate, x]))
  const result: ExpandedOccurrence[] = []
  const seen = new Set<IsoDate>()

  const consider = (seriesDate: IsoDate) => {
    if (seen.has(seriesDate)) return
    seen.add(seriesDate)
    const exception = byDate.get(seriesDate)
    if (exception?.status === 'cancelled') return
    const overrides = exception?.overrides ?? {}
    const date = overrides.startDate ?? seriesDate
    const timing = { ...t, ...overrides }
    const inRange = date >= from && date <= to
    const spillsIn = crossesMidnight(timing) && addDays(date, 1) >= from && date < from
    if (inRange || spillsIn) result.push({ seriesDate, date, overrides, modified: !!exception })
  }

  for (const day of seriesDates(t, addDays(from, -1), to)) consider(day)
  // Occurrences moved into the range from a date outside it.
  for (const x of exceptions) {
    if (x.status === 'modified' && x.overrides.startDate && isSeriesDate(t, x.occurrenceDate)) consider(x.occurrenceDate)
  }
  return result.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

/** How far ahead nearestSeriesDate looks: a yearly event comes round within it. */
const LOOK_AHEAD_DAYS = 400

/**
 * The date of the series to show an event on, opened from a link with `day` (or none): that day, the
 * one an exception moved to that day, or else the next one from it (from `today` without a day) that
 * still happens; its start if there is none left.
 */
export function nearestSeriesDate(t: EventTiming, exceptions: EventException[], day: IsoDate | null, today: IsoDate): IsoDate {
  if (t.repeat === 'none') return t.startDate
  if (day && isSeriesDate(t, day)) return day
  const moved = day && exceptions.find((x) => x.status === 'modified' && x.overrides.startDate === day && isSeriesDate(t, x.occurrenceDate))
  if (moved) return moved.occurrenceDate
  const from = day ?? today
  const cancelled = new Set(exceptions.filter((x) => x.status === 'cancelled').map((x) => x.occurrenceDate))
  return seriesDates(t, from, addDays(from, LOOK_AHEAD_DAYS)).find((d) => !cancelled.has(d)) ?? t.startDate
}

/** How long a «Recordatorio» lasts: it is stored with an end (events_times), never shown. */
export const REMINDER_LENGTH_MINUTES = 15

/** The end a «Recordatorio» is saved with: its start plus 15 minutes (past midnight if need be). */
export function reminderEndTime(start: string): string {
  const minutes = (Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5)) + REMINDER_LENGTH_MINUTES) % 1440
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}
