<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import HabitSheet from '@/components/HabitSheet.vue'
import { SUGGESTIONS, habitStreak, isActive, isFinished, monthSummary, progressText, type Habit } from '@/lib/habits'
import { useGroupStore } from '@/stores/group'
import { useHabitsStore } from '@/stores/habits'
import { useToastStore } from '@/stores/toast'
import { WEEKDAY_INITIALS, addDays, addMonths, dayOfMonth, longDay, monthLabel, today, weekday } from '@/utils/days'
import { friendlyError } from '@/utils/errors'

// Hábitos y propósitos, in the menu: each day's habits to tick (today, or yesterday if forgotten),
// the last week at a glance, finished «propósitos» and those left aside. In the first days of a
// month, the way to last month's summary. Docs: docs/habitos.md.

const groupStore = useGroupStore()
const habits = useHabitsStore()
const toast = useToastStore()
const sheet = ref<InstanceType<typeof HabitSheet> | null>(null)

watch(
  () => groupStore.me?.id,
  (id) => {
    if (id) void habits.load()
  },
  { immediate: true },
)

const now = computed(() => today())
const active = computed(() => habits.sorted.filter((h) => isActive(h, now.value)))
const finished = computed(() => habits.sorted.filter((h) => isFinished(h, now.value)))
const leftAside = computed(() => habits.sorted.filter((h) => h.archivedOn))
const showAside = ref(false)

/** The last seven days, oldest first. */
const week = computed(() => Array.from({ length: 7 }, (_, i) => addDays(now.value, i - 6)))
const yesterday = computed(() => addDays(now.value, -1))

const doneToday = computed(() => active.value.filter((h) => habits.isChecked(h.id, now.value)).length)

/** Last month's summary, offered during the first week of the month. */
const lastMonth = computed(() => addMonths(now.value, -1))
const showLastMonth = computed(
  () => dayOfMonth(now.value) <= 7 && monthSummary(habits.habits, habits.checks, lastMonth.value, now.value).habits.length > 0,
)

function streakText(h: Habit): string {
  const s = habitStreak(habits.checks[h.id] ?? [], now.value)
  const parts = [progressText(h, now.value), s.current ? `🔥 ${s.current} ${s.current === 1 ? 'día' : 'días'} seguidos` : 'Hoy puedes empezar la racha']
  return parts.filter(Boolean).join(' · ')
}

function finishedText(h: Habit): string {
  const done = (habits.checks[h.id] ?? []).length
  return `${done} de ${h.targetDays} días cumplidos`
}

function canTick(h: Habit, day: string): boolean {
  return (day === now.value || day === yesterday.value) && day >= h.startDay
}

async function tick(h: Habit, day: string) {
  if (!canTick(h, day)) return
  try {
    await habits.toggle(h.id, day)
  } catch (e) {
    toast.error(friendlyError(e))
  }
}

async function bringBack(h: Habit) {
  try {
    await habits.setArchived(h.id, false)
  } catch (e) {
    toast.error(friendlyError(e))
  }
}

function dayLabel(h: Habit, day: string): string {
  const done = habits.isChecked(h.id, day)
  return `${longDay(day)}: ${done ? 'hecho' : 'sin hacer'}${canTick(h, day) ? (done ? ', toca para desmarcar' : ', toca para marcar') : ''}`
}
</script>

