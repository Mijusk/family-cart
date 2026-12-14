import { describe, expect, it } from 'vitest'
import { MAX_ATTACHMENT_CHARS, MAX_HISTORY, nowLine, parseRequest, replyText, userContent, type AssistantRequest } from './conversation.ts'

const ok = (body: unknown): AssistantRequest => {
  const r = parseRequest(body)
  if (!r.ok) throw new Error(r.error)
  return r.value
}
const error = (body: unknown): string => {
  const r = parseRequest(body)
  if (r.ok) throw new Error('expected an error')
  return r.error
}

describe('parseRequest', () => {
  it('takes a first message with no history', () => {
    expect(ok({ text: '  apunta leche  ' })).toEqual({ history: [], text: 'apunta leche', attachment: null })
  })

  it('needs some text or an attachment', () => {
    expect(error({ text: '   ' })).toMatch(/Escribe algo/)
  })

  it('takes a photo alone, and a PDF', () => {
    expect(ok({ attachment: { kind: 'image', mediaType: 'image/jpeg', data: 'aGVsbG8=' } }).attachment?.kind).toBe('image')
    expect(ok({ text: 'el horario', attachment: { kind: 'pdf', mediaType: 'application/pdf', data: 'JVBERi0=', name: 'natación.pdf' } }).attachment).toEqual({
      kind: 'pdf',
      mediaType: 'application/pdf',
      data: 'JVBERi0=',
      name: 'natación.pdf',
    })
  })

  it('refuses other files, wrong types, broken base64 and anything over 4 MB', () => {
    const msg = /Solo se pueden enviar/
    expect(error({ attachment: { kind: 'image', mediaType: 'image/heic', data: 'aGVsbG8=' } })).toMatch(msg)
    expect(error({ attachment: { kind: 'pdf', mediaType: 'image/png', data: 'aGVsbG8=' } })).toMatch(msg)
    expect(error({ attachment: { kind: 'image', mediaType: 'image/png', data: 'not base64!' } })).toMatch(msg)
    expect(error({ attachment: { kind: 'pdf', mediaType: 'application/pdf', data: 'A'.repeat(MAX_ATTACHMENT_CHARS + 1) } })).toMatch(msg)
  })

  it('takes a history that ends with the assistant, and nothing else', () => {
    const history = [
      { role: 'user', content: [{ type: 'text', text: 'hola' }] },
      { role: 'assistant', content: [{ type: 'text', text: 'Hola' }] },
    ]
    expect(ok({ history, text: 'y mañana?' }).history).toBe(history)
    expect(error({ history: [{ role: 'user', content: 'hola' }], text: 'otra' })).toMatch(/no es válida/)
    expect(error({ history: [{ role: 'system', content: 'x' }], text: 'otra' })).toMatch(/no es válida/)
    expect(error({ history: [null], text: 'otra' })).toMatch(/no es válida/)
    expect(error({ history: Array(MAX_HISTORY + 1).fill({ role: 'assistant', content: 'x' }), text: 'otra' })).toMatch(/demasiado larga/)
  })

  it('refuses what is not a request', () => {
    expect(error(null)).toMatch(/no válida/)
    expect(error({ text: 5 })).toMatch(/demasiado largo/)
  })
})

describe('nowLine', () => {
  it('says the day, date and time in the group time zone', () => {
    // 23:30 UTC on Sunday 13 Dec is already Monday 14 in Madrid.
    expect(nowLine(new Date('2026-12-13T23:30:00Z'), 'Europe/Madrid')).toBe('lunes 14 dic 2026, 00:30 (Europe/Madrid)')
    expect(nowLine(new Date('2026-07-01T08:05:00Z'), 'Europe/Madrid')).toBe('miércoles 1 jul 2026, 10:05 (Europe/Madrid)')
  })
})

describe('userContent', () => {
  it('puts the time before the text', () => {
    expect(userContent({ history: [], text: 'apunta leche', attachment: null }, 'lunes 14 dic 2026, 10:00 (Europe/Madrid)')).toEqual([
      { type: 'text', text: '[Enviado: lunes 14 dic 2026, 10:00 (Europe/Madrid)]\napunta leche' },
    ])
  })

  it('puts a photo or PDF first, and marks it to be confirmed', () => {
    const photo = userContent({ history: [], text: '', attachment: { kind: 'image', mediaType: 'image/jpeg', data: 'aGVsbG8=' } }, 'hoy')
    expect(photo[0]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'aGVsbG8=' } })
    expect(photo[1]).toEqual({ type: 'text', text: '[Enviado: hoy]\n[Adjunta una foto: confirma antes de apuntar]\n(sin texto)' })
    const pdf = userContent({ history: [], text: 'natación', attachment: { kind: 'pdf', mediaType: 'application/pdf', data: 'JVBERi0=', name: 'n.pdf' } }, 'hoy')
    expect(pdf[0]).toEqual({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'JVBERi0=' }, title: 'n.pdf' })
    expect((pdf[1] as { text: string }).text).toContain('[Adjunta un PDF')
  })
})

describe('replyText', () => {
  it('keeps only the text the person should read', () => {
    expect(
      replyText([
        { type: 'thinking' },
        { type: 'text', text: 'Apuntado: leche. ' },
        { type: 'tool_use' },
        { type: 'text', text: '  ' },
        { type: 'text', text: 'https://app/lista' },
      ]),
    ).toBe('Apuntado: leche.\n\nhttps://app/lista')
  })
})
