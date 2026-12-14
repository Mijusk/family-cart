<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { lastTasksView } from '@/router/back'
import { useGroupStore } from '@/stores/group'
import { useListStore } from '@/stores/list'

// Switches Listas between the shopping list and the tasks (Luis, 14-dic), like Hoy · Semana · Mes
// in the calendar. Compra first: it is what the family uses every day, and the tab bar opens it.
// Each side keeps its own filters below this, so only one set shows at a time. A group that uses
// only one of the two gets no switch.

const groupStore = useGroupStore()
const list = useListStore()
const route = useRoute()

const tabs = computed(() =>
  [
    { key: 'shopping', label: 'Compra', to: { name: 'list' }, show: groupStore.group.shoppingEnabled, count: list.pendingItems.length },
    { key: 'tasks', label: 'Tareas', to: lastTasksView.value, show: groupStore.group.tasksEnabled, count: 0 },
  ].filter((tab) => tab.show),
)

const active = computed(() => (route.path.startsWith('/tareas') ? 'tasks' : 'shopping'))
</script>

<template>
  <nav v-if="tabs.length > 1" class="tabs" aria-label="Compra o tareas">
    <RouterLink
      v-for="tab in tabs"
      :key="tab.key"
      :to="tab.to"
      replace
      class="tab"
      :class="{ active: active === tab.key }"
      :aria-current="active === tab.key ? 'page' : undefined"
    >
      {{ tab.label }}
      <span v-if="tab.count" class="count">{{ tab.count }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.tabs {
  display: flex;
  gap: 4px;
  margin: 0 var(--gutter) 12px;
  padding: 4px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--line);
}

.tab {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 40px;
  border-radius: 999px;
  color: var(--text-2);
  font-weight: 600;
  text-decoration: none;
}

.tab.active {
  background: var(--primary);
  color: #fff;
}

.count {
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--qty);
  color: var(--text);
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 20px;
  text-align: center;
}
</style>
