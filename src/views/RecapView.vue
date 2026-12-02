<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import PersonAvatar from '@/components/PersonAvatar.vue'
import { changeText, closing, daysChangeText, tasksText, type MonthRecap } from '@/lib/monthRecap'
import { shareRecap } from '@/lib/recapImage'
import { daysText } from '@/lib/streak'
import { goBack } from '@/router/back'
import { useGroupStore } from '@/stores/group'
import { useRecapStore } from '@/stores/recap'
import { WEEKDAY_INITIALS, dayOfMonth, weekday } from '@/utils/days'

// The month's summary, like a story (docs/resumen.md): full-screen slides that move on by
// themselves, with bars on top. Tap the right side for the next one and the left for the one
// before, or swipe; holding the finger down pauses it, and swiping down closes it.

const SLIDE_MS = 6000
/** The big numbers count up in this long when their slide comes in. */
const COUNT_MS = 900

const route = useRoute()
const groupStore = useGroupStore()
const recapStore = useRecapStore()

const month = computed(() => {
  const m = route.params.mes
  return typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? `${m}-01` : recapStore.lastMonth()
})

const recap = ref<MonthRecap | null>(null)
const failed = ref(false)

async function load() {
  failed.value = false
  try {
    recap.value = await recapStore.load(month.value)
    recapStore.markSeen(month.value)
  } catch (e) {
    console.error('recap', e)
    failed.value = true
  }
}
watch(month, load, { immediate: true })

type Kind = 'intro' | 'tasks' | 'stretch' | 'family' | 'end'

const slides = computed<Kind[]>(() => {
  const r = recap.value
  if (!r) return []
  const list: Kind[] = ['intro']
  if (groupStore.group.tasksEnabled) list.push('tasks')
  list.push('stretch')
  if (r.family.length && !r.family.every((f) => !f.tasks && !f.stretchDays)) list.push('family')
  list.push('end')
  return list
})

const index = ref(0)
const progress = ref(0)
const held = ref(false)
const kind = computed(() => slides.value[index.value] ?? 'intro')
const last = computed(() => index.value === slides.value.length - 1)

function go(to: number) {
  if (to < 0 || to >= slides.value.length) return
  index.value = to
  progress.value = 0
}

const next = () => (last.value ? (progress.value = 1) : go(index.value + 1))
const prev = () => (index.value === 0 ? (progress.value = 0) : go(index.value - 1))

// The clock: only while the slide is on screen, not held and the app in front.
let frame = 0
let lastTime = 0
function tick(time: number) {
  const dt = lastTime ? time - lastTime : 0
  lastTime = time
  if (recap.value && !held.value && document.visibilityState === 'visible' && progress.value < 1) {
    progress.value = Math.min(1, progress.value + dt / SLIDE_MS)
    if (progress.value >= 1 && !last.value) go(index.value + 1)
  }
  frame = requestAnimationFrame(tick)
}

/** A number counting up from 0 as its slide comes in. */
function counted(n: number): number {
  const t = Math.min(1, (progress.value * SLIDE_MS) / COUNT_MS)
  return Math.round(n * (1 - (1 - t) ** 3))
}

// ── Touch: tap, hold, swipe ─────────────────────────────────

let start: { x: number; y: number; time: number } | null = null

function onDown(e: PointerEvent) {
  if ((e.target as HTMLElement).closest('button, a')) return
  start = { x: e.clientX, y: e.clientY, time: e.timeStamp }
  held.value = true
}

function onUp(e: PointerEvent) {
  held.value = false
  if (!start) return
  const dx = e.clientX - start.x
  const dy = e.clientY - start.y
  const quick = e.timeStamp - start.time < 300
  const width = (e.currentTarget as HTMLElement).clientWidth
  const x = e.clientX - (e.currentTarget as HTMLElement).getBoundingClientRect().left
  start = null
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) return dx < 0 ? next() : prev()
  if (dy > 90 && dy > Math.abs(dx)) return close()
  if (quick && Math.abs(dx) < 12 && Math.abs(dy) < 12) return x < width * 0.3 ? prev() : next()
}

function onCancel() {
  held.value = false
  start = null
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowRight' || e.key === ' ') next()
  else if (e.key === 'ArrowLeft') prev()
  else if (e.key === 'Escape') close()
  else return
  e.preventDefault()
}

function close() {
  goBack()
}

