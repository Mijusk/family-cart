<script setup lang="ts">
import { RouterLink } from 'vue-router'
import type { DayTasks } from '@/lib/tasks'
import { useTasksStore } from '@/stores/tasks'
import { useToastStore } from '@/stores/toast'
import type { IsoDate, Task } from '@/types'
import { friendlyError } from '@/utils/errors'
import { weekdayShortDay } from '@/utils/days'
import AppIcon from './AppIcon.vue'

// The tasks of one day in Hoy and Semana (docs/tareas.md §5): tick them here, tap to open.

const props = defineProps<{ day: IsoDate; tasks: DayTasks }>()

const store = useTasksStore()
const toast = useToastStore()
const names = new Intl.ListFormat('es', { type: 'conjunction' })

function toggle(task: Task) {
  const done = !task.doneAt
  store.setDone(task.id, done).then(
    () => {
      if (done) {
        toast.show(`«${task.title}» hecha`, () => {
          store.setDone(task.id, false).catch((e) => toast.show(friendlyError(e)))
        })
      }
    },
    (e) => toast.show(friendlyError(e)),
  )
}

/** Whose it is and, for one overdue on today, since when. */
function meta(task: Task): string {
  const parts: string[] = []
  if (!task.doneAt && task.dueDate && task.dueDate < props.day) parts.push(`Atrasada · ${weekdayShortDay(task.dueDate)}`)
  if (task.assignees.length) parts.push(names.format(task.assignees.map((id) => store.personName(id))))
  return parts.join(' · ')
}
</script>

<template>
  <ul class="day-tasks" aria-label="Tareas">
    <li v-for="task in [...tasks.pending, ...tasks.done]" :key="task.id" :class="{ done: !!task.doneAt }">
      <button
        type="button"
        class="check"
        role="checkbox"
        :aria-checked="!!task.doneAt"
        :aria-label="task.doneAt ? `Desmarcar ${task.title}` : `Marcar ${task.title} como hecha`"
        @click="toggle(task)"
      >
        <AppIcon v-if="task.doneAt" name="check" :size="13" />
      </button>
      <RouterLink :to="{ name: 'task', params: { id: task.id } }" class="body">
        <span class="title">{{ task.title }}</span>
        <span v-if="meta(task)" class="meta" :class="{ late: !task.doneAt && task.dueDate! < day }">{{ meta(task) }}</span>
      </RouterLink>
    </li>
  </ul>
</template>

<style scoped>
.day-tasks {
  display: grid;
  margin: 0;
  padding: 4px var(--gutter) 0 calc(var(--gutter) + var(--axis, 44px) - 10px);
  list-style: none;
}

.day-tasks li {
  display: flex;
  align-items: center;
  min-height: 36px;
}

.check {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 36px;
  height: 36px;
}

.check::before {
  content: '';
  grid-area: 1 / 1;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid var(--primary);
  background: var(--surface);
}

.check[aria-checked='true']::before {
  background: var(--primary);
}

.check :deep(svg) {
  grid-area: 1 / 1;
  color: #fff;
}

.body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 8px;
  padding: 4px 0;
  color: inherit;
  text-decoration: none;
  line-height: 1.3;
}

.title {
  font-size: 0.875rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.meta {
  font-size: 0.75rem;
  color: var(--text-2);
}

.meta.late {
  color: var(--late);
  font-weight: 600;
}

.done .title {
  font-weight: 500;
  color: var(--text-2);
  text-decoration: line-through;
}
</style>
