<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from './AppIcon.vue'
import { AttachmentError, prepareAttachment, type AssistantAttachment } from '@/lib/attachments'
import { replyParts } from '@/lib/assistantText'
import { canDictate, startDictation, type Dictation } from '@/lib/dictation'
import { useAssistantStore } from '@/stores/assistant'

// The assistant's chat, over the whole screen (docs/asistente.md). Text, dictation, a photo or a PDF.

const assistant = useAssistantStore()
const router = useRouter()

const draft = ref('')
const attachment = ref<AssistantAttachment | null>(null)
const preparing = ref(false)
const notice = ref('')
const listening = ref(false)
const dictationAvailable = canDictate()
let dictation: Dictation | null = null
let textBeforeDictation = ''

const fileInput = ref<HTMLInputElement>()
const textarea = ref<HTMLTextAreaElement>()
const scroller = ref<HTMLElement>()

const canSend = computed(() => !assistant.busy && !preparing.value && (!!draft.value.trim() || !!attachment.value))

const EXAMPLES = ['Apunta leche, huevos y pan', 'Dentista el jueves a las 17:30', '¿Qué tengo mañana?', 'Recuérdame llamar a la abuela el domingo']

/** Links to the app open inside it; this decides which hosts are the app. */
const isAppHost = (host: string) => host === window.location.host || host.endsWith('.vercel.app')

async function scrollToEnd() {
  await nextTick()
  scroller.value?.scrollTo({ top: scroller.value.scrollHeight, behavior: 'smooth' })
}
watch(() => [assistant.lines.length, assistant.busy], scrollToEnd, { immediate: true })

