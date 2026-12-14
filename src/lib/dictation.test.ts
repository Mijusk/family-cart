import { describe, expect, it } from 'vitest'
import { dictationError } from './dictation'

describe('dictationError', () => {
  it('says nothing when the dictation was stopped on purpose', () => {
    expect(dictationError('aborted')).toBeUndefined()
  })

  it('explains each problem in words the person can act on', () => {
    expect(dictationError('not-allowed')).toMatch(/permite el micrófono/)
    expect(dictationError('service-not-allowed')).toMatch(/permite el micrófono/)
    expect(dictationError('no-speech')).toMatch(/No te he oído/)
    expect(dictationError('audio-capture')).toMatch(/No encuentro el micrófono/)
    expect(dictationError('network')).toMatch(/necesita conexión/)
    expect(dictationError('language-not-supported')).toMatch(/micrófono del teclado/)
  })
})
