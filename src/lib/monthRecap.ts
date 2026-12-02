import type { IsoDate } from '@/types'
import { addDays, addMonths, daysBetween } from '@/utils/days'
import { streakDays } from './streak'

// The month's summary (docs/resumen.md): what someone did in a month with their tasks and their
// stretching, against the month before, and the family's. Pure: the view and the shared image
// only show what comes out of here.

/** A task ticked, as the summary needs it. */
export interface RecapTask {
  doneBy: string | null
  /** The group's day it was ticked on. */
  doneDay: IsoDate
  dueDate: IsoDate | null
  /** In a list shared with the group: counts for the family. */
  shared: boolean
}

export interface RecapPerson {
  id: string
  name: string
  color: string
}

export interface RecapInput {
  /** Any day of the month to sum up. */
  month: IsoDate
  /** Today in the group: days after it haven't happened yet. */
  today: IsoDate
  me: RecapPerson
  /** The others in the group with an account. */
  others: RecapPerson[]
  tasks: RecapTask[]
  /** Every day each person finished a routine (the whole history: streaks come from before). */
  stretchDays: Record<string, IsoDate[]>
}

export type RecapDayState = 'done' | 'wildcard' | 'missed' | 'future'

export interface FamilyRow extends RecapPerson {
  me: boolean
  tasks: number
  stretchDays: number
}

export interface MonthRecap {
  /** First day of the month. */
  month: IsoDate
  /** «noviembre», and the month before, «octubre». */
  monthName: string
  prevMonthName: string
  tasks: {
    done: number
    prevDone: number
    /** With a due date, and of those, ticked on or before it. */
    withDue: number
    onTime: number
  }
  stretch: {
    days: number
    prevDays: number
    /** The most days in a row reached during the month (a streak from before counts whole). */
    best: number
    /** Days the weekly wildcard saved. */
    wildcards: number
    /** Every day of the month, for the little calendar. */
    calendar: { day: IsoDate; state: RecapDayState }[]
  }
  /** Me and the others, most tasks first; empty when I'm on my own. */
  family: FamilyRow[]
  /** Nothing at all to tell: no task ticked and no day stretched, by anyone. */
  empty: boolean
}

const monthNameFormat = new Intl.DateTimeFormat('es', { month: 'long', timeZone: 'UTC' })

/** «noviembre». */
export function monthName(day: IsoDate): string {
  const [y, m] = day.split('-').map(Number)
  return monthNameFormat.format(new Date(Date.UTC(y!, m! - 1, 1)))
}

/** 'YYYY-MM' of a day: how a month goes in the URL. */
export function monthKey(day: IsoDate): string {
  return day.slice(0, 7)
}

const inMonth = (day: IsoDate, start: IsoDate) => day.slice(0, 7) === start.slice(0, 7)

export function monthRecap(input: RecapInput): MonthRecap {
  const start = addMonths(input.month, 0)
  const prev = addMonths(start, -1)
  const end = addDays(addMonths(start, 1), -1)

  const mine = input.tasks.filter((t) => t.doneBy === input.me.id)
  const done = mine.filter((t) => inMonth(t.doneDay, start))
  const withDue = done.filter((t) => t.dueDate)

  const myDays = input.stretchDays[input.me.id] ?? []
  const walk = streakDays(myDays, input.today)
  const state = new Map(walk.map((d) => [d.day, d.state]))
  const ofMonth = walk.filter((d) => inMonth(d.day, start))

  const calendar: MonthRecap['stretch']['calendar'] = []
  for (let day = start; day <= end; day = addDays(day, 1)) {
    const s = state.get(day)
    calendar.push({ day, state: s === 'done' || s === 'wildcard' ? s : day > input.today ? 'future' : 'missed' })
  }

  const people = [{ ...input.me, me: true }, ...input.others.map((p) => ({ ...p, me: false }))]
  const family: FamilyRow[] = people
    .map((p) => ({
      ...p,
      tasks: input.tasks.filter((t) => t.shared && t.doneBy === p.id && inMonth(t.doneDay, start)).length,
      stretchDays: countIn(input.stretchDays[p.id] ?? [], start),
    }))
    .sort((a, b) => b.tasks - a.tasks || b.stretchDays - a.stretchDays || Number(b.me) - Number(a.me) || a.name.localeCompare(b.name, 'es'))

  const recap: MonthRecap = {
    month: start,
    monthName: monthName(start),
    prevMonthName: monthName(prev),
    tasks: {
      done: done.length,
      prevDone: mine.filter((t) => inMonth(t.doneDay, prev)).length,
      withDue: withDue.length,
      onTime: withDue.filter((t) => t.doneDay <= t.dueDate!).length,
    },
    stretch: {
      days: countIn(myDays, start),
      prevDays: countIn(myDays, prev),
      best: ofMonth.reduce((best, d) => (d.state === 'done' ? Math.max(best, d.run) : best), 0),
      wildcards: ofMonth.filter((d) => d.state === 'wildcard').length,
      calendar,
    },
    family: input.others.length ? family : [],
    empty: false,
  }
  recap.empty = recap.tasks.done === 0 && recap.stretch.days === 0 && family.every((r) => r.tasks === 0 && r.stretchDays === 0)
  return recap
}

