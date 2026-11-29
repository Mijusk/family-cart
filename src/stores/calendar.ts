import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import type { RealtimeChannel, RealtimeSystemPayload } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import {
  fromEvent,
  fromOverrides,
  toBusyEvent,
  toCalendar,
  toCalendarShare,
  toEvent,
  toException,
  toHistoryEntry,
  toPerson,
} from '@/lib/mappers'
import { titleOn } from '@/lib/eventText'
import { crossesMidnight, mayHappenOn, occurrencesBetween } from '@/lib/recurrence'
import { addDays, today } from '@/utils/days'
import type {
  BusyEvent,
  Calendar,
  CalendarEvent,
  CalendarShare,
  EventException,
  EventOverrides,
  HistoryEntry,
  IsoDate,
  Occurrence,
  Person,
  ShareLevel,
  TrashItem,
} from '@/types'
import { useGroupStore } from './group'

const REALTIME_TABLES = ['calendars', 'calendar_shares', 'events', 'event_exceptions', 'event_shares', 'event_participants']

/** What the event form saves; the rest of an event is set by the database. */
export type EventDraft = Pick<
  CalendarEvent,
  | 'calendarId'
  | 'title'
  | 'notes'
  | 'location'
  | 'allDay'
  | 'startDate'
  | 'startTime'
  | 'endTime'
  | 'repeat'
  | 'repeatWeekdays'
  | 'repeatUntil'
  | 'reminderMinutes'
  | 'reminderOnly'
>

/** Postgres: a row with that key is already there. */
const UNIQUE_VIOLATION = '23505'

/** Days loaded around what a view shows, so moving to the next week or month needs no load. */
const RANGE_MARGIN_DAYS = 31
/** How far the loaded days grow past what a view shows when it has to. */
const RANGE_STEP_DAYS = 92

/**
 * The calendar the signed-in person can see, plus the busy slots of the current group, with
 * repetitions expanded here. Folders and repeating events are loaded whole (there are few);
 * one-off events and exceptions, which pile up over the years, only for a range of days that
 * grows as the views ask for days outside it.
 */
