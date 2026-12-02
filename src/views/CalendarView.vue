<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import CalendarTabs from '@/components/CalendarTabs.vue'
import DaySheet from '@/components/DaySheet.vue'
import FilterButton from '@/components/FilterButton.vue'
import GroupSwitcher from '@/components/GroupSwitcher.vue'
import PeopleFilter from '@/components/PeopleFilter.vue'
import { useSwipe } from '@/composables/swipe'
import { useCalendarStore } from '@/stores/calendar'
import { useGroupStore } from '@/stores/group'
import { addDays, isIsoDate, longDay, relativeDay, today } from '@/utils/days'

// "Hoy": what the group has on one day, as a time scale like each day of Semana, a column per
// person. ?dia=YYYY-MM-DD moves to another day; ?personas=… shows only some people (as in Semana).

const groupStore = useGroupStore()
const calendar = useCalendarStore()
const route = useRoute()
const router = useRouter()

const day = computed(() => (isIsoDate(route.query.dia) ? route.query.dia : today()))
const isToday = computed(() => day.value === today())

function moveDay(n: number) {
  return router.replace({ query: { ...route.query, dia: addDays(day.value, n) } })
}

const swipeArea = ref<HTMLElement | null>(null)
const slide = useSwipe(swipeArea, moveDay)

function backToToday() {
  const { dia: _, ...rest } = route.query
  void router.replace({ query: rest })
}

/** The people picked, kept in the URL as a comma-separated list; none means everyone. */
const people = computed({
  get: () => new Set(typeof route.query.personas === 'string' && route.query.personas ? route.query.personas.split(',') : []),
  set: (ids: Set<string>) => {
    const { personas: _, ...rest } = route.query
    void router.replace({ query: ids.size ? { ...rest, personas: [...ids].join(',') } : rest })
  },
})

watch(
  () => [groupStore.group.id, day.value] as const,
  ([id, shown], before) => {
    // Another group: its people are others.
    if (before && id !== before[0] && route.query.personas) people.value = new Set()
    calendar.ensureLoaded(id, shown).catch(() => {})
  },
  { immediate: true },
)

/** The people filter, behind the family button. */
const filtersOpen = ref(false)

const memberPeople = computed(() => new Set(groupStore.activeMembers.map((m) => m.personId)))
const shownPeople = computed(() => (people.value.size ? people.value : memberPeople.value))

/** A column per person on view, in the family's order. */
const sheetPeople = computed(() =>
  groupStore.activeMembers
    .filter((m) => shownPeople.value.has(m.personId))
    .map((m) => ({ id: m.personId, name: groupStore.isMe(m.id) ? 'Tú' : m.name, color: m.color })),
)

/** What the group's active members have that day, on one time scale as in Semana. */
const items = computed(() =>
  calendar
    .occurrencesOn(day.value)
    // A «Recordatorio» shows on its own day only (one at 23:50 doesn't run into the next).
    .filter((o) => calendar.peopleOf(o).some((id) => shownPeople.value.has(id)) && (!o.reminderOnly || o.date === day.value)),
)
const timed = computed(() => items.value.filter((o) => !o.reminderOnly))
const reminders = computed(() => items.value.filter((o) => o.reminderOnly))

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
        <FilterButton v-model:open="filtersOpen" :active="people.size > 0" />
      </div>
    </header>

    <CalendarTabs />

    <nav class="day-nav" aria-label="Cambiar de día">
      <button type="button" class="icon-btn" aria-label="Día anterior" @click="slide(-1)">
        <AppIcon name="prev" />
      </button>
      <span class="day-label">
        <strong>{{ relativeDay(day) }}</strong>
        <span v-if="relativeDay(day) !== longDay(day)" class="muted">{{ longDay(day) }}</span>
      </span>
      <button type="button" class="icon-btn" aria-label="Día siguiente" @click="slide(1)">
        <AppIcon name="next" />
      </button>
    </nav>
    <p v-if="!isToday" class="to-today">
      <button type="button" class="link" @click="backToToday">Volver a hoy</button>
    </p>

    <PeopleFilter v-if="filtersOpen" v-model="people" />

    <p v-if="calendar.status === 'loading'" class="state muted">Cargando…</p>
    <div v-else-if="calendar.status === 'error'" class="state">
      <p class="muted">No se pudo cargar el calendario.</p>
      <button type="button" class="btn btn-ghost" @click="calendar.load(groupStore.group.id).catch(() => {})">Reintentar</button>
    </div>

    <div v-else ref="swipeArea" class="appear">
      <p v-if="!items.length" class="state muted">{{ !people.size ? 'Nadie tiene nada este día.' : people.size === 1 ? 'No tiene nada este día.' : 'No tienen nada este día.' }}</p>
      <DaySheet
        v-else
        class="day-sheet"
        :day="day"
        :items="timed"
        :reminders="reminders"
        :owner-name="ownerName"
        :people="sheetPeople"
        :people-of="calendar.peopleOf"
      />
    </div>

    <div class="dock">
      <RouterLink :to="{ name: 'event-new', query: { dia: day } }" class="btn btn-primary btn-block">
        <AppIcon name="plus" />
        Nuevo evento
      </RouterLink>
    </div>
  </div>
</template>

<style scoped>
.day-nav {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 calc(var(--gutter) - 8px);
}

.day-label {
  flex: 1;
  display: grid;
  text-align: center;
  line-height: 1.25;
}

.day-label strong {
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 600;
}

.day-label .muted {
  font-size: 0.875rem;
}

.to-today {
  text-align: center;
}

.link {
  min-height: 40px;
  padding: 0 12px;
  color: var(--primary);
  font-weight: 600;
  font-size: 0.9375rem;
}

.state {
  display: grid;
  justify-items: center;
  gap: 12px;
  margin: 32px var(--gutter);
  text-align: center;
}

.day-sheet {
  margin-top: 12px;
}
</style>