onMounted(() => {
  frame = requestAnimationFrame(tick)
  document.addEventListener('keydown', onKey)
})
onUnmounted(() => {
  cancelAnimationFrame(frame)
  document.removeEventListener('keydown', onKey)
})

// ── Texts ───────────────────────────────────────────────────

const end = computed(() => (recap.value ? closing(recap.value) : null))

const taskChange = computed(() => {
  const r = recap.value
  return r ? changeText(r.tasks.done, r.tasks.prevDone, r.prevMonthName) : null
})

const stretchChange = computed(() => {
  const r = recap.value
  return r ? daysChangeText(r.stretch.days, r.stretch.prevDays, r.prevMonthName) : null
})

/** Blank cells before the 1st, so it falls under its weekday. */
const leading = computed(() => (recap.value ? weekday(recap.value.month) - 1 : 0))

const familyTitle = computed(() => {
  const top = recap.value?.family[0]
  if (!top || !groupStore.group.tasksEnabled || !top.tasks) return 'En familia'
  const tie = recap.value!.family[1]?.tasks === top.tasks
  if (tie) return 'Tareas muy repartidas'
  return top.me ? '¡Has sido quien más tareas ha hecho!' : `${top.name} ha hecho más tareas que nadie`
})

const familyMax = computed(() => Math.max(1, ...(recap.value?.family.map((f) => f.tasks) ?? [])))

// ── Sharing ─────────────────────────────────────────────────

const sharing = ref(false)
const shareNote = ref('')

async function share() {
  if (!recap.value || sharing.value) return
  sharing.value = true
  shareNote.value = ''
  held.value = true
  try {
    const how = await shareRecap(recap.value, groupStore.group.tasksEnabled)
    if (how === 'downloaded') shareNote.value = 'Imagen guardada en tu dispositivo.'
  } catch (e) {
    console.error('recap share', e)
    shareNote.value = 'No se ha podido compartir. Inténtalo otra vez.'
  } finally {
    sharing.value = false
    held.value = false
  }
}
</script>

