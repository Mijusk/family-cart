import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { FunctionsHttpError } from '@supabase/supabase-js'
import type { AssistantAttachment } from '@/lib/attachments'
import { supabase } from '@/lib/supabase'
import { router } from '@/router'
import { useGroupStore } from '@/stores/group'
import { friendlyError } from '@/utils/errors'

const ASSISTANT_HASH = '#asistente'

/** A line of the chat as the person sees it. */
export interface ChatLine {
  id: number
  from: 'me' | 'assistant'
  text: string
  attachment?: { kind: 'image' | 'pdf'; name: string; previewUrl?: string }
  failed?: boolean
}

/**
 * The assistant's chat (Edge Function `assistant`, docs/asistente.md). The conversation lives only
 * here, in memory: the function returns it whole each time (with what the model needs, such as its
 * tool calls) and gets it back with the next message. It goes away with «Nueva conversación», on
 * signing out, and when the app is closed.
 */
export const useAssistantStore = defineStore('assistant', () => {
  // Open while the URL ends in #asistente, so the phone's back button closes it.
  const open = computed(() => router.currentRoute.value.hash === ASSISTANT_HASH)

  function show() {
    const { path, query } = router.currentRoute.value
    if (!open.value) void router.push({ path, query, hash: ASSISTANT_HASH })
  }

  function hide() {
    const { path, query } = router.currentRoute.value
    if (!open.value) return
    if (window.history.state?.back) router.back()
    else void router.replace({ path, query })
  }

  const lines = ref<ChatLine[]>([])
  const busy = ref(false)
  /** Messages left today, as the last answer said. */
  const remaining = ref<number | null>(null)
  let history: unknown[] = []
  let nextId = 1

  function reset() {
    for (const line of lines.value) if (line.attachment?.previewUrl) URL.revokeObjectURL(line.attachment.previewUrl)
    lines.value = []
    history = []
    remaining.value = null
  }

  const groupStore = useGroupStore()
  watch(
    () => groupStore.userId,
    () => reset(),
  )

  async function send(text: string, attachment: AssistantAttachment | null): Promise<boolean> {
    if (busy.value || (!text.trim() && !attachment)) return false
    busy.value = true
    lines.value.push({
      id: nextId++,
      from: 'me',
      text: text.trim(),
      ...(attachment && { attachment: { kind: attachment.kind, name: attachment.name, previewUrl: attachment.previewUrl } }),
    })
    // The reactive copy, so marking it as failed shows.
    const mine = lines.value[lines.value.length - 1]!
    try {
      const { data, error } = await supabase.functions.invoke<{ history: unknown[]; reply: string; remaining: number }>('assistant', {
        body: {
          history,
          text: text.trim(),
          attachment: attachment && { kind: attachment.kind, mediaType: attachment.mediaType, data: attachment.data, name: attachment.name },
        },
      })
      if (error) throw error
      if (!data) throw new Error('empty answer')
      history = data.history
      remaining.value = data.remaining
      lines.value.push({ id: nextId++, from: 'assistant', text: data.reply })
      // What it wrote shows up through Realtime; this also covers a dropped connection.
      void groupStore.catchUp()
      return true
    } catch (e) {
      mine.failed = true
      lines.value.push({ id: nextId++, from: 'assistant', text: await errorMessage(e), failed: true })
      return false
    } finally {
      busy.value = false
    }
  }

  return { open, show, hide, lines, busy, remaining, send, reset }
})

/** The function answers errors as { error } in Spanish; anything else goes through friendlyError. */
async function errorMessage(e: unknown): Promise<string> {
  if (e instanceof FunctionsHttpError) {
    try {
      const body = (await (e.context as Response).json()) as { error?: unknown }
      if (typeof body.error === 'string') return body.error
    } catch {
      // Not ours (the gateway, a timeout page): fall through.
    }
    return 'El asistente no ha podido responder. Inténtalo otra vez.'
  }
  return friendlyError(e)
}
