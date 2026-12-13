import { describe, expect, it } from 'vitest'
import { replyParts } from './assistantText'

const isApp = (host: string) => host === 'family-cart-ecru.vercel.app' || host === 'localhost:5173'

describe('replyParts', () => {
  it('leaves plain text alone', () => {
    expect(replyParts('Apuntado: leche.', isApp)).toEqual([{ kind: 'text', text: 'Apuntado: leche.' }])
  })

  it('turns links to the app into buttons that open inside it', () => {
    expect(replyParts('He apuntado Dentista.\nhttps://family-cart-ecru.vercel.app/calendario/evento/abc-1.', isApp)).toEqual([
      { kind: 'text', text: 'He apuntado Dentista.\n' },
      { kind: 'app', path: '/calendario/evento/abc-1', label: 'Abrir el evento' },
      { kind: 'text', text: '.' },
    ])
    expect(replyParts('https://family-cart-ecru.vercel.app/lista?carpeta=general', isApp)).toEqual([
      { kind: 'app', path: '/lista?carpeta=general', label: 'Abrir la lista de la compra' },
    ])
    expect(replyParts('http://localhost:5173/tareas/t1', isApp)[0]).toEqual({ kind: 'app', path: '/tareas/t1', label: 'Abrir la tarea' })
    expect(replyParts('https://family-cart-ecru.vercel.app/tareas/listas', isApp)[0]).toMatchObject({ label: 'Abrir las tareas' })
    expect(replyParts('https://family-cart-ecru.vercel.app/calendario/semana', isApp)[0]).toMatchObject({ label: 'Abrir el calendario' })
  })

  it('keeps other links as they are', () => {
    expect(replyParts('Mira (https://example.com/a).', isApp)).toEqual([
      { kind: 'text', text: 'Mira (' },
      { kind: 'web', url: 'https://example.com/a' },
      { kind: 'text', text: ').' },
    ])
  })
})