<template>
  <div class="story" :class="`theme-${kind}`" role="region" :aria-label="recap ? `Resumen de ${recap.monthName}` : 'Resumen del mes'">
    <div
      class="stage"
      @pointerdown="onDown"
      @pointerup="onUp"
      @pointercancel="onCancel"
      @pointerleave="onCancel"
      @contextmenu.prevent
    >
      <div class="top">
        <div class="bars" aria-hidden="true">
          <span v-for="(s, i) in slides" :key="s" class="bar">
            <span class="fill" :style="{ width: `${i < index ? 100 : i === index ? progress * 100 : 0}%` }" />
          </span>
        </div>
        <div class="top-row">
          <span class="brand">Resumen de {{ recap?.monthName ?? 'tu mes' }}</span>
          <button type="button" class="close" aria-label="Cerrar el resumen" @click="close">
            <AppIcon name="close" :size="22" />
          </button>
        </div>
      </div>

      <p v-if="failed" class="center" role="alert">
        <span>No se ha podido cargar el resumen.</span>
        <button type="button" class="pill" @click="load">Reintentar</button>
      </p>
      <p v-else-if="!recap" class="center" aria-busy="true">Preparando tu resumen…</p>

      <Transition v-else name="slide" mode="out-in">
        <section v-if="kind === 'intro'" key="intro" class="slide">
          <p class="eyebrow">Family App</p>
          <h1 class="huge">Tu<br />{{ recap.monthName }}</h1>
          <p class="lead">Tus tareas y tus estiramientos del mes, en un momento.</p>
          <p class="hint"><AppIcon name="next" :size="16" /> Toca para pasar</p>
        </section>

        <section v-else-if="kind === 'tasks'" key="tasks" class="slide">
          <p class="eyebrow"><AppIcon name="tasks" :size="18" /> Tareas</p>
          <template v-if="recap.tasks.done">
            <p class="number">{{ counted(recap.tasks.done) }}</p>
            <p class="lead">{{ recap.tasks.done === 1 ? 'tarea hecha' : 'tareas hechas' }} en {{ recap.monthName }}</p>
            <p v-if="taskChange" class="chip">{{ taskChange }}</p>
            <p v-if="recap.tasks.withDue" class="detail">
              <strong>{{ recap.tasks.onTime }} de {{ recap.tasks.withDue }}</strong> con fecha, hechas a tiempo.
            </p>
          </template>
          <template v-else>
            <p class="number">0</p>
            <p class="lead">Este mes no has marcado tareas.</p>
            <p class="detail">Apunta algo pequeño para esta semana y táchalo: sienta genial.</p>
          </template>
        </section>

        <section v-else-if="kind === 'stretch'" key="stretch" class="slide">
          <p class="eyebrow"><AppIcon name="stretch" :size="18" /> Estiramientos</p>
          <p class="number">{{ counted(recap.stretch.days) }}</p>
          <p class="lead">{{ recap.stretch.days === 1 ? 'día estirando' : 'días estirando' }}</p>
          <p v-if="stretchChange" class="chip">{{ stretchChange }}</p>
          <ol class="month" :aria-label="`Días de ${recap.monthName}`">
            <li v-for="w in WEEKDAY_INITIALS" :key="w" class="wd" aria-hidden="true">{{ w }}</li>
            <li v-for="n in leading" :key="`b${n}`" aria-hidden="true" />
            <li
              v-for="d in recap.stretch.calendar"
              :key="d.day"
              class="d"
              :class="d.state"
              :aria-label="`${dayOfMonth(d.day)}: ${d.state === 'done' ? 'estiraste' : d.state === 'wildcard' ? 'comodín' : 'sin estirar'}`"
            >
              <AppIcon v-if="d.state === 'wildcard'" name="shield" :size="12" />
              <template v-else>{{ dayOfMonth(d.day) }}</template>
            </li>
          </ol>
          <div class="stats">
            <span><AppIcon name="flame" :size="20" /> Mejor racha: <strong>{{ daysText(recap.stretch.best) }}</strong></span>
            <span v-if="recap.stretch.wildcards"><AppIcon name="shield" :size="18" /> Comodines: <strong>{{ recap.stretch.wildcards }}</strong></span>
          </div>
        </section>

        <section v-else-if="kind === 'family'" key="family" class="slide">
          <p class="eyebrow"><AppIcon name="group" :size="18" /> {{ groupStore.group.name }}</p>
          <h2 class="title">{{ familyTitle }}</h2>
          <ul class="family">
            <li v-for="(f, i) in recap.family" :key="f.id" :style="{ animationDelay: `${150 + i * 120}ms` }">
              <PersonAvatar :name="f.name" :color="f.color" :size="40" />
              <span class="f-text">
                <span class="f-name">{{ f.me ? 'Tú' : f.name }}</span>
                <span class="f-detail">
                  <template v-if="groupStore.group.tasksEnabled">{{ tasksText(f.tasks) }} · </template>{{ daysText(f.stretchDays) }} estirando
                </span>
                <span v-if="groupStore.group.tasksEnabled" class="f-bar"><span :style="{ width: `${(f.tasks / familyMax) * 100}%` }" /></span>
              </span>
            </li>
          </ul>
          <p v-if="groupStore.group.tasksEnabled" class="detail small">Cuentan las tareas de las listas compartidas con el grupo.</p>
        </section>

        <section v-else key="end" class="slide">
          <p class="eyebrow">Hasta el mes que viene</p>
          <h2 class="huge">{{ end!.title }}</h2>
          <p class="lead">{{ end!.text }}</p>
          <div class="actions">
            <button type="button" class="pill solid" :disabled="sharing" @click="share">
              <AppIcon name="share" :size="20" /> {{ sharing ? 'Preparando…' : 'Compartir' }}
            </button>
            <button type="button" class="pill" @click="go(0)">Ver otra vez</button>
          </div>
          <p class="detail small" role="status">{{ shareNote }}</p>
        </section>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.story {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  justify-content: center;
  background: #14291e;
  color: #fff;
  transition: background 0.4s;
}

.stage {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: var(--column);
  height: 100%;
  padding: calc(10px + env(safe-area-inset-top, 0px)) var(--gutter) calc(24px + var(--safe-bottom));
  overflow: hidden;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  background: var(--story-bg);
  transition: background 0.4s;
}

