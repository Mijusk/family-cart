import type { IsoDate } from '@/types'
import { addDays, daysBetween, startOfWeek } from '@/utils/days'

// The stretching streak (docs/estiramientos.md §4), worked out from the days someone finished a
// routine: days in a row, the best run ever and the weekly wildcard. Pure, so the same days give
// the same streak on every device and nothing but the days needs storing.
//
// - A day counts when a routine is finished (or most of it: see countsForStreak).
// - Today is still open: not having stretched yet doesn't break anything.
// - One wildcard a week (Monday to Sunday): the first day missed in a week, while there is a
//   streak going, is saved by it. It keeps the streak alive but doesn't add a day. A second day
//   missed in the same week ends the streak.

/** Share of the routine that has to be followed for the day to count («Terminar ahora» near the end). */
export const STREAK_SHARE = 0.8

/** Whether a session counts: the seconds actually followed against the whole routine's. */
export function countsForStreak(followedSeconds: number, totalSeconds: number): boolean {
  return totalSeconds > 0 && followedSeconds >= totalSeconds * STREAK_SHARE
}

export type StreakDayState = 'done' | 'wildcard' | 'missed' | 'today' | 'future'

export interface Streak {
  /** Days stretched in a row, up to today (today only once done). */
  current: number
  /** The longest run ever, the current one included. */
  best: number
  doneToday: boolean
  /** The day this week's wildcard saved, or null while it's still free. */
  wildcardUsedOn: IsoDate | null
  /** The last day any wildcard saved (last week's too). */
  lastSavedOn: IsoDate | null
  /** Monday to Sunday of this week. */
  week: { day: IsoDate; state: StreakDayState }[]
}

export interface StreakDay {
  day: IsoDate
  /** Stretched, saved by the week's wildcard, missed (the streak ended) or today, still open. */
  state: 'done' | 'wildcard' | 'missed' | 'today'
  /** Days in a row once this day is over (today: so far). */
  run: number
}

/** Every day from the first one stretched up to today, as the streak goes through them. */
export function streakDays(doneDays: Iterable<IsoDate>, today: IsoDate): StreakDay[] {
  const done = new Set<IsoDate>()
  for (const d of doneDays) if (d <= today) done.add(d)
  const weeksSaved = new Set<IsoDate>() // Mondays of the weeks whose wildcard is used
  const out: StreakDay[] = []
  let run = 0

  const first = [...done].sort()[0]
  if (!first) return out
  for (let day = first; day <= today; day = addDays(day, 1)) {
    let state: StreakDay['state']
    if (done.has(day)) {
      run++
      state = 'done'
    } else if (day === today) {
      state = 'today' // Still time to stretch today.
    } else if (run > 0 && !weeksSaved.has(startOfWeek(day))) {
      weeksSaved.add(startOfWeek(day))
      state = 'wildcard'
    } else {
      run = 0
      state = 'missed'
    }
    out.push({ day, state, run })
  }
  return out
}

export function streakOf(doneDays: Iterable<IsoDate>, today: IsoDate): Streak {
  const days = streakDays(doneDays, today)
  const byDay = new Map(days.map((d) => [d.day, d.state]))
  const saved = days.filter((d) => d.state === 'wildcard').map((d) => d.day)
  const monday = startOfWeek(today)

  const week = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i)
    const known = byDay.get(day)
    let state: StreakDayState
    if (known === 'done' || known === 'wildcard') state = known
    else if (day === today) state = 'today'
    else if (day > today) state = 'future'
    else state = 'missed'
    return { day, state }
  })

  return {
    current: days.at(-1)?.run ?? 0,
    best: days.reduce((best, d) => Math.max(best, d.run), 0),
    doneToday: byDay.get(today) === 'done',
    wildcardUsedOn: saved.find((d) => d >= monday) ?? null,
    lastSavedOn: saved.at(-1) ?? null,
    week,
  }
}

/** «1 día», «5 días». */
export function daysText(n: number): string {
  return n === 1 ? '1 día' : `${n} días`
}

/** What the streak card says under the number. */
export function streakMessage(s: Streak, today: IsoDate): string {
  if (s.doneToday) return s.current > 1 ? '¡Hoy ya has estirado! Sigue así mañana.' : '¡Hoy ya has estirado! Mañana, otro día más.'
  if (s.current > 0) {
    // Yesterday saved by the wildcard: today is the one that keeps it going.
    const savedYesterday = s.lastSavedOn !== null && daysBetween(s.lastSavedOn, today) === 1
    return savedYesterday
      ? 'Ayer te salvó el comodín. Estira hoy para seguir.'
      : `Estira hoy para seguir con tu racha de ${daysText(s.current)}.`
  }
  return s.best > 0 ? 'Estira hoy y empieza una racha nueva.' : 'Estira hoy y empieza tu racha.'
}
