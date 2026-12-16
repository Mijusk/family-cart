<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import CalendarTabs from '@/components/CalendarTabs.vue'
import DaySheet from '@/components/DaySheet.vue'
import GroupSwitcher from '@/components/GroupSwitcher.vue'
import { useSwipe } from '@/composables/swipe'
import { useCalendarStore } from '@/stores/calendar'
import { useGroupStore } from '@/stores/group'
import { folderPaint } from '@/utils/colors'
import { addDays, isIsoDate, longDay, shortDay, startOfWeek, today } from '@/utils/days'

// "Semana": Monday to Sunday of the chosen group, this week unless ?desde=YYYY-MM-DD names a day of
// another one; the arrows move a week. It is where the calendar opens, scrolled down to today
// (router's scrollBehavior). Luis, 16-dic: seven days from today mixed two weeks and confused.
// Filters by person and by folder narrow it down; none selected means everyone and every folder.
// They sit behind one «Filtros» button (a sheet from below), so they don't fill the screen, and
// live in the URL (?personas=…&carpetas=…), so coming back from an event keeps them.

const groupStore = useGroupStore()
const calendar = useCalendarStore()
const route = useRoute()
const router = useRouter()

const weekStart = computed(() => startOfWeek(isIsoDate(route.query.desde) ? route.query.desde : today()))
const days = computed(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart.value, i)))
const isThisWeek = computed(() => weekStart.value === startOfWeek(today()))

const weekLabel = computed(() => `${shortDay(weekStart.value)} – ${shortDay(addDays(weekStart.value, 6))}`)

function moveWeek(n: number) {
  const start = addDays(weekStart.value, n * 7)
  const { desde: _, ...rest } = route.query
  return router.replace({ query: start === startOfWeek(today()) ? rest : { ...rest, desde: start } })
}

const swipeArea = ref<HTMLElement | null>(null)
const slide = useSwipe(swipeArea, moveWeek)

function thisWeek() {
  const { desde: _, ...rest } = route.query
  void router.replace({ query: rest })
}

// ── Filters ───────────────────────────────────────────────────

/** A set of ids kept in a query parameter as a comma-separated list. */
function queryIds(key: 'personas' | 'carpetas') {
  return computed({
    get: () => new Set(typeof route.query[key] === 'string' && route.query[key] ? route.query[key].split(',') : []),
    set: (ids: Set<string>) => {
      const { [key]: _, ...rest } = route.query
      void router.replace({ query: ids.size ? { ...rest, [key]: [...ids].join(',') } : rest })
    },
  })
}

const people = queryIds('personas')
const folders = queryIds('carpetas')

watch(
  () => groupStore.group.id,
  (id, before) => {
    // Another group: its people and folders are others.
    if (before && id !== before) void router.replace({ query: {} })
    calendar.ensureLoaded(id, weekStart.value, addDays(weekStart.value, 6)).catch(() => {})
  },
  { immediate: true },
)
watch(weekStart, (start) => calendar.ensureLoaded(groupStore.group.id, start, addDays(start, 6)).catch(() => {}))

function toggle(set: Set<string>, id: string): Set<string> {
  const next = new Set(set)
  if (!next.delete(id)) next.add(id)
  return next
}

const members = computed(() =>
  [...groupStore.activeMembers].sort((a, b) => Number(groupStore.isMe(b.id)) - Number(groupStore.isMe(a.id))),
)
const memberPeople = computed(() => new Set(members.value.map((m) => m.personId)))

/** Folders of the people on view. */
const availableFolders = computed(() =>
  calendar.calendars
    .filter((c) => (people.value.size ? people.value.has(c.ownerId) : memberPeople.value.has(c.ownerId)))
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)),
)
const activeFolders = computed(() => new Set(availableFolders.value.filter((c) => folders.value.has(c.id)).map((c) => c.id)))

function shows(o: ReturnType<typeof calendar.occurrencesOn>[number]): boolean {
  // A «Recordatorio» is there for its notification, not to take room in the week.
  if (o.reminderOnly) return false
  const who = calendar.peopleOf(o)
  if (!who.some((id) => memberPeople.value.has(id))) return false
  if (people.value.size && !who.some((id) => people.value.has(id))) return false
  if (activeFolders.value.size) {
    // A busy slot has no folder to match.
    const event = o.busy ? undefined : calendar.eventById(o.eventId)
    if (!event || !activeFolders.value.has(event.calendarId)) return false
  }
  return true
}

const week = computed(() =>
  days.value.map((day) => {
    const items = calendar.occurrencesOn(day).filter(shows)
    return { day, items }
  }),
)

