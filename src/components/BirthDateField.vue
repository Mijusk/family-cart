<script setup lang="ts">
import { computed, ref } from 'vue'
import { ageOn } from '@/lib/familyOrder'
import { useGroupStore } from '@/stores/group'
import { useToastStore } from '@/stores/toast'
import type { IsoDate } from '@/types'
import { isIsoDate, today } from '@/utils/days'
import { friendlyError } from '@/utils/errors'

// Date of birth of a person, optional: saved as soon as it's picked. It puts the family in order
// (grown-ups, then the children, oldest first) in the calendar's columns and the lists of people.

const props = defineProps<{ personId: string; value: IsoDate | null; label: string }>()

const groupStore = useGroupStore()
const toast = useToastStore()
const saving = ref(false)

const age = computed(() => (props.value ? ageOn(props.value, today()) : null))

async function save(next: IsoDate | null) {
  if (next === props.value || saving.value) return
  saving.value = true
  try {
    await groupStore.updatePerson(props.personId, { birthDate: next })
  } catch (e) {
    toast.show(friendlyError(e))
  } finally {
    saving.value = false
  }
}

function onChange(e: Event) {
  const v = (e.target as HTMLInputElement).value
  if (v === '') void save(null)
  else if (isIsoDate(v) && v >= '1900-01-01' && v <= today()) void save(v)
}
</script>

<template>
  <div class="birth">
    <input
      type="date"
      class="field"
      :value="value ?? ''"
      min="1900-01-01"
      :max="today()"
      :aria-label="label"
      :disabled="saving"
      @change="onChange"
    />
    <span v-if="age !== null" class="muted age">{{ age === 1 ? '1 año' : `${age} años` }}</span>
    <button v-if="value" type="button" class="btn btn-ghost small" :disabled="saving" @click="save(null)">Quitar</button>
  </div>
</template>

<style scoped>
.birth {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.birth .field {
  flex: 1 1 160px;
  min-width: 0;
}

.age {
  font-size: 0.9375rem;
}

.small {
  min-height: 40px;
  padding: 0 14px;
}
</style>
