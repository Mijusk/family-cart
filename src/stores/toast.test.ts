import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useToastStore } from './toast'

describe('toast', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
  })

  it('shows an error in red for longer than a normal message', () => {
    const toast = useToastStore()
    toast.show('Evento guardado')
    expect(toast.current?.kind).toBe('info')
    vi.advanceTimersByTime(5000)
    expect(toast.current).toBeNull()

    toast.error('Ponle un título al evento.')
    expect(toast.current).toMatchObject({ kind: 'error', message: 'Ponle un título al evento.' })
    vi.advanceTimersByTime(5000)
    expect(toast.current?.kind).toBe('error')
    vi.advanceTimersByTime(3000)
    expect(toast.current).toBeNull()
  })

  it('an error replaces the message on screen and runs what that one was waiting for', () => {
    const toast = useToastStore()
    const done = vi.fn()
    toast.show('Añadido: pan', undefined, done)
    toast.error('No se pudo guardar.')
    expect(done).toHaveBeenCalledOnce()
    expect(toast.current?.message).toBe('No se pudo guardar.')
  })
})
