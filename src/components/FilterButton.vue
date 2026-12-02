<script setup lang="ts">
import { onUnmounted, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'

// The family button next to the group in Hoy and Semana: opens the filters under the header,
// which close again as soon as the page scrolls (sliding the chips sideways doesn't count). A red
// dot says a filter is on while they're closed. Asked by Luis on 2 Dec 2026, so the chips don't
// take the top of the screen.

const open = defineModel<boolean>('open', { required: true })
defineProps<{ active: boolean }>()

/** Scrolling this far up or down closes them. */
const CLOSE_AFTER_PX = 24

let from = 0
function onScroll() {
  if (Math.abs(window.scrollY - from) > CLOSE_AFTER_PX) open.value = false
}

watch(
  open,
  (isOpen) => {
    window.removeEventListener('scroll', onScroll)
    if (!isOpen) return
    from = window.scrollY
    window.addEventListener('scroll', onScroll, { passive: true })
  },
  { immediate: true },
)
onUnmounted(() => window.removeEventListener('scroll', onScroll))
</script>

<template>
  <button
    type="button"
    class="icon-btn family-btn"
    :class="{ open }"
    :aria-expanded="open"
    :aria-label="active ? 'Filtros (hay alguno puesto)' : 'Filtros'"
    @click="open = !open"
  >
    <AppIcon name="group" :size="22" />
    <span v-if="active" class="dot" aria-hidden="true" />
  </button>
</template>

<style scoped>
.family-btn {
  position: relative;
  flex: none;
  width: 40px;
  height: 40px;
  margin-left: auto;
  border: 1.5px solid var(--line);
  background: var(--surface);
}

.family-btn.open {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.dot {
  position: absolute;
  top: 3px;
  right: 3px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: var(--late);
  box-shadow: 0 0 0 2px var(--surface);
}
</style>