<template>
  <div class="page">
    <header class="page-header">
      <p class="eyebrow">Hábitos</p>
      <h1 class="display-title">Hábitos y propósitos</h1>
      <p class="muted">Lo que te propones hacer cada día. Márcalo cuando lo hagas y a final de mes ves cómo te ha ido.</p>
    </header>

    <p v-if="habits.status === 'loading' || habits.status === 'idle'" class="empty muted" aria-busy="true">Cargando…</p>
    <div v-else-if="habits.status === 'error'" class="empty" role="alert">
      <p class="muted">No se han podido cargar tus hábitos.</p>
      <button type="button" class="btn btn-ghost" @click="habits.load()">Reintentar</button>
    </div>

    <template v-else>
      <RouterLink v-if="showLastMonth" :to="{ name: 'habits-summary', query: { mes: lastMonth.slice(0, 7) } }" class="month-card">
        <span class="month-emoji" aria-hidden="true">📊</span>
        <span class="month-text">
          <strong>Ya está tu resumen de {{ monthLabel(lastMonth).toLowerCase() }}</strong>
          <span class="muted">Mira cómo te ha ido y compártelo con la familia.</span>
        </span>
        <AppIcon name="next" />
      </RouterLink>

      <!-- Nothing yet: the ideas right here. -->
      <section v-if="!habits.habits.length" class="start">
        <h2 class="section-title"><span>Empieza con uno</span></h2>
        <div class="ideas">
          <button v-for="s in SUGGESTIONS" :key="s.title" type="button" class="idea" @click="sheet?.open(s)">
            <span class="idea-emoji" aria-hidden="true">{{ s.emoji }}</span>
            <span>{{ s.title }}<span v-if="s.targetDays" class="muted"> · {{ s.targetDays }} días</span></span>
          </button>
        </div>
      </section>

      <template v-if="active.length">
        <h2 class="section-title">
          <span>Hoy · {{ doneToday }} de {{ active.length }}</span>
          <RouterLink :to="{ name: 'habits-summary' }" class="summary-link">Resumen del mes</RouterLink>
        </h2>
        <ul class="habits">
          <li v-for="h in active" :key="h.id" class="habit" :class="{ done: habits.isChecked(h.id, now) }">
            <div class="habit-top">
              <button type="button" class="habit-name" :aria-label="`Cambiar ${h.title}`" @click="sheet?.open(h)">
                <span class="habit-emoji" aria-hidden="true">{{ h.emoji }}</span>
                <span class="habit-text">
                  <span class="habit-title">{{ h.title }}</span>
                  <span class="muted small">{{ streakText(h) }}</span>
                </span>
              </button>
              <button
                type="button"
                class="tick"
                :aria-pressed="habits.isChecked(h.id, now)"
                :aria-label="`${h.title}: ${habits.isChecked(h.id, now) ? 'hecho hoy, toca para desmarcar' : 'marcar como hecho hoy'}`"
                @click="tick(h, now)"
              >
                <AppIcon name="check" :size="26" />
              </button>
            </div>
            <ol class="week" aria-label="Los últimos siete días">
              <li v-for="d in week" :key="d">
                <button
                  type="button"
                  class="day"
                  :class="{ on: habits.isChecked(h.id, d), today: d === now, before: d < h.startDay }"
                  :disabled="!canTick(h, d)"
                  :aria-label="dayLabel(h, d)"
                  @click="tick(h, d)"
                >
                  <span class="dot"><AppIcon v-if="habits.isChecked(h.id, d)" name="check" :size="12" /></span>
                  <span class="initial" aria-hidden="true">{{ WEEKDAY_INITIALS[weekday(d) - 1] }}</span>
                </button>
              </li>
            </ol>
          </li>
        </ul>
        <p class="muted small hint">¿Se te olvidó ayer? Toca su día para marcarlo.</p>
      </template>

      <template v-if="finished.length">
        <h2 class="section-title"><span>Propósitos terminados</span></h2>
        <ul class="rows plain">
          <li v-for="h in finished" :key="h.id" class="row">
            <span class="habit-emoji" aria-hidden="true">{{ h.emoji }}</span>
            <span class="habit-text">
              <span class="habit-title">{{ h.title }}</span>
              <span class="muted small">{{ finishedText(h) }}</span>
            </span>
            <button type="button" class="icon-btn" :aria-label="`Cambiar ${h.title}`" @click="sheet?.open(h)"><AppIcon name="edit" :size="18" /></button>
          </li>
        </ul>
      </template>

      <template v-if="leftAside.length">
        <h2 class="section-title">
          <button type="button" class="aside-toggle" :aria-expanded="showAside" @click="showAside = !showAside">
            Dejados ({{ leftAside.length }}) <AppIcon name="chevron" :size="16" :class="{ flip: showAside }" />
          </button>
        </h2>
        <ul v-if="showAside" class="rows plain">
          <li v-for="h in leftAside" :key="h.id" class="row">
            <span class="habit-emoji" aria-hidden="true">{{ h.emoji }}</span>
            <span class="habit-text">
              <span class="habit-title">{{ h.title }}</span>
            </span>
            <button type="button" class="btn btn-ghost small-btn" @click="bringBack(h)">Retomar</button>
          </li>
        </ul>
      </template>

      <p v-if="habits.habits.length && !active.length" class="empty muted">Ahora mismo no llevas ninguno. Apunta uno nuevo cuando quieras.</p>
    </template>

    <div class="dock">
      <div>
        <button type="button" class="btn btn-primary btn-block" @click="sheet?.open()"><AppIcon name="plus" :size="20" /> Nuevo hábito</button>
      </div>
    </div>

    <HabitSheet ref="sheet" />
  </div>