.theme-intro {
  --story-bg: linear-gradient(165deg, #3a6b52, #1d3a2b);
}
.theme-tasks {
  --story-bg: linear-gradient(165deg, #8a6216, #553b0a);
}
.theme-stretch {
  --story-bg: linear-gradient(165deg, #b4542a, #6f2d14);
}
.theme-family {
  --story-bg: linear-gradient(165deg, #6b4e71, #3d2c45);
}
.theme-end {
  --story-bg: linear-gradient(165deg, #2e5842, #12261b);
}

.top {
  display: grid;
  gap: 10px;
}

.bars {
  display: flex;
  gap: 4px;
}

.bar {
  flex: 1;
  height: 3px;
  border-radius: 2px;
  background: rgb(255 255 255 / 0.3);
  overflow: hidden;
}

.fill {
  display: block;
  height: 100%;
  background: #fff;
}

.top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.brand {
  font-size: 0.875rem;
  font-weight: 700;
  opacity: 0.85;
}

.close {
  display: grid;
  place-items: center;
  width: var(--tap);
  height: var(--tap);
  margin-right: -12px;
  color: #fff;
}

.center {
  display: grid;
  justify-items: center;
  gap: 14px;
  margin: auto;
  text-align: center;
}

.slide {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 14px;
  flex: 1;
  padding-bottom: 8vh;
}

.slide > * {
  animation: rise 0.6s cubic-bezier(0.22, 1, 0.36, 1) both;
}
.slide > :nth-child(2) {
  animation-delay: 80ms;
}
.slide > :nth-child(3) {
  animation-delay: 160ms;
}
.slide > :nth-child(4) {
  animation-delay: 240ms;
}
.slide > :nth-child(n + 5) {
  animation-delay: 320ms;
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(18px);
  }
}

.slide-enter-active,
.slide-leave-active {
  transition: opacity 0.18s;
}
.slide-enter-from,
.slide-leave-to {
  opacity: 0;
}

.eyebrow {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.875rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #fff;
  opacity: 0.85;
}

.huge {
  font-family: var(--font-display);
  font-weight: 600;
  font-size: clamp(3rem, 15vw, 4.5rem);
  line-height: 1;
  overflow-wrap: anywhere;
}

.title {
  font-family: var(--font-display);
  font-weight: 600;
  font-size: 2rem;
  line-height: 1.1;
}

.number {
  font-family: var(--font-display);
  font-weight: 600;
  font-size: clamp(6rem, 34vw, 9rem);
  line-height: 0.9;
  font-variant-numeric: tabular-nums;
}

.lead {
  font-size: 1.375rem;
  font-weight: 600;
  line-height: 1.3;
}

.chip {
  align-self: flex-start;
  padding: 6px 14px;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.18);
  font-weight: 700;
}

.detail {
  font-size: 1.0625rem;
  opacity: 0.9;
}

.small {
  font-size: 0.875rem;
}

.hint {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 24px;
  font-size: 0.9375rem;
  opacity: 0.75;
}

.month {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.month li {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  max-height: 40px;
  font-size: 0.8125rem;
  font-weight: 700;
}

.month .wd {
  aspect-ratio: auto;
  opacity: 0.7;
}

.month .d {
  border-radius: 50%;
  background: rgb(255 255 255 / 0.12);
  color: rgb(255 255 255 / 0.75);
}

.month .done {
  background: #f2b84b;
  color: #4a2a0c;
}

.month .wildcard {
  border: 2px solid #f2b84b;
  background: transparent;
  color: #f2b84b;
}

.month .future {
  opacity: 0.4;
}

.stats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
}

.stats span {
  display: flex;
  align-items: center;
  gap: 6px;
}

.family {
  display: grid;
  gap: 12px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.family li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 16px;
  background: rgb(255 255 255 / 0.12);
  animation: rise 0.6s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.f-text {
  display: grid;
  gap: 4px;
  flex: 1;
  min-width: 0;
}

.f-name {
  font-weight: 800;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.f-detail {
  font-size: 0.875rem;
  opacity: 0.9;
}

.f-bar {
  height: 6px;
  border-radius: 3px;
  background: rgb(255 255 255 / 0.15);
  overflow: hidden;
}

.f-bar span {
  display: block;
  height: 100%;
  border-radius: 3px;
  background: #f2b84b;
  transition: width 0.8s 0.3s cubic-bezier(0.22, 1, 0.36, 1);
}

.actions {
  display: grid;
  gap: 10px;
  margin-top: 18px;
}

.pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 52px;
  padding: 0 22px;
  border-radius: 999px;
  border: 2px solid rgb(255 255 255 / 0.6);
  color: #fff;
  font-weight: 800;
}

.pill.solid {
  border-color: #fff;
  background: #fff;
  color: #2e5842;
}

.pill:disabled {
  opacity: 0.7;
}

@media (prefers-reduced-motion: reduce) {
  .slide > *,
  .family li {
    animation: none;
  }
}
</style>
