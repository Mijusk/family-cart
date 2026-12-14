<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { SUGGESTIONS, TARGET_OPTIONS, type Habit, type HabitSuggestion } from '@/lib/habits'
import { useHabitsStore } from '@/stores/habits'
import { useToastStore } from '@/stores/toast'
import { friendlyError } from '@/utils/errors'
import AppIcon from './AppIcon.vue'

// The sheet to add a habit (the ten suggestions or one's own) or change one: its name, emoji and
// whether it is a «propósito» of some days. Changing one also leaves it aside or deletes it.
// A modal <dialog> from the bottom, like the calendar's filters. Docs: docs/habitos.md.

const habits = useHabitsStore()
const toast = useToastStore()
const dialog = ref<HTMLDialogElement | null>(null)

const EMOJIS = ['⭐', '📖', '🚶', '🏃', '💧', '🤸', '🌬️', '🧘', '🛏️', '🍎', '🥗', '🙏', '✍️', '🎸', '🗣️', '🧹', '💊', '🍬', '📵', '💰', '🦷', '🌱']

const editing = ref<Habit | null>(null)
const title = ref('')
const emoji = ref('⭐')
const kind = ref<'habit' | 'goal'>('habit')
const days = ref<number>(30)
const saving = ref(false)
const confirmDelete = ref(false)

const isNew = computed(() => !editing.value)
const canSave = computed(() => title.value.trim().length > 0 && (kind.value === 'habit' || (days.value >= 1 && days.value <= 366)))
const otherDays = computed(() => !(TARGET_OPTIONS as readonly number[]).includes(days.value))

function fill(s: HabitSuggestion) {
  title.value = s.title
  emoji.value = s.emoji
  kind.value = s.targetDays ? 'goal' : 'habit'
  days.value = s.targetDays ?? 30
}

async function open(from?: Habit | HabitSuggestion) {
  editing.value = from && 'id' in from ? from : null
  confirmDelete.value = false
  fill(from ?? { title: '', emoji: '⭐', targetDays: null })
  dialog.value?.showModal()
  await nextTick()
  if (!from) dialog.value?.querySelector<HTMLInputElement>('#habit-title')?.focus()
}

function close() {
  dialog.value?.close()
}

defineExpose({ open })

async function run(work: () => Promise<unknown>, done?: string) {
  saving.value = true
  try {
    await work()
    close()
    if (done) toast.show(done)
  } catch (e) {
    toast.error(friendlyError(e))
  } finally {
    saving.value = false
  }
}

function save() {
  if (!canSave.value || saving.value) return
  const h = { title: title.value, emoji: emoji.value, targetDays: kind.value === 'goal' ? days.value : null }
  const current = editing.value
  void run(() => (current ? habits.update(current.id, h) : habits.add(h)), current ? undefined : `Apuntado: ${h.emoji} ${h.title.trim()}`)
}

function leave() {
  const h = editing.value
  if (h) void run(() => habits.setArchived(h.id, true), `${h.title} queda aparte`)
}

