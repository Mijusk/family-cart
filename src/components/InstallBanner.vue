<script setup lang="ts">
import AppIcon from '@/components/AppIcon.vue'
import { dismissInstall, installDismissed, installOffer, promptInstall } from '@/lib/install'

// Invites to install the app (src/lib/install.ts) until it is installed or closed with the ✕.
</script>

<template>
  <div v-if="installOffer && !installDismissed" class="install" role="region" aria-label="Instalar la app">
    <img src="/icons/icon-192.png" alt="" class="install-icon" width="40" height="40" />
    <div class="install-text">
      <strong>Instala Family-App</strong>
      <span v-if="installOffer === 'prompt'">Ábrela desde un icono, como una app más.</span>
      <span v-else>
        Toca <strong>Compartir</strong> <AppIcon name="share" :size="14" class="inline-icon" /> y luego
        <strong>Añadir a pantalla de inicio</strong>.
      </span>
    </div>
    <button v-if="installOffer === 'prompt'" type="button" class="btn btn-primary install-btn" @click="promptInstall">
      Instalar
    </button>
    <button type="button" class="icon-btn" aria-label="No mostrar más" @click="dismissInstall">
      <AppIcon name="close" :size="20" />
    </button>
  </div>
</template>

<style scoped>
.install {
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: var(--column);
  margin-inline: auto;
  padding: 8px 4px 8px var(--gutter);
  background: var(--primary-soft);
  color: var(--text);
  font-size: 0.875rem;
  line-height: 1.35;
}

@media (min-width: 592px) {
  .install {
    margin-top: 8px;
    border-radius: var(--radius);
  }
}

.install-icon {
  flex: none;
  border-radius: 10px;
}

.install-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.install-text span {
  color: var(--text-2);
}

.inline-icon {
  vertical-align: -2px;
}

.install-btn {
  flex: none;
  min-height: 40px;
  padding: 0 16px;
  font-size: 0.9375rem;
}

.icon-btn {
  flex: none;
}
</style>
