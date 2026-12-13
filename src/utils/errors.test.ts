import { describe, expect, it } from 'vitest'
import { friendlyError } from './errors'

describe('friendlyError: passwords', () => {
  it('tells a reused password apart from a short one', () => {
    expect(friendlyError(new Error('New password should be different from the old password.'))).toBe(
      'La nueva contraseña tiene que ser distinta de la anterior.',
    )
    expect(friendlyError(new Error('Password should be at least 8 characters.'))).toBe(
      'La contraseña es demasiado corta: usa al menos 8 caracteres.',
    )
  })
})

describe('friendlyError: assistant', () => {
  it('explains the daily limit', () => {
    expect(friendlyError({ message: 'assistant daily limit' })).toBe('Hoy ya has usado mucho el asistente. Mañana vuelve a estar disponible.')
  })
})