function remove() {
  const h = editing.value
  if (!h) return
  if (!confirmDelete.value) {
    confirmDelete.value = true
    return
  }
  void run(() => habits.remove(h.id), `${h.title} borrado`)
}
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="habit-sheet" aria-labelledby="habit-sheet-title" @click.self="close">
      <form class="sheet-body" @submit.prevent="save">
        <div class="sheet-head">
          <h2 id="habit-sheet-title">{{ isNew ? 'Nuevo hábito' : 'Cambiar hábito' }}</h2>
          <button type="button" class="icon-btn" aria-label="Cerrar" @click="close"><AppIcon name="close" /></button>
        </div>

        <template v-if="isNew">
          <p class="sheet-group">Ideas para empezar</p>
          <div class="ideas">
            <button
              v-for="s in SUGGESTIONS"
              :key="s.title"
              type="button"
              class="idea"
              :aria-pressed="title === s.title"
              @click="fill(s)"
            >
              <span class="idea-emoji" aria-hidden="true">{{ s.emoji }}</span>
              <span>{{ s.title }}<span v-if="s.targetDays" class="muted"> · {{ s.targetDays }} días</span></span>
            </button>
          </div>
          <p class="sheet-group">O escribe el tuyo</p>
        </template>

        <label class="label">
          Qué te propones
          <input id="habit-title" v-model="title" class="field" maxlength="60" placeholder="Ej.: Leer 15 minutos" autocomplete="off" />
        </label>

        <p class="sheet-group">Icono</p>
        <div class="emojis" role="radiogroup" aria-label="Icono">
          <button
            v-for="e in EMOJIS"
            :key="e"
            type="button"
            role="radio"
            class="emoji"
            :aria-checked="emoji === e"
            @click="emoji = e"
          >
            {{ e }}
          </button>
        </div>

        <p class="sheet-group">¿Hasta cuándo?</p>
        <div class="choices" role="radiogroup" aria-label="Tipo">
          <button type="button" role="radio" class="choice" :aria-checked="kind === 'habit'" @click="kind = 'habit'">Siempre (hábito)</button>
          <button type="button" role="radio" class="choice" :aria-checked="kind === 'goal'" @click="kind = 'goal'">Unos días (propósito)</button>
        </div>
        <div v-if="kind === 'goal'" class="choices goal-days" role="radiogroup" aria-label="Días">
          <button v-for="n in TARGET_OPTIONS" :key="n" type="button" role="radio" class="choice" :aria-checked="days === n" @click="days = n">
            {{ n }} días
          </button>
          <label class="other" :class="{ on: otherDays }">
            <input v-model.number="days" type="number" min="1" max="366" inputmode="numeric" class="field" aria-label="Otro número de días" />
            días
          </label>
        </div>
        <p class="muted small hint">
          {{ kind === 'habit' ? 'Lo marcas cada día que lo hagas, sin fecha de fin.' : `Empieza ${isNew ? 'hoy' : 'el día que lo apuntaste'} y dura ${days || '…'} días.` }}
        </p>

        <button type="submit" class="btn btn-primary btn-block" :disabled="!canSave || saving">
          {{ isNew ? 'Apuntar' : 'Guardar' }}
        </button>

        <div v-if="!isNew" class="danger">
          <button type="button" class="btn btn-ghost" :disabled="saving" @click="leave">Dejarlo</button>
          <button type="button" class="btn btn-ghost delete" :disabled="saving" @click="remove">
            {{ confirmDelete ? 'Sí, borrar con sus días' : 'Borrar' }}
          </button>
        </div>
        <p v-if="!isNew" class="muted small hint">«Dejarlo» lo quita de cada día pero lo guarda en los resúmenes de los meses que lo llevaste.</p>
      </form>
    </dialog>
  </Teleport>
</template>

<style scoped>
.habit-sheet {
  width: 100%;
  max-width: var(--column);
  max-height: 90dvh;
  margin: auto auto 0;
  padding: 0;
  border: 0;
  border-radius: 20px 20px 0 0;
  background: var(--surface);
  color: var(--text);
  animation: sheet-up 0.22s ease-out;
}

.habit-sheet::backdrop {
  background: rgb(31 45 36 / 0.35);
}

@keyframes sheet-up {
  from {
    transform: translateY(100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .habit-sheet {
    animation: none;
  }
}

.sheet-body {
  display: grid;
  gap: 4px;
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

.ideas {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.idea {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 52px;
  padding: 8px 10px;
  border-radius: 12px;
  border: 1.5px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.25;
  text-align: left;
}

.idea[aria-pressed='true'] {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.idea-emoji {
  font-size: 1.375rem;
}

.emojis {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.emoji {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  border: 1.5px solid var(--line);
  background: var(--surface);
  font-size: 1.375rem;
}

.emoji[aria-checked='true'] {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.goal-days {
  margin-top: 8px;
}

.other {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  color: var(--text-2);
}

.other .field {
  width: 76px;
  min-height: 40px;
  padding: 6px 10px;
}

.other.on .field {
  border-color: var(--primary);
}

.hint {
  margin: 8px 0 12px;
}

.small {
  font-size: 0.875rem;
}

.danger {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 12px;
}

.delete {
  color: var(--late);
}
</style>