export const useCalendarStore = defineStore('calendar', () => {
  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const calendars = ref<Calendar[]>([])
  const shares = ref<CalendarShare[]>([])
  // Shallow (replaced, never changed inside): a month goes through all of them 42 times.
  const events = shallowRef<CalendarEvent[]>([])
  const exceptions = shallowRef<EventException[]>([])
  /** Extra groups per event. */
  const eventGroups = ref<Record<string, string[]>>({})
  /** Participants per event (person ids). */
  const participants = ref<Record<string, string[]>>({})
  /** Owner and folder color of every visible event, even when its folder is private. */
  const owners = ref<Record<string, { ownerId: string; color: string }>>({})
  const editableIds = ref<Set<string>>(new Set())
  const busyEvents = shallowRef<BusyEvent[]>([])
  /** People named anywhere in the calendar (owners, participants, authors). */
  const people = ref<Record<string, Person>>({})
  /** Group whose busy slots are loaded; answers for another group are discarded. */
  let loadedGroupId: string | null = null
  /** Every load gets a number; only the latest one is applied. */
  let loadSeq = 0
  /** Days whose one-off events and exceptions are loaded. */
  let range = { from: addDays(today(new Date()), -RANGE_STEP_DAYS), to: addDays(today(new Date()), RANGE_STEP_DAYS) }
  /** Events opened outside the range (from a notification, say), loaded with all their exceptions. */
  const pinnedIds = new Set<string>()
  /** What the last load that worked brought (see loadKey); null if none has. */
  let shownKey: string | null = null

  const editableCalendars = computed(() =>
    calendars.value.filter((c) => editableIds.value.has(c.id)).sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)),
  )

  function eventById(id: string): CalendarEvent | undefined {
    return events.value.find((e) => e.id === id)
  }

  function calendarById(id: string): Calendar | undefined {
    return calendars.value.find((c) => c.id === id)
  }

  function canEdit(event: CalendarEvent): boolean {
    return editableIds.value.has(event.calendarId)
  }

  const exceptionsByEvent = computed(() => {
    const byEvent = new Map<string, EventException[]>()
    for (const x of exceptions.value) {
      const list = byEvent.get(x.eventId)
      if (list) list.push(x)
      else byEvent.set(x.eventId, [x])
    }
    return byEvent
  })

  function exceptionsOf(eventId: string): EventException[] {
    return exceptionsByEvent.value.get(eventId) ?? []
  }

  /** A person's name; the signed-in person shows as `self` ("Tú", "ti"…), or their name if null. */
  function personName(id: string | null, self: string | null = 'Tú'): string {
    if (!id) return 'Alguien'
    const me = useGroupStore().me
    if (id === me?.id) return self ?? me.displayName
    return people.value[id]?.displayName ?? 'Alguien'
  }

  // ── Loading ────────────────────────────────────────────────

  /** What a load of this group has to bring: its days, and the opened events that aren't here yet. */
  function loadKey(groupId: string): string {
    return [groupId, range.from, range.to, ...[...pinnedIds].filter((id) => !eventById(id))].join()
  }

  async function load(groupId: string) {
    loadedGroupId = groupId
    const seq = ++loadSeq
    const key = loadKey(groupId)
    subscribe(groupId)
    if (status.value !== 'ready') status.value = 'loading'
    try {
      // The day before too: what starts then may run past midnight into the first day.
      const from = addDays(range.from, -1)
      const to = range.to
      const orPinned = (column: string) => (pinnedIds.size ? `,${column}.in.(${[...pinnedIds].join(',')})` : '')
      const [cals, shareRows, eventRows, exceptionRows, editable, busy] = await Promise.all([
        supabase.from('calendars').select().is('deleted_at', null),
        supabase.from('calendar_shares').select(),
        supabase
          .from('events')
          .select('*, event_shares(group_id), event_participants(person_id)')
          .is('deleted_at', null)
          .or(`repeat.neq.none,and(start_date.gte.${from},start_date.lte.${to})${orPinned('id')}`),
        // Those of a day in the range, or moved into it from another day.
        supabase
          .from('event_exceptions')
          .select('event_id, occurrence_date, status, overrides')
          .or(
            `and(occurrence_date.gte.${from},occurrence_date.lte.${to}),` +
              `and(overrides->>start_date.gte.${from},overrides->>start_date.lte.${to})${orPinned('event_id')}`,
          ),
        supabase.rpc('editable_calendar_ids'),
        supabase.rpc('busy_events', { gid: groupId }),
      ])
      for (const res of [cals, shareRows, eventRows, exceptionRows, editable, busy]) {
        if (res.error) throw res.error
      }
      const loadedEvents = eventRows.data!.map(toEvent)
      const ownerRows = loadedEvents.length
        ? await supabase.rpc('event_owners', { event_ids: loadedEvents.map((e) => e.id) })
        : { data: [], error: null }
      if (ownerRows.error) throw ownerRows.error
      if (groupId !== loadedGroupId || seq !== loadSeq) return

      calendars.value = cals.data!.map(toCalendar)
      shares.value = shareRows.data!.map(toCalendarShare)
      events.value = loadedEvents
      exceptions.value = exceptionRows.data!.map(toException)
      eventGroups.value = Object.fromEntries(eventRows.data!.map((r) => [r.id, r.event_shares.map((s) => s.group_id)]))
      participants.value = Object.fromEntries(eventRows.data!.map((r) => [r.id, r.event_participants.map((p) => p.person_id)]))
      owners.value = Object.fromEntries(ownerRows.data!.map((r) => [r.event_id, { ownerId: r.owner_id, color: r.color }]))
      editableIds.value = new Set(editable.data!)
      busyEvents.value = busy.data!.map(toBusyEvent)
      await loadPeople()
      status.value = 'ready'
      shownKey = loadKey(groupId)
    } catch (e) {
      console.error(e)
      // A refresh of what is already on screen (the phone back with a bad signal, say): it stays.
      if (groupId === loadedGroupId && seq === loadSeq) status.value = key === shownKey ? 'ready' : 'error'
      throw e
    }
  }

  function reload() {
    return loadedGroupId ? load(loadedGroupId) : Promise.resolve()
  }

  function isLoaded(groupId: string): boolean {
    return groupId === loadedGroupId && (status.value === 'ready' || status.value === 'loading')
  }

  /**
   * Makes the range hold [from, to] with room around it; whether it had to grow. It grows a good
   * stretch at once, so the next weeks or months need no load either.
   */
  function growRange(from: IsoDate, to: IsoDate): boolean {
    if (addDays(from, -RANGE_MARGIN_DAYS) >= range.from && addDays(to, RANGE_MARGIN_DAYS) <= range.to) return false
    const wantFrom = addDays(from, -RANGE_STEP_DAYS)
    const wantTo = addDays(to, RANGE_STEP_DAYS)
    range = { from: wantFrom < range.from ? wantFrom : range.from, to: wantTo > range.to ? wantTo : range.to }
    return true
  }

  /**
   * For the views, with the days they show: loads only if this group isn't loaded or loading yet,
   * the last load failed, or those days are near the edge of the range. Realtime keeps it fresh
   * after that, so moving between Hoy, Semana and Mes costs nothing.
   */
  function ensureLoaded(groupId: string, from?: IsoDate, to?: IsoDate): Promise<void> {
    const grown = from !== undefined && growRange(from, to ?? from)
    if (!grown && isLoaded(groupId)) return Promise.resolve()
    return load(groupId)
  }

  /**
   * For the event screens: also loads the event when it is outside the range (opened from a
   * notification, say) and the exceptions of `day`. Meanwhile the status is 'loading', so the
   * screen neither shows it as missing nor fills a form without that day's changes.
   */
  function ensureEvent(groupId: string, eventId: string, day?: IsoDate | null): Promise<void> {
    const grown = !!day && growRange(day, day)
    const missing = !eventById(eventId) && !pinnedIds.has(eventId)
    if (missing) pinnedIds.add(eventId)
    if (!grown && !missing && isLoaded(groupId)) return Promise.resolve()
    if (status.value === 'ready') status.value = 'loading'
    return load(groupId)
  }

  /** Names for everyone the calendar mentions who isn't loaded yet. */
  async function loadPeople(extra: (string | null)[] = []) {
    const ids = new Set<string>()
    for (const o of Object.values(owners.value)) ids.add(o.ownerId)
    for (const c of calendars.value) ids.add(c.ownerId)
    for (const list of Object.values(participants.value)) list.forEach((id) => ids.add(id))
    for (const b of busyEvents.value) ids.add(b.ownerId)
    for (const e of events.value) {
      if (e.createdBy) ids.add(e.createdBy)
      if (e.updatedBy) ids.add(e.updatedBy)
    }
    extra.forEach((id) => id && ids.add(id))
    const missing = [...ids].filter((id) => !people.value[id])
    if (!missing.length) return
    // People who share no group with me any more are not visible; they show as "Alguien".
    const { data, error } = await supabase.from('people').select().in('id', missing)
    if (error) throw error
    for (const row of data) people.value[row.id] = toPerson(row)
  }

  // ── Occurrences ────────────────────────────────────────────

  /** Everything visible that starts on `day` or runs into it from the night before. */
  function occurrencesOn(day: IsoDate): Occurrence[] {
    const result: Occurrence[] = []
    for (const event of events.value) {
      const changes = exceptionsOf(event.id)
      if (!mayHappenOn(event, changes, day)) continue
      const owner = owners.value[event.id]
      if (!owner) continue
      for (const o of occurrencesBetween(event, changes, day, day)) {
        const shown = { ...event, ...o.overrides }
        result.push({
          key: `${event.id}:${o.seriesDate}`,
          eventId: event.id,
          ownerId: owner.ownerId,
          color: owner.color,
          title: titleOn(shown.title, event, o.seriesDate),
          location: shown.location,
          busy: false,
          seriesDate: o.seriesDate,
          date: o.date,
          allDay: shown.allDay,
          startTime: shown.startTime,
          endTime: shown.endTime,
          crossesMidnight: crossesMidnight(shown),
          repeating: event.repeat !== 'none',
          modified: o.modified,
          reminderOnly: event.reminderOnly,
        })
      }
    }
    for (const busy of busyEvents.value) {
      if (!mayHappenOn(busy, busy.exceptions, day)) continue
      for (const o of occurrencesBetween(busy, busy.exceptions, day, day)) {
        const shown = { ...busy, ...o.overrides }
        result.push({
          key: `${busy.id}:${o.seriesDate}`,
          eventId: busy.id,
          ownerId: busy.ownerId,
          color: people.value[busy.ownerId]?.color ?? '#5b6b5f',
          title: null,
          location: null,
          busy: true,
          seriesDate: o.seriesDate,
          date: o.date,
          allDay: shown.allDay,
          startTime: shown.startTime,
          endTime: shown.endTime,
          crossesMidnight: crossesMidnight(shown),
          repeating: busy.repeat !== 'none',
          modified: o.modified,
          reminderOnly: false,
        })
      }
    }
    return result.sort(byStart(day))
  }

  /** Who an occurrence belongs to on the person-by-person views: its owner and its participants. */
  function peopleOf(o: Occurrence): string[] {
    return [o.ownerId, ...(participants.value[o.eventId] ?? []).filter((id) => id !== o.ownerId)]
  }

  // ── Folders ────────────────────────────────────────────────

  /** A new private folder for me, or for a profile I manage. */
  async function createCalendar(name: string, color: string, ownerId = useGroupStore().me!.id): Promise<Calendar> {
    const { data, error } = await supabase
      .from('calendars')
      .insert({ owner_id: ownerId, name, color, position: calendars.value.filter((c) => c.ownerId === ownerId).length })
      .select()
      .single()
    if (error) throw error
    const calendar = toCalendar(data)
    calendars.value.push(calendar)
    editableIds.value = new Set([...editableIds.value, calendar.id])
    return calendar
  }

  /** Admins: a folder for someone else in the group, shared with it in full. */
  async function createCalendarFor(ownerId: string, name: string, color: string, groupId: string): Promise<string> {
    const { data, error } = await supabase.rpc('create_calendar_for', { owner_id: ownerId, name, color, group_id: groupId })
    if (error) throw error
    await reload()
    return data
  }

  async function updateCalendar(id: string, change: Pick<Calendar, 'name' | 'color'>) {
    const { error } = await supabase.from('calendars').update(change).eq('id', id)
    if (error) throw error
    await reload()
  }

  function sharedGroupIds(calendarId: string): string[] {
    return shares.value.filter((s) => s.calendarId === calendarId).map((s) => s.groupId)
  }

  function shareLevel(calendarId: string, groupId: string): ShareLevel | null {
    return shares.value.find((s) => s.calendarId === calendarId && s.groupId === groupId)?.level ?? null
  }

  /** Shares a folder with a group in full or busy mode, or stops sharing it (null). */
  async function setShare(calendarId: string, groupId: string, level: ShareLevel | null) {
    const current = shareLevel(calendarId, groupId)
    if (current === level) return
    const { error } =
      level === null
        ? await supabase.from('calendar_shares').delete().eq('calendar_id', calendarId).eq('group_id', groupId)
        : current
          ? await supabase.from('calendar_shares').update({ level }).eq('calendar_id', calendarId).eq('group_id', groupId)
          : await supabase.from('calendar_shares').insert({ calendar_id: calendarId, group_id: groupId, level })
    if (error) throw error
    await reload()
  }

  /** Sends the folder and its events to the trash; returns how to undo it. */
  async function deleteCalendar(calendarId: string): Promise<() => Promise<void>> {
    const { error } = await supabase.rpc('delete_calendar', { calendar_id: calendarId })
    if (error) throw error
    await reload()
    return () => restoreCalendar(calendarId)
  }

  async function restoreCalendar(calendarId: string) {
    const { error } = await supabase.rpc('restore_calendar', { calendar_id: calendarId })
    if (error) throw error
    await reload()
  }

  // ── Events ─────────────────────────────────────────────────

  /**
   * Creates or updates a whole event (the series, if it repeats), its extra groups and who goes. A new
   * one comes with the id it will have (newId), so trying again after a failure halfway goes on with the
   * same event instead of creating another. The saved row goes into the store at once, so the screens show it; a reload in the background (and
   * Realtime) brings the rest (exceptions, history…). That reload failing doesn't undo the save.
   */
  async function saveEvent(draft: EventDraft, groupIds: string[], participantIds: string[], id: string): Promise<void> {
    const row = fromEvent(draft)
    let res = eventById(id)
      ? await supabase.from('events').update(row).eq('id', id).select().single()
      : await supabase.from('events').insert({ id, ...row }).select().single()
    // Inserted by an earlier try whose answer never arrived.
    if (res.error?.code === UNIQUE_VIOLATION) res = await supabase.from('events').update(row).eq('id', id).select().single()
    if (res.error) throw res.error
    putEvent(toEvent(res.data))
    await setEventGroups(id, groupIds)
    await setParticipants(id, participantIds)
    void reload().catch(() => {})
  }

  /** A saved event, shown before the reload brings it. */
  function putEvent(event: CalendarEvent) {
    // Saved on a day outside the range, the next load would leave it out.
    pinnedIds.add(event.id)
    events.value = [...events.value.filter((e) => e.id !== event.id), event]
    // Its folder is one I can edit, so it is loaded; the owner and color are the folder's.
    const folder = calendarById(event.calendarId)
    if (folder) owners.value[event.id] = { ownerId: folder.ownerId, color: folder.color }
  }

  async function setEventGroups(eventId: string, groupIds: string[]) {
    const current = eventGroups.value[eventId] ?? []
    const added = groupIds.filter((g) => !current.includes(g))
    const removed = current.filter((g) => !groupIds.includes(g))
    if (added.length) {
      const { error } = await supabase.from('event_shares').insert(added.map((group_id) => ({ event_id: eventId, group_id })))
      if (error) throw error
      eventGroups.value[eventId] = [...current, ...added]
    }
    if (removed.length) {
      const { error } = await supabase.from('event_shares').delete().eq('event_id', eventId).in('group_id', removed)
      if (error) throw error
      eventGroups.value[eventId] = groupIds
    }
  }

  async function setParticipants(eventId: string, personIds: string[]) {
    const current = participants.value[eventId] ?? []
    const added = personIds.filter((p) => !current.includes(p))
    const removed = current.filter((p) => !personIds.includes(p))
    if (added.length) {
      const { error } = await supabase.from('event_participants').insert(added.map((person_id) => ({ event_id: eventId, person_id })))
      if (error) throw error
      participants.value[eventId] = [...current, ...added]
    }
    if (removed.length) {
      const { error } = await supabase.from('event_participants').delete().eq('event_id', eventId).in('person_id', removed)
      if (error) throw error
      participants.value[eventId] = personIds
    }
  }

  /** Changes or cancels one occurrence of a repeating event. */
  async function setException(eventId: string, seriesDate: IsoDate, change: Pick<EventException, 'status' | 'overrides'> | null) {
    const existing = exceptionsOf(eventId).find((x) => x.occurrenceDate === seriesDate)
    const fields = change && { status: change.status, overrides: fromOverrides(change.overrides) as never }
    const { error } = !change
      ? await supabase.from('event_exceptions').delete().eq('event_id', eventId).eq('occurrence_date', seriesDate)
      : existing
        ? await supabase.from('event_exceptions').update(fields!).eq('event_id', eventId).eq('occurrence_date', seriesDate)
        : await supabase.from('event_exceptions').insert({ event_id: eventId, occurrence_date: seriesDate, ...fields! })
    if (error) throw error
    await reload()
  }

  /** Saves only the fields that differ from the series as this day's change. */
  function saveOccurrence(event: CalendarEvent, seriesDate: IsoDate, shown: EventOverrides) {
    const overrides: EventOverrides = {}
    for (const key of Object.keys(shown) as (keyof EventOverrides)[]) {
      const series = key === 'startDate' ? seriesDate : event[key]
      if (shown[key] !== series) (overrides as Record<string, unknown>)[key] = shown[key]
    }
    // Unchanged after all: back to the series.
    if (!Object.keys(overrides).length) return setException(event.id, seriesDate, null)
    return setException(event.id, seriesDate, { status: 'modified', overrides })
  }

  /** Cancels one day; returns how to undo it. */
  async function cancelOccurrence(eventId: string, seriesDate: IsoDate): Promise<() => Promise<void>> {
    const before = exceptionsOf(eventId).find((x) => x.occurrenceDate === seriesDate) ?? null
    await setException(eventId, seriesDate, { status: 'cancelled', overrides: {} })
    return () => setException(eventId, seriesDate, before)
  }

  /** Sends the event (the whole series) to the trash; returns how to undo it. */
  async function deleteEvent(eventId: string): Promise<() => Promise<void>> {
    const { error } = await supabase.rpc('delete_event', { event_id: eventId })
    if (error) throw error
    await reload()
    return () => restoreEvent(eventId)
  }

  async function restoreEvent(eventId: string) {
    const { error } = await supabase.rpc('restore_event', { event_id: eventId })
    if (error) throw error
    await reload()
  }

  // ── Trash ──────────────────────────────────────────────────

  /**
   * What I can bring back: deleted folders, and events deleted on their own (those deleted with
   * their folder come back with it). Newest first.
   */
  async function loadTrash(): Promise<TrashItem[]> {
    const [cals, evs] = await Promise.all([
      supabase.from('calendars').select('id, owner_id, name, color, deleted_at, deleted_by, deletion_batch').not('deleted_at', 'is', null),
      supabase
        .from('events')
        .select('id, calendar_id, title, start_date, repeat, deleted_at, deleted_by, deletion_batch')
        .not('deleted_at', 'is', null),
    ])
    if (cals.error) throw cals.error
    if (evs.error) throw evs.error
    const deletedCalendars = new Map(cals.data.map((c) => [c.id, c]))
    const folderOf = (id: string) => {
      const live = calendarById(id)
      const gone = deletedCalendars.get(id)
      return live ?? (gone && { name: gone.name, color: gone.color, ownerId: gone.owner_id })
    }
    const items: TrashItem[] = [
      ...cals.data.map((c) => ({
        kind: 'calendar' as const,
        id: c.id,
        title: c.name,
        color: c.color,
        ownerId: c.owner_id,
        folderName: null,
        startDate: null,
        repeating: false,
        eventCount: evs.data.filter((e) => e.calendar_id === c.id && e.deletion_batch === c.deletion_batch).length,
        deletedAt: c.deleted_at!,
        deletedBy: c.deleted_by,
      })),
      ...evs.data
        .filter((e) => deletedCalendars.get(e.calendar_id)?.deletion_batch !== e.deletion_batch)
        .map((e) => {
          const folder = folderOf(e.calendar_id)
          return {
            kind: 'event' as const,
            id: e.id,
            title: e.title,
            color: folder?.color ?? '#5b6b5f',
            ownerId: folder?.ownerId ?? null,
            folderName: folder?.name ?? null,
            startDate: e.start_date,
            repeating: e.repeat !== 'none',
            eventCount: 0,
            deletedAt: e.deleted_at!,
            deletedBy: e.deleted_by,
          }
        }),
    ].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
    await loadPeople(items.flatMap((i) => [i.ownerId, i.deletedBy]))
    return items
  }

  function restore(item: TrashItem) {
    return item.kind === 'calendar' ? restoreCalendar(item.id) : restoreEvent(item.id)
  }

  /** Gone for good; only a line in the history stays. */
  async function purge(item: TrashItem) {
    const { error } =
      item.kind === 'calendar'
        ? await supabase.rpc('purge_calendar', { calendar_id: item.id })
        : await supabase.rpc('purge_event', { event_id: item.id })
    if (error) throw error
  }

  async function loadHistory(eventId: string): Promise<HistoryEntry[]> {
    const { data, error } = await supabase.from('event_history').select().eq('event_id', eventId).order('changed_at').order('id')
    if (error) throw error
    const entries = data.map(toHistoryEntry)
    await loadPeople(entries.map((e) => e.changedBy))
    return entries
  }

  // ── Realtime ───────────────────────────────────────────────

  let channel: RealtimeChannel | null = null
  let channelGroupId: string | null = null
  let reloadTimer: ReturnType<typeof setTimeout> | undefined

  /** Changes come in bursts (an event, its groups, its exceptions): one reload for them all. */
  function reloadSoon() {
    clearTimeout(reloadTimer)
    reloadTimer = setTimeout(() => reload().catch(console.error), 300)
  }

  /**
   * Postgres changes bring what RLS lets me see; busy slots come as an empty broadcast on the
   * group's topic (see the calendar_realtime migration). Either way, everything is reloaded.
   */
  function subscribe(groupId: string) {
    if (channelGroupId === groupId) return
    if (channel) void supabase.removeChannel(channel)
    channelGroupId = groupId
    let ch = supabase.channel(`calendar:${groupId}`)
    for (const table of REALTIME_TABLES) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table }, reloadSoon)
    channel = ch
      .on('broadcast', { event: 'changed' }, reloadSoon)
      // Catch up on anything missed before the listeners were live: SUBSCRIBED also fires after a
      // reconnect (phone back from background), and the system event when Postgres changes actually start.
      .on('system', {}, (p: RealtimeSystemPayload) => {
        if (p.extension === 'postgres_changes' && p.status === 'ok') reloadSoon()
      })
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') reloadSoon()
      })
  }

  function unload() {
    if (channel) void supabase.removeChannel(channel)
    channel = null
    channelGroupId = null
    clearTimeout(reloadTimer)
    loadedGroupId = null
    shownKey = null
    pinnedIds.clear()
    status.value = 'idle'
    calendars.value = []
    shares.value = []
    events.value = []
    exceptions.value = []
    eventGroups.value = {}
    participants.value = {}
    owners.value = {}
    editableIds.value = new Set()
    busyEvents.value = []
  }

  return {
    status,
    calendars,
    events,
    eventGroups,
    participants,
    owners,
    people,
    busyEvents,
    editableCalendars,
    eventById,
    calendarById,
    canEdit,
    exceptionsOf,
    personName,
    load,
    ensureLoaded,
    ensureEvent,
    reload,
    reloadSoon,
    unload,
    occurrencesOn,
    peopleOf,
    createCalendar,
    createCalendarFor,
    updateCalendar,
    sharedGroupIds,
    shareLevel,
    setShare,
    deleteCalendar,
    saveEvent,
    saveOccurrence,
    cancelOccurrence,
    deleteEvent,
    loadHistory,
    loadTrash,
    restore,
    purge,
  }
})

/** All-day first, then by start time; what started the night before goes first of all. */
function byStart(day: IsoDate) {
  const rank = (o: Occurrence) => (o.date < day ? '' : o.allDay ? '0' : `1${o.startTime}`)
  return (a: Occurrence, b: Occurrence) => rank(a).localeCompare(rank(b))
}
