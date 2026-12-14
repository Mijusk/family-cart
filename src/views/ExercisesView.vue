<script setup lang="ts">
import { RouterLink } from 'vue-router'
import AppIcon, { type IconName } from '@/components/AppIcon.vue'

// Ejercicios, in the menu (Luis, 14-dic): Respiración and Estiramientos under one entry, so the menu
// stays short. Each keeps its own page (docs/respiracion.md, docs/estiramientos.md).

const sections: { to: string; title: string; text: string; icon: IconName; tone: string }[] = [
  {
    to: '/respiracion',
    title: 'Respiración',
    text: 'Ejercicios guiados para relajarte, para el deporte y para el habla.',
    icon: 'wind',
    tone: 'tone-relax',
  },
  {
    to: '/estiramientos',
    title: 'Estiramientos',
    text: 'Rutinas al despertar, en el trabajo y después de entrenar, con tu racha.',
    icon: 'stretch',
    tone: 'tone-sport',
  },
]
</script>

<template>
  <div class="page">
    <header class="page-header">
      <p class="eyebrow">Ejercicios</p>
      <h1 class="display-title">Cuida el cuerpo</h1>
      <p class="muted">Respira y estira unos minutos al día.</p>
    </header>

    <ul class="sections">
      <li v-for="s in sections" :key="s.to">
        <RouterLink :to="s.to" class="section" :class="s.tone">
          <span class="section-icon"><AppIcon :name="s.icon" :size="30" /></span>
          <span class="section-text">
            <span class="section-title-text">{{ s.title }}</span>
            <span class="muted">{{ s.text }}</span>
          </span>
          <AppIcon name="next" />
        </RouterLink>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.sections {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0 var(--gutter);
  list-style: none;
}

.section {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 18px 16px;
  border-radius: 20px;
  background: linear-gradient(135deg, var(--tone-soft), color-mix(in srgb, var(--tone-soft) 40%, var(--surface)));
  color: var(--text);
  text-decoration: none;
}

.section-icon {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 60px;
  height: 60px;
  border-radius: 999px;
  background: var(--surface);
  color: var(--tone);
}

.section-text {
  display: grid;
  gap: 4px;
  flex: 1;
}

.section-title-text {
  font-family: var(--font-display);
  font-size: 1.375rem;
  font-weight: 600;
  color: var(--tone);
}
</style>