const filterCount = computed(() => people.value.size + activeFolders.value.size)
const filtered = computed(() => filterCount.value > 0)

/** Who and which folders are on, in words, under the Filtros button: «Tú, Trabajo». */
const filterSummary = computed(() =>
  [
    ...members.value.filter((m) => people.value.has(m.personId)).map((m) => (groupStore.isMe(m.id) ? 'Tú' : m.name)),
    ...availableFolders.value.filter((c) => activeFolders.value.has(c.id)).map((c) => c.name),
  ].join(', '),
)

// The filters' sheet: a modal <dialog> (focus stays inside, Esc closes it), from the bottom.
const sheet = useTemplateRef('sheet')
function openFilters() {
  sheet.value?.showModal()
}
function closeFilters() {
  sheet.value?.close()
}

function clearFilters() {
  const { personas: _p, carpetas: _c, ...rest } = route.query
  void router.replace({ query: rest })
}

function ownerName(id: string): string {
  const member = groupStore.activeMembers.find((m) => m.personId === id)
  return member ? (groupStore.isMe(member.id) ? 'Tú' : member.name) : calendar.personName(id, 'Tú')
}
</script>

<template>
  <div class="page swipe-page">
    <header class="page-header">
      <div class="title-row">
        <h1 class="page-title">Calendario</h1>
        <GroupSwitcher variant="pill" />
      </div>
    </header>

    <CalendarTabs />

    <nav class="week-nav" aria-label="Cambiar de semana">
      <button type="button" class="icon-btn" aria-label="Semana anterior" @click="slide(-1)"><AppIcon name="prev" /></button>
      <span class="week-label">
        <strong>{{ isThisWeek ? 'Esta semana' : weekLabel }}</strong>
        <span v-if="isThisWeek" class="muted">{{ weekLabel }}</span>
      </span>
      <button type="button" class="icon-btn" aria-label="Semana siguiente" @click="slide(1)"><AppIcon name="next" /></button>
    </nav>

    <div class="tools">
      <button v-if="!isThisWeek" type="button" class="tool" @click="thisWeek"><AppIcon name="calendar" :size="16" /> Hoy</button>
      <button type="button" class="tool" :class="{ on: filtered }" aria-haspopup="dialog" @click="openFilters">
        <AppIcon name="filter" :size="16" />
        Filtros<span v-if="filtered" class="tool-count">{{ filterCount }}</span>
      </button>
      <span v-if="filtered" class="summary muted">{{ filterSummary }}</span>
      <button v-if="filtered" type="button" class="icon-btn clear" aria-label="Quitar filtros" @click="clearFilters">
        <AppIcon name="close" :size="18" />
      </button>
    </div>

    <Teleport to="body">
      <dialog ref="sheet" class="filter-sheet" aria-labelledby="filters-title" @click.self="closeFilters">
        <div class="sheet-body">
          <div class="sheet-head">
            <h2 id="filters-title">Filtros</h2>
            <button type="button" class="icon-btn" aria-label="Cerrar" @click="closeFilters"><AppIcon name="close" /></button>
          </div>

          <p class="sheet-group">Personas</p>
          <div class="sheet-choices" role="group" aria-label="Personas">
      <button
        v-for="m in members"
        :key="m.id"
        type="button"
        class="choice"
        :aria-pressed="people.has(m.personId)"
        @click="people = toggle(people, m.personId)"
      >
        <AppIcon v-if="people.has(m.personId)" name="check" :size="16" />
        <span class="swatch" :style="{ background: m.color }" />{{ groupStore.isMe(m.id) ? 'Tú' : m.name }}
      </button>
          </div>

          <template v-if="availableFolders.length">
          <p class="sheet-group">Carpetas</p>
          <div class="sheet-choices" role="group" aria-label="Carpetas">
      <button
        v-for="c in availableFolders"
        :key="c.id"
        type="button"
        class="choice"
        :aria-pressed="activeFolders.has(c.id)"
        @click="folders = toggle(folders, c.id)"
      >
        <AppIcon v-if="activeFolders.has(c.id)" name="check" :size="16" />
        <span class="swatch folder" :style="folderPaint(c.color)" />{{ c.name }}
      </button>
          </div>
          </template>
          <p class="sheet-hint muted">Sin nada marcado se ve todo.</p>

          <div class="sheet-actions">
            <button type="button" class="btn btn-ghost" :disabled="!filtered" @click="clearFilters">Quitar filtros</button>
            <button type="button" class="btn btn-primary" @click="closeFilters">Ver</button>
          </div>
        </div>
      </dialog>
    </Teleport>

    <p v-if="calendar.status === 'loading'" class="state muted">Cargando…</p>
    <div v-else-if="calendar.status === 'error'" class="state">
      <p class="muted">No se pudo cargar el calendario.</p>
      <button type="button" class="btn btn-ghost" @click="calendar.load(groupStore.group.id).catch(() => {})">Reintentar</button>
    </div>

    <div v-else ref="swipeArea" class="appear">
      <section v-for="d in week" :key="d.day" class="day" :class="{ past: d.day < today() }" :data-day="d.day" :aria-label="longDay(d.day)">
        <h2 class="day-head" :class="{ today: d.day === today() }">
          <RouterLink :to="{ name: 'calendar', query: { dia: d.day } }">{{ longDay(d.day) }}</RouterLink>
        </h2>
        <p v-if="!d.items.length" class="nothing muted">Nada</p>
        <DaySheet v-else :day="d.day" :items="d.items" :owner-name="ownerName" />
      </section>
    </div>

    <div class="dock">
      <RouterLink :to="{ name: 'event-new', query: { dia: today() >= weekStart && today() <= addDays(weekStart, 6) ? today() : weekStart } }" class="btn btn-primary btn-block">
        <AppIcon name="plus" />
        Nuevo evento
      </RouterLink>
    </div>
  </div>
