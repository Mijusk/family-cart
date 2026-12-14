import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import type { Habit } from '@/lib/habits'
import { supabase } from '@/lib/supabase'
import type { IsoDate } from '@/types'
import { today } from '@/utils/days'
import { useGroupStore } from './group'

// Hábitos y propósitos of the signed-in person (docs/habitos.md): their habits and the days ticked,
// by habit. Private, so only theirs. Like tasks, nothing is kept for offline: ticking needs a
// connection (on screen at once, undone if the database says no).

export interface NewHabit {
  title: string
  emoji: string
  targetDays: number | null
}

/** Rows the API gives at once. */
const PAGE = 1000

function toHabit(r: { id: string; title: string; emoji: string; target_days: number | null; start_day: string; archived_on: string | null }): Habit {
  return { id: r.id, title: r.title, emoji: r.emoji, targetDays: r.target_days, startDay: r.start_day, archivedOn: r.archived_on }
}

const HABIT_COLUMNS = 'id, title, emoji, target_days, start_day, archived_on'

export const useHabitsStore = defineStore('habits', () => {
  const groupStore = useGroupStore()
  const habits = ref<Habit[]>([])
  /** Days ticked, by habit, oldest first. */
  const checks = ref<Record<string, IsoDate[]>>({})
  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')

  const sorted = computed(() => [...habits.value].sort((a, b) => a.startDay.localeCompare(b.startDay) || a.title.localeCompare(b.title, 'es')))

  async function fetchChecks(ids: string[]): Promise<{ habit_id: string; day: IsoDate }[]> {
    const rows: { habit_id: string; day: IsoDate }[] = []
    if (!ids.length) return rows
    for (;;) {
      const { data, error } = await supabase
        .from('habit_checks')
        .select('habit_id, day')
        .in('habit_id', ids)
        .order('day')
        .order('habit_id')
        .range(rows.length, rows.length + PAGE - 1)
      if (error) throw error
      rows.push(...data)
      if (data.length < PAGE) return rows
    }
  }

  let loading: Promise<void> | null = null

  /** Loads everything; quietly (keeping what is on screen) when already there. */
  function load(): Promise<void> {
    const me = groupStore.me?.id
    if (!me) return Promise.resolve()
    loading ??= (async () => {
      if (status.value !== 'ready') status.value = 'loading'
      try {
        const { data, error } = await supabase.from('habits').select(HABIT_COLUMNS).eq('person_id', me).order('created_at')
        if (error) throw error
        const list = data.map(toHabit)
        const rows = await fetchChecks(list.map((h) => h.id))
        if (groupStore.me?.id !== me) return
        const byHabit: Record<string, IsoDate[]> = Object.fromEntries(list.map((h) => [h.id, []]))
        for (const r of rows) byHabit[r.habit_id]?.push(r.day)
        habits.value = list
        checks.value = byHabit
        status.value = 'ready'
      } catch (e) {
        console.error('habits', e)
        if (status.value !== 'ready') status.value = 'error'
      } finally {
        loading = null
      }
    })()
    return loading
  }

  async function add(h: NewHabit): Promise<Habit> {
    const { data, error } = await supabase
      .from('habits')
      .insert({ title: h.title.trim(), emoji: h.emoji, target_days: h.targetDays, start_day: today() })
      .select(HABIT_COLUMNS)
      .single()
    if (error) throw error
    const habit = toHabit(data)
    habits.value = [...habits.value, habit]
    checks.value = { ...checks.value, [habit.id]: [] }
    return habit
  }

  async function update(id: string, change: Partial<NewHabit>) {
    const { data, error } = await supabase
      .from('habits')
      .update({
        ...(change.title !== undefined && { title: change.title.trim() }),
        ...(change.emoji !== undefined && { emoji: change.emoji }),
        ...(change.targetDays !== undefined && { target_days: change.targetDays }),
      })
      .eq('id', id)
      .select(HABIT_COLUMNS)
      .single()
    if (error) throw error
    habits.value = habits.value.map((h) => (h.id === id ? toHabit(data) : h))
  }

  /** «Dejarlo»: no longer ticked, still in the months it was on. Null brings it back. */
  async function setArchived(id: string, archived: boolean) {
    const { data, error } = await supabase
      .from('habits')
      .update({ archived_on: archived ? today() : null })
      .eq('id', id)
      .select(HABIT_COLUMNS)
      .single()
    if (error) throw error
    habits.value = habits.value.map((h) => (h.id === id ? toHabit(data) : h))
  }

  /** Gone for good, with its days. */
  async function remove(id: string) {
    const { error } = await supabase.from('habits').delete().eq('id', id)
    if (error) throw error
    habits.value = habits.value.filter((h) => h.id !== id)
    const { [id]: _, ...rest } = checks.value
    checks.value = rest
  }

  function isChecked(id: string, day: IsoDate): boolean {
    return checks.value[id]?.includes(day) ?? false
  }

  /** Ticks or unticks a day (today or yesterday): on screen at once, back if it fails. */
  async function toggle(id: string, day: IsoDate) {
    const before = checks.value[id] ?? []
    const was = before.includes(day)
    checks.value = { ...checks.value, [id]: was ? before.filter((d) => d !== day) : [...before, day].sort() }
    const { error } = was
      ? await supabase.from('habit_checks').delete().eq('habit_id', id).eq('day', day)
      : await supabase.from('habit_checks').insert({ habit_id: id, day })
    if (error && !/duplicate key/i.test(error.message)) {
      checks.value = { ...checks.value, [id]: before }
      throw error
    }
  }

  // Another account on this device: nothing of the previous one stays.
  watch(
    () => groupStore.userId,
    () => {
      habits.value = []
      checks.value = {}
      status.value = 'idle'
    },
    { flush: 'sync' },
  )

  return { habits, sorted, checks, status, load, add, update, setArchived, remove, isChecked, toggle }
})
