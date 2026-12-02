<script setup lang="ts">
import AppIcon from '@/components/AppIcon.vue'
import PersonAvatar from '@/components/PersonAvatar.vue'
import { useGroupStore } from '@/stores/group'

// «Todos» and one chip per person of the group, in the family's order, for Hoy and Semana.
// None picked means everyone.

const model = defineModel<Set<string>>({ required: true })
const groupStore = useGroupStore()

function toggle(personId: string) {
  const next = new Set(model.value)
  if (!next.delete(personId)) next.add(personId)
  model.value = next
}
</script>

<template>
  <div class="filters" role="group" aria-label="Personas">
    <button type="button" class="choice" :aria-pressed="model.size === 0" @click="model = new Set()">
      <AppIcon v-if="model.size === 0" name="check" :size="16" />
      Todos
    </button>
    <button
      v-for="m in groupStore.activeMembers"
      :key="m.id"
      type="button"
      class="choice person"
      :aria-pressed="model.has(m.personId)"
      @click="toggle(m.personId)"
    >
      <PersonAvatar :name="m.name" :color="m.color" :size="26" />
      <AppIcon v-if="model.has(m.personId)" name="check" :size="16" />
      {{ groupStore.isMe(m.id) ? 'Tú' : m.name }}
    </button>
  </div>
</template>

<style scoped>
.filters {
  display: flex;
  gap: 8px;
  padding: 8px var(--gutter);
  overflow-x: auto;
  scrollbar-width: none;
}

.filters::-webkit-scrollbar {
  display: none;
}

.choice.person {
  gap: 6px;
  padding-left: 5px;
}

/* The avatar keeps a ring so it shows on the green too. */
.choice[aria-pressed='true'] :deep(.avatar) {
  box-shadow: 0 0 0 2px #fff;
}
</style>