</template>

<style scoped>
.empty {
  padding: 24px var(--gutter);
  text-align: center;
}

.small {
  font-size: 0.875rem;
}

.hint {
  margin: 10px var(--gutter) 0;
}

.month-card {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0 var(--gutter);
  padding: 14px 16px;
  border-radius: 16px;
  background: var(--qty-soft);
  color: var(--text);
  text-decoration: none;
}

.month-emoji {
  font-size: 1.75rem;
}

.month-text {
  display: grid;
  gap: 2px;
  flex: 1;
  font-size: 0.9375rem;
}

.ideas {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 0 var(--gutter);
}

.idea {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 56px;
  padding: 8px 10px;
  border-radius: 14px;
  border: 1.5px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.25;
  text-align: left;
}

.idea-emoji {
  font-size: 1.5rem;
}

.summary-link {
  color: var(--primary);
  text-decoration: none;
  text-transform: none;
  letter-spacing: 0;
  font-size: 0.875rem;
}

.habits {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0 var(--gutter);
  list-style: none;
}

.habit {
  display: grid;
  gap: 10px;
  padding: 12px;
  border-radius: 16px;
  border: 1.5px solid var(--line);
  background: var(--surface);
  transition:
    background-color 0.2s,
    border-color 0.2s;
}

.habit.done {
  border-color: color-mix(in srgb, var(--primary) 40%, var(--line));
  background: color-mix(in srgb, var(--primary-soft) 60%, var(--surface));
}

.habit-top {
  display: flex;
  align-items: center;
  gap: 10px;
}

.habit-name {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
  min-width: 0;
  padding: 0;
  color: var(--text);
  text-align: left;
}

.habit-emoji {
  flex-shrink: 0;
  font-size: 1.75rem;
  line-height: 1;
}

.habit-text {
  display: grid;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.habit-title {
  font-weight: 700;
  overflow-wrap: anywhere;
}

.tick {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 52px;
  height: 52px;
  border-radius: 999px;
  border: 2px solid var(--line);
  background: var(--surface);
  color: var(--line);
  transition:
    background-color 0.15s,
    transform 0.1s;
}

.tick:active {
  transform: scale(0.94);
}

.tick[aria-pressed='true'] {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.week {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
}

.day {
  display: grid;
  justify-items: center;
  gap: 2px;
  width: 100%;
  padding: 2px 0;
  color: var(--text-2);
}

.day:disabled {
  cursor: default;
}

.dot {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 999px;
  border: 1.5px solid var(--line);
  color: #fff;
}

.day.on .dot {
  border-color: var(--primary);
  background: var(--primary);
}

.day.today .dot {
  border-style: dashed;
  border-color: var(--primary);
}

.day.today.on .dot {
  border-style: solid;
}

.day.before .dot {
  opacity: 0.35;
}

.initial {
  font-size: 0.6875rem;
  font-weight: 700;
}

.day.today .initial {
  color: var(--primary);
}

.rows.plain .row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px var(--gutter);
}

.aside-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
}

.flip {
  transform: rotate(180deg);
}

.small-btn {
  min-height: 40px;
  padding: 0 14px;
  font-size: 0.875rem;
}
</style>
