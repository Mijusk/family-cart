<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import { monthSummary, shareText, verdict } from '@/lib/habits'
import { goBack } from '@/router/back'
import { useGroupStore } from '@/stores/group'
import { useHabitsStore } from '@/stores/habits'
import { useToastStore } from '@/stores/toast'
import { addMonths, isIsoDate, monthLabel, startOfMonth, today } from '@/utils/days'
import { firstName } from '@/utils/greeting'

// A month of habits (?mes=2026-11, this month without it): each habit's days ticked against the
// days it was on, the best run, the month's total, and a button to send it to the family's
// WhatsApp. Docs: docs/habitos.md.

const route = useRoute()
const router = useRouter()
const groupStore = useGroupStore()
const habits = useHabitsStore()
const toast = useToastStore()

watch(
  () => groupStore.me?.id,
  (id) => {
    if (id) void habits.load()
  },
  { immediate: true },
)

const thisMonth = computed(() => startOfMonth(today()))
const month = computed(() => {
  const q = `${String(route.query.mes ?? '')}-01`
  return isIsoDate(q) && q <= thisMonth.value ? q : thisMonth.value
})
const summary = computed(() => monthSummary(habits.habits, habits.checks, month.value, today()))
const isThisMonth = computed(() => month.value === thisMonth.value)

function go(n: number) {
  const m = addMonths(month.value, n)
  void router.replace({ query: { ...route.query, mes: m === thisMonth.value ? undefined : m.slice(0, 7) } })
}

const text = computed(() => shareText(summary.value, firstName(groupStore.me?.displayName ?? ''), today()))

async function share() {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text: text.value })
      return
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
    }
  }
  // No share menu (most computers): straight to WhatsApp, where the family's group is picked.
  window.open(`https://wa.me/?text=${encodeURIComponent(text.value)}`, '_blank', 'noopener')
}

async function copy() {
  try {
    await navigator.clipboard.writeText(text.value)
    toast.show('Copiado: pégalo en el grupo')
  } catch {
    toast.error('No se ha podido copiar.')
  }
}
</script>

<template>
  <div class="page">
    <header class="page-header">
      <button type="button" class="back-link" @click="goBack()"><AppIcon name="back" :size="18" /> Volver</button>
      <h1 class="display-title">Tu resumen</h1>
      <div class="month-nav">
        <button type="button" class="icon-btn" aria-label="Mes anterior" @click="go(-1)"><AppIcon name="prev" /></button>
        <span class="month-name">{{ monthLabel(month) }}</span>
        <button type="button" class="icon-btn" aria-label="Mes siguiente" :disabled="isThisMonth" @click="go(1)"><AppIcon name="next" /></button>
      </div>
    </header>

    <p v-if="habits.status === 'loading' || habits.status === 'idle'" class="empty muted" aria-busy="true">Cargando…</p>
    <div v-else-if="habits.status === 'error'" class="empty" role="alert">
      <p class="muted">No se han podido cargar tus hábitos.</p>
      <button type="button" class="btn btn-ghost" @click="habits.load()">Reintentar</button>
    </div>
    <p v-else-if="!summary.habits.length" class="empty muted">Este mes no llevabas ningún hábito.</p>

    <template v-else>
      <section class="total" :aria-label="`En total, ${summary.percent} por ciento`">
        <div class="ring" :style="{ '--p': summary.percent }">
          <span>{{ summary.percent }} %</span>
        </div>
        <div>
          <p class="verdict">{{ verdict(summary.percent) }}</p>
          <p class="muted">{{ summary.done }} de {{ summary.possible }} días cumplidos{{ isThisMonth ? ', hasta hoy' : '' }}.</p>
        </div>
      </section>

      <ul class="habits">
        <li v-for="r in summary.habits" :key="r.habit.id" class="habit">
          <div class="habit-top">
            <span class="habit-emoji" aria-hidden="true">{{ r.habit.emoji }}</span>
            <span class="habit-title">{{ r.habit.title }}</span>
            <span class="pct">{{ r.percent }} %</span>
          </div>
          <div class="bar" aria-hidden="true"><span :style="{ width: `${r.percent}%` }" /></div>
          <p class="muted small">
            {{ r.done }} de {{ r.possible }} {{ r.possible === 1 ? 'día' : 'días' }}<template v-if="r.bestRun > 1"> · mejor racha: {{ r.bestRun }} días seguidos</template>
          </p>
        </li>
      </ul>

      <div class="share">
        <button type="button" class="btn btn-primary btn-block" @click="share"><AppIcon name="share" :size="20" /> Compartir por WhatsApp</button>
        <button type="button" class="btn btn-ghost" @click="copy"><AppIcon name="copy" :size="18" /> Copiar el texto</button>
      </div>
    </template>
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

.month-nav {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
}

.month-nav .icon-btn:disabled {
  opacity: 0.3;
}

.month-name {
  min-width: 160px;
  text-align: center;
  font-weight: 700;
}

.total {
  display: flex;
  align-items: center;
  gap: 16px;
  margin: 0 var(--gutter) 16px;
  padding: 16px;
  border-radius: 20px;
  background: var(--primary-soft);
}

.total p {
  margin: 0;
}

.ring {
  --p: 0;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 84px;
  height: 84px;
  border-radius: 999px;
  background: conic-gradient(var(--primary) calc(var(--p) * 1%), var(--surface) 0);
}

.ring span {
  display: grid;
  place-items: center;
  width: 66px;
  height: 66px;
  border-radius: 999px;
  background: var(--primary-soft);
  font-weight: 800;
  font-size: 1.125rem;
  color: var(--primary);
}

.verdict {
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 600;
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
  gap: 8px;
  padding: 12px 14px;
  border-radius: 16px;
  border: 1.5px solid var(--line);
  background: var(--surface);
}

.habit p {
  margin: 0;
}

.habit-top {
  display: flex;
  align-items: center;
  gap: 10px;
}

.habit-emoji {
  font-size: 1.5rem;
}

.habit-title {
  flex: 1;
  font-weight: 700;
}

.pct {
  font-weight: 800;
  color: var(--primary);
}

.bar {
  height: 8px;
  border-radius: 999px;
  background: var(--bg);
  overflow: hidden;
}

.bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--primary);
}

.share {
  display: grid;
  gap: 10px;
  margin: 20px var(--gutter) 0;
}
</style>