function fitTextarea() {
  const el = textarea.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 140)}px`
}
watch(draft, () => nextTick(fitTextarea))

async function onFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  notice.value = ''
  preparing.value = true
  try {
    dropAttachment()
    attachment.value = await prepareAttachment(file)
  } catch (err) {
    notice.value = err instanceof AttachmentError ? err.message : 'No se ha podido leer ese archivo.'
  } finally {
    preparing.value = false
  }
}

function dropAttachment() {
  // The preview stays alive once sent (the chat shows it); only an unsent one is freed.
  if (attachment.value?.previewUrl) URL.revokeObjectURL(attachment.value.previewUrl)
  attachment.value = null
}

function toggleDictation() {
  if (listening.value) {
    dictation?.stop()
    return
  }
  notice.value = ''
  textBeforeDictation = draft.value.trim()
  listening.value = true
  dictation = startDictation(
    (text) => (draft.value = [textBeforeDictation, text].filter(Boolean).join(' ')),
    (error) => {
      listening.value = false
      dictation = null
      if (error) notice.value = error
    },
  )
}

async function send() {
  if (!canSend.value) return
  dictation?.stop()
  const text = draft.value
  const file = attachment.value
  draft.value = ''
  attachment.value = null
  notice.value = ''
  const sent = await assistant.send(text, file)
  // Back in the box to fix it and send again.
  if (!sent && !draft.value) {
    draft.value = text
    attachment.value = file
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.matchMedia('(hover: hover)').matches) {
    e.preventDefault()
    void send()
  }
}

function openInApp(path: string) {
  // Replaces the chat's history entry, so back from the event goes to where the person was.
  void router.replace(path)
}

function newConversation() {
  dictation?.stop()
  assistant.reset()
  notice.value = ''
}

onUnmounted(() => dictation?.stop())
</script>

<template>
  <div class="chat" role="dialog" aria-modal="true" aria-labelledby="assistant-title">
    <header class="top">
      <button type="button" class="icon-btn" aria-label="Cerrar el asistente" @click="assistant.hide()">
        <AppIcon name="back" />
      </button>
      <h1 id="assistant-title" class="title"><AppIcon name="spark" :size="20" /> Asistente</h1>
      <button v-if="assistant.lines.length" type="button" class="btn btn-ghost new" :disabled="assistant.busy" @click="newConversation">
        Nueva
      </button>
    </header>

    <div ref="scroller" class="messages" aria-live="polite">
      <div v-if="!assistant.lines.length" class="empty">
        <p class="hello">Dime qué apunto y lo pongo en tu cuenta.</p>
        <p class="muted">{{ dictationAvailable ? 'Escribe, dicta con el micrófono' : 'Escríbeme' }} o manda una foto o un PDF (un horario, una circular del cole…). Con fotos y PDF te enseño lo que voy a apuntar antes de hacerlo.</p>
        <div class="examples">
          <button v-for="example in EXAMPLES" :key="example" type="button" class="example" @click="draft = example">{{ example }}</button>
        </div>
      </div>

      <div v-for="line in assistant.lines" :key="line.id" class="line" :class="[line.from === 'me' ? 'me' : 'bot', { failed: line.failed }]">
        <div class="bubble">
          <template v-if="line.attachment">
            <img v-if="line.attachment.previewUrl" :src="line.attachment.previewUrl" alt="Foto enviada" class="photo" />
            <span v-else class="file"><AppIcon name="note" :size="18" /> {{ line.attachment.name }}</span>
          </template>
          <p v-if="line.text" class="text">
            <template v-for="(part, i) in replyParts(line.text, isAppHost)" :key="i">
              <span v-if="part.kind === 'text'">{{ part.text }}</span>
              <button v-else-if="part.kind === 'app'" type="button" class="open" @click="openInApp(part.path)">{{ part.label }}</button>
              <a v-else :href="part.url" target="_blank" rel="noopener noreferrer">{{ part.url }}</a>
            </template>
          </p>
        </div>
      </div>

      <div v-if="assistant.busy" class="line bot" aria-label="El asistente está escribiendo">
        <div class="bubble typing"><span /><span /><span /></div>
      </div>
    </div>

    <footer class="composer">
      <p v-if="notice" class="notice" role="alert">{{ notice }}</p>
      <p v-else-if="assistant.remaining !== null && assistant.remaining <= 10" class="notice muted">
        Te quedan {{ assistant.remaining }} mensajes hoy.
      </p>
      <div v-if="attachment || preparing" class="attachment">
        <span v-if="preparing" class="muted">Preparando…</span>
        <template v-else-if="attachment">
          <img v-if="attachment.previewUrl" :src="attachment.previewUrl" alt="" class="thumb" />
          <AppIcon v-else name="note" :size="20" />
          <span class="name">{{ attachment.name }}</span>
          <button type="button" class="icon-btn small" aria-label="Quitar el archivo" @click="dropAttachment">
            <AppIcon name="close" :size="18" />
          </button>
        </template>
      </div>
      <div class="row">
        <button type="button" class="icon-btn" aria-label="Adjuntar una foto o un PDF" :disabled="assistant.busy" @click="fileInput?.click()">
          <AppIcon name="clip" />
        </button>
        <input ref="fileInput" type="file" accept="image/*,application/pdf" hidden @change="onFile" />
        <textarea
          ref="textarea"
          v-model="draft"
          class="field input"
          rows="1"
          :placeholder="listening ? 'Te escucho…' : 'Escribe un mensaje'"
          aria-label="Mensaje para el asistente"
          enterkeyhint="send"
          @keydown="onKeydown"
        />
        <button
          v-if="dictationAvailable"
          type="button"
          class="icon-btn"
          :class="{ listening }"
          :aria-label="listening ? 'Dejar de dictar' : 'Dictar con la voz'"
          :aria-pressed="listening"
          :disabled="assistant.busy"
          @click="toggleDictation"
        >
          <AppIcon name="voice" />
        </button>
        <button type="button" class="send" aria-label="Enviar" :disabled="!canSend" @click="send">
          <AppIcon name="send" :size="20" />
        </button>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.chat {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  flex-direction: column;
  background: var(--bg);
}

.top,
.messages > *,
.composer > * {
  width: 100%;
  max-width: var(--column);
  margin-inline: auto;
}

.top {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: calc(6px + env(safe-area-inset-top, 0px)) 8px 6px;
}

.title {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.25rem;
  color: var(--primary);
}

.new {
  min-height: 36px;
  padding: 0 14px;
  font-size: 0.9375rem;
}

.messages {
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px var(--gutter) 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.empty {
  margin-top: 8vh;
  display: grid;
  gap: 10px;
}

.hello {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.375rem;
}

.empty .muted {
  margin: 0;
}

.examples {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
}

.example {
  padding: 8px 12px;
  border-radius: 999px;
  border: 1.5px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 0.9375rem;
}

.line {
  display: flex;
}

.line.me {
  justify-content: flex-end;
}

.bubble {
  max-width: 85%;
  padding: 10px 14px;
  border-radius: 18px;
  background: var(--surface);
  border: 1px solid var(--line);
  display: grid;
  gap: 8px;
}

.me .bubble {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
  border-bottom-right-radius: 6px;
}

.bot .bubble {
  border-bottom-left-radius: 6px;
}

.failed .bubble {
  background: var(--warn-soft);
  border-color: var(--warn-soft);
  color: var(--warn);
}

.text {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
}

.open {
  display: inline-block;
  margin-top: 4px;
  padding: 6px 12px;
  border-radius: 999px;
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
  font-size: 0.9375rem;
}

.photo {
  display: block;
  max-width: 100%;
  max-height: 240px;
  border-radius: 10px;
}

.file {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.typing {
  display: flex;
  gap: 4px;
  padding: 14px 16px;
}

.typing span {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-2);
  animation: blink 1.2s infinite ease-in-out;
}

.typing span:nth-child(2) {
  animation-delay: 0.2s;
}

.typing span:nth-child(3) {
  animation-delay: 0.4s;
}

@keyframes blink {
  0%,
  80%,
  100% {
    opacity: 0.25;
  }
  40% {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .typing span {
    animation: none;
  }
}

.composer {
  padding: 8px 8px calc(8px + var(--safe-bottom));
  background: var(--surface);
  border-top: 1px solid var(--line);
  display: grid;
  gap: 6px;
}

.notice {
  /* Only the vertical margin: the sideways one centres it in the column (.composer > *). */
  margin-block: 0;
  padding: 0 8px;
  font-size: 0.875rem;
  color: var(--warn);
  font-weight: 600;
}

.notice.muted {
  color: var(--text-2);
  font-weight: 400;
}

.attachment {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
}

.thumb {
  width: 40px;
  height: 40px;
  object-fit: cover;
  border-radius: 8px;
}

.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.9375rem;
}

.icon-btn.small {
  width: 36px;
  height: 36px;
}

.row {
  display: flex;
  align-items: flex-end;
  gap: 2px;
}

.input {
  flex: 1;
  min-width: 0;
  resize: none;
  border-radius: 22px;
  line-height: 1.35;
  max-height: 140px;
}

.icon-btn:disabled {
  opacity: 0.4;
}

.icon-btn.listening {
  background: var(--late-soft);
  color: var(--late);
}

.send {
  flex: none;
  display: grid;
  place-items: center;
  width: var(--tap);
  height: var(--tap);
  margin-left: 2px;
  border-radius: 999px;
  background: var(--primary);
  color: #fff;
}

.send:disabled {
  background: color-mix(in srgb, var(--primary) 40%, var(--bg));
}
</style>