/** Different days of `days` in the month starting at `start`. */
function countIn(days: IsoDate[], start: IsoDate): number {
  return new Set(days.filter((d) => inMonth(d, start))).size
}

/** «+20 % que en octubre», «Igual que en octubre»; null when there's nothing to compare with. */
export function changeText(now: number, before: number, prevMonthName: string): string | null {
  if (before === 0) return now > 0 ? `En ${prevMonthName}, ninguna` : null
  if (now === before) return `Igual que en ${prevMonthName}`
  const pct = Math.round(((now - before) / before) * 100)
  return `${pct > 0 ? '+' : '−'}${Math.abs(pct)} % que en ${prevMonthName}`
}

/** Same as changeText, for stretching days. */
export function daysChangeText(now: number, before: number, prevMonthName: string): string | null {
  if (before === 0) return now > 0 ? `En ${prevMonthName}, ninguno` : null
  if (now === before) return `Igual que en ${prevMonthName}`
  const diff = now - before
  return `${diff > 0 ? '+' : '−'}${Math.abs(diff)} ${Math.abs(diff) === 1 ? 'día' : 'días'} que en ${prevMonthName}`
}

/** «1 tarea», «5 tareas». */
export function tasksText(n: number): string {
  return n === 1 ? '1 tarea' : `${n} tareas`
}

/** The last slide: a short title and a line of encouragement that fits the month. */
export function closing(r: MonthRecap): { title: string; text: string } {
  const { tasks, stretch } = r
  const moreTasks = tasks.done > tasks.prevDone
  const moreStretch = stretch.days > stretch.prevDays
  const daysInMonth = stretch.calendar.length
  if (r.empty) return { title: 'Un mes tranquilo', text: 'El mes que viene es una página en blanco. ¡A por él!' }
  if (stretch.days >= daysInMonth - 1 && stretch.days > 0)
    return { title: '¡Un mes de diez!', text: `Has estirado casi todos los días de ${r.monthName}. Tu cuerpo te lo agradece.` }
  if (moreTasks && moreStretch) return { title: '¡Mes redondo!', text: `Más tareas y más estiramientos que en ${r.prevMonthName}. Sigue así.` }
  if (moreTasks) return { title: '¡Imparable!', text: `Has hecho más tareas que en ${r.prevMonthName}. Este mes, súmale unos estiramientos.` }
  if (moreStretch) return { title: '¡Cada vez más flexible!', text: `Has estirado más que en ${r.prevMonthName}. A por la racha más larga.` }
  if (stretch.best >= 7) return { title: '¡Qué constancia!', text: `Llegaste a ${stretch.best} días seguidos estirando. ¿Lo superas este mes?` }
  if (tasks.done > 0 || stretch.days > 0) return { title: 'Paso a paso', text: 'Cada tarea y cada estiramiento cuentan. El mes que viene, un poquito más.' }
  return { title: 'Nuevo mes, nuevas ganas', text: 'Empieza con una tarea pequeña y cinco minutos de estiramientos.' }
}

/** Whether the summary of last month is still worth offering by itself: the first week of a month. */
export function offerRecap(today: IsoDate): boolean {
  return daysBetween(addMonths(today, 0), today) < 7
}
