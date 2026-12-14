// Pure pieces of the assistant: checking what the app sends, the new message with the time it was
// sent, and the reply text. No imports from npm, so Vitest runs them as they are (conversation.test.ts).

/** A photo (already shrunk in the app) or a PDF, as base64. */
export interface Attachment {
  kind: 'image' | 'pdf'
  mediaType: string
  data: string
  name?: string
}

/** What the app sends: the conversation so far (as this function returned it) and the new message. */
export interface AssistantRequest {
  history: unknown[]
  text: string
  attachment: Attachment | null
}

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const
/** Base64 of a 4 MB PDF; photos arrive much smaller (the app shrinks them). */
export const MAX_ATTACHMENT_CHARS = Math.ceil((4 * 1024 * 1024 * 4) / 3)
export const MAX_TEXT = 4000
/** Turns kept (each tool round adds two): past this the app starts a new conversation. */
export const MAX_HISTORY = 200
export const MAX_BODY_BYTES = 12 * 1024 * 1024

type Parsed = { ok: true; value: AssistantRequest } | { ok: false; error: string }

/** Checks the shape of the request; the history is only checked loosely (it is the person's own). */
export function parseRequest(body: unknown): Parsed {
  if (typeof body !== 'object' || body === null) return { ok: false, error: 'Petición no válida.' }
  const { history = [], text = '', attachment = null } = body as Record<string, unknown>
  if (!Array.isArray(history) || history.length > MAX_HISTORY) return { ok: false, error: 'La conversación es demasiado larga: empieza una nueva.' }
  for (const turn of history) {
    const t = turn as { role?: unknown; content?: unknown } | null
    if (!t || (t.role !== 'user' && t.role !== 'assistant') || !(typeof t.content === 'string' || Array.isArray(t.content))) {
      return { ok: false, error: 'La conversación no es válida: empieza una nueva.' }
    }
  }
  if (history.length && (history[history.length - 1] as { role: string }).role !== 'assistant') {
    return { ok: false, error: 'La conversación no es válida: empieza una nueva.' }
  }
  if (typeof text !== 'string' || text.length > MAX_TEXT) return { ok: false, error: 'El mensaje es demasiado largo.' }
  const parsedAttachment = parseAttachment(attachment)
  if (parsedAttachment === false) return { ok: false, error: 'Solo se pueden enviar fotos (JPG, PNG, WebP) o PDF de hasta 4 MB.' }
  if (!text.trim() && !parsedAttachment) return { ok: false, error: 'Escribe algo o adjunta una foto o un PDF.' }
  return { ok: true, value: { history, text: text.trim(), attachment: parsedAttachment } }
}

function parseAttachment(value: unknown): Attachment | null | false {
  if (value === null || value === undefined) return null
  if (typeof value !== 'object') return false
  const { kind, mediaType, data, name } = value as Record<string, unknown>
  if (typeof data !== 'string' || !data || data.length > MAX_ATTACHMENT_CHARS || !/^[A-Za-z0-9+/]+=*$/.test(data)) return false
  const cleanName = typeof name === 'string' ? name.slice(0, 120) : undefined
  if (kind === 'image' && typeof mediaType === 'string' && (IMAGE_TYPES as readonly string[]).includes(mediaType)) {
    return { kind, mediaType, data, name: cleanName }
  }
  if (kind === 'pdf' && mediaType === 'application/pdf') return { kind, mediaType, data, name: cleanName }
  return false
}

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** «lunes 14 dic 2026, 10:05 (Europe/Madrid)»: the moment, as seen in that time zone. */
export function nowLine(now: Date, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  )
  const weekday = WEEKDAYS[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday!)]
  return `${weekday} ${Number(parts.day)} ${MONTHS[Number(parts.month) - 1]} ${parts.year}, ${parts.hour}:${parts.minute} (${timeZone})`
}

/**
 * The content of the new user turn for the Claude API: the attachment first, then the time it was
 * sent (so «mañana» and «el jueves» work without a tool call) and what the person wrote.
 */
export function userContent(req: AssistantRequest, now: string): unknown[] {
  const blocks: unknown[] = []
  if (req.attachment?.kind === 'image') {
    blocks.push({ type: 'image', source: { type: 'base64', media_type: req.attachment.mediaType, data: req.attachment.data } })
  } else if (req.attachment?.kind === 'pdf') {
    blocks.push({
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: req.attachment.data },
      ...(req.attachment.name && { title: req.attachment.name }),
    })
  }
  const what = req.attachment ? `[Adjunta ${req.attachment.kind === 'pdf' ? 'un PDF' : 'una foto'}: confirma antes de apuntar]\n` : ''
  blocks.push({ type: 'text', text: `[Enviado: ${now}]\n${what}${req.text || '(sin texto)'}` })
  return blocks
}

/** The visible text of an assistant turn (thinking and tool calls left out). */
export function replyText(content: readonly { type: string; text?: string }[]): string {
  return content
    .filter((b) => b.type === 'text' && b.text)
    .map((b) => b.text!.trim())
    .filter(Boolean)
    .join('\n\n')
}
