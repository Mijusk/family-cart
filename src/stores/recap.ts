import { defineStore } from 'pinia'
import { ref } from 'vue'
import { monthKey, monthRecap, offerRecap, type MonthRecap, type RecapTask } from '@/lib/monthRecap'
import { readSnapshot, saveSnapshot } from '@/lib/offline'
import { supabase } from '@/lib/supabase'
import type { IsoDate } from '@/types'
import { addDays, addMonths, dayIn } from '@/utils/days'
import { useGroupStore } from './group'
import { fetchDays } from './stretching'

// The month's summary, like a story (docs/resumen.md): the data of a month and of the one before,
// read with the person's own permissions (the tasks of the lists they see, the stretching days of
// their groups), and worked out by src/lib/monthRecap.ts. Nothing new is stored but, on the
// device, the last month offered by itself.

const SEEN_KEY = 'recapSeen'
const PAGE = 1000

/** Tasks ticked between two moments that I can see. */
async function fetchDone(from: string, to: string) {
  const rows: { list_id: string; done_by: string | null; done_at: string | null; due_date: string | null }[] = []
  for (;;) {
    const { data, error } = await supabase
      .from('tasks')
      .select('list_id, done_by, done_at, due_date')
      .is('deleted_at', null)
      .gte('done_at', from)
      .lt('done_at', to)
      .order('done_at')
      .order('id')
      .range(rows.length, rows.length + PAGE - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < PAGE) return rows
  }
}

export const useRecapStore = defineStore('recap', () => {
  const groupStore = useGroupStore()
  /** By person, group and month ('personId:groupId:YYYY-MM'). */
  const cache = ref<Record<string, MonthRecap>>({})

  /** Today in the current group. */
  function groupToday(): IsoDate {
    return dayIn(groupStore.group.timezone)
  }

  /** The month the summary is about by default: the last one finished. */
  function lastMonth(): IsoDate {
    return addMonths(groupToday(), -1)
  }

  async function load(month: IsoDate): Promise<MonthRecap> {
    const me = groupStore.me
    if (!me) throw new Error('not signed in')
    const group = groupStore.group
    const key = `${me.id}:${group.id}:${monthKey(month)}`
    const known = cache.value[key]
    if (known) return known

    const start = addMonths(month, 0)
    const prev = addMonths(start, -1)
    const next = addMonths(start, 1)
    // A day more each side covers any time zone; the group's day of each tick decides.
    const from = `${addDays(prev, -1)}T00:00:00Z`
    const to = `${addDays(next, 1)}T00:00:00Z`
    const others = groupStore.activeMembers
      .filter((m) => m.hasAccount && m.personId !== me.id)
      .map((m) => ({ id: m.personId, name: m.name, color: m.color }))

    const [taskRows, shareRows, dayRows] = await Promise.all([
      group.tasksEnabled ? fetchDone(from, to) : Promise.resolve([]),
      group.tasksEnabled
        ? supabase.from('task_list_shares').select('list_id').eq('group_id', group.id)
        : Promise.resolve({ data: [] as { list_id: string }[], error: null }),
      fetchDays([me.id, ...others.map((o) => o.id)]),
    ])
    if (shareRows.error) throw shareRows.error
    const shared = new Set(shareRows.data.map((s) => s.list_id))

    const tasks: RecapTask[] = taskRows.map((t) => ({
      doneBy: t.done_by,
      doneDay: dayIn(group.timezone, t.done_at!),
      dueDate: t.due_date,
      shared: shared.has(t.list_id),
    }))
    const stretchDays: Record<string, IsoDate[]> = {}
    for (const r of dayRows) (stretchDays[r.person_id] ??= []).push(r.day)

    const recap = monthRecap({
      month: start,
      today: groupToday(),
      me: { id: me.id, name: me.displayName, color: me.color },
      others,
      tasks,
      stretchDays,
    })
    cache.value[key] = recap
    return recap
  }

  /** Whether last month's summary has already been offered (or opened) on this device. */
  function seen(month: IsoDate): boolean {
    const user = groupStore.userId
    return !!user && (readSnapshot<string>(user, SEEN_KEY) ?? '') >= monthKey(month)
  }

  function markSeen(month: IsoDate) {
    const user = groupStore.userId
    if (user && !seen(month)) saveSnapshot(user, SEEN_KEY, monthKey(month))
  }

  /**
   * The month to open by itself, or null: the first week of a month, once, and only if last month
   * has something to tell.
   */
  async function toOffer(): Promise<IsoDate | null> {
    if (groupStore.status !== 'ready' || !offerRecap(groupToday())) return null
    const month = lastMonth()
    if (seen(month)) return null
    try {
      const recap = await load(month)
      return recap.empty ? null : month
    } catch (e) {
      console.error('recap', e)
      return null
    }
  }

  return { load, lastMonth, toOffer, markSeen }
})