</template>

<style scoped>
.week-nav {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 calc(var(--gutter) - 8px);
}

.week-label {
  flex: 1;
  display: grid;
  text-align: center;
  line-height: 1.25;
}

.week-label strong {
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 600;
}

.week-label .muted {
  font-size: 0.875rem;
}

.tools {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 48px;
  padding: 4px var(--gutter) 0;
}

.tool {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  min-height: 36px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1.5px solid var(--line);
  background: var(--surface);
  color: var(--text-2);
  font-weight: 600;
  font-size: 0.9375rem;
}

.tool.on {
  border-color: var(--primary);
  background: var(--primary-soft);
  color: var(--primary-strong);
}

.tool-count {
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--primary);
  color: #fff;
  font-size: 0.75rem;
  line-height: 20px;
  text-align: center;
}

.summary {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.875rem;
}

.clear {
  flex-shrink: 0;
  margin-left: auto;
}

/* The sheet comes up from the bottom, as wide as the app's column. */
.filter-sheet {
  width: 100%;
  max-width: var(--column);
  max-height: 85dvh;
  margin: auto auto 0;
  padding: 0;
  border: 0;
  border-radius: 20px 20px 0 0;
  background: var(--surface);
  color: var(--text);
  animation: sheet-up 0.22s ease-out;
}

.filter-sheet::backdrop {
  background: rgb(31 45 36 / 0.35);
}

@keyframes sheet-up {
  from {
    transform: translateY(100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .filter-sheet {
    animation: none;
  }
}

.sheet-body {
  padding: 8px var(--gutter) calc(16px + var(--safe-bottom));
}

.sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.sheet-head h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.375rem;
  font-weight: 600;
}

.sheet-group {
  margin: 14px 0 8px;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-2);
}

.sheet-choices {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.sheet-hint {
  margin: 16px 0 0;
  font-size: 0.875rem;
}

.sheet-actions {
  display: flex;
  gap: 8px;
  margin-top: 16px;
}

.sheet-actions .btn {
  flex: 1;
}

.swatch {
  width: 12px;
  height: 12px;
  border-radius: 50%;
}

.choice[aria-pressed='true'] .swatch.folder {
  box-shadow:
    inset 0 0 0 1px var(--edge, transparent),
    0 0 0 2px #fff;
}

.choice[aria-pressed='true'] .swatch {
  box-shadow: 0 0 0 2px #fff;
}

.swatch.folder {
  border-radius: 3px;
  box-shadow: inset 0 0 0 1px var(--edge, transparent);
}

.state {
  display: grid;
  justify-items: center;
  gap: 12px;
  margin: 32px var(--gutter);
  text-align: center;
}

.day-head {
  /* Stays at the top while its day scrolls by, so a long day still says which one it is. */
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 20px var(--gutter) 6px;
  background: var(--bg);
  font-size: 1rem;
  font-weight: 700;
}

.day-head a {
  color: inherit;
  text-decoration: none;
}

.day-head.today a {
  color: var(--primary);
}

/* Days already gone stay readable but step back, so what is left of the week stands out. */
.day.past .day-head a,
.day.past .sheet,
.day.past .nothing {
  opacity: 0.5;
}

.nothing {
  padding: 6px var(--gutter);
  font-size: 0.9375rem;
}
</style>
