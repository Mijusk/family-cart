// Speaking to the assistant: the phone's own dictation (Web Speech API) turns the voice into text
// while the person talks, and that text is what is sent. Free, and nothing is recorded.
//
// Only on phones and tablets (Luis, 14-dic): Chrome on Android and Safari on iPhone do it well, but
// Chrome on a PC often fails (its speech service answers «network»), so there the microphone isn't
// shown and the message is typed. One phrase at a time (continuous mode repeats words on Android):
// tapping the microphone again adds to what is already in the box.

interface RecognitionResult {
  0: { transcript: string }
}

interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: { results: ArrayLike<RecognitionResult> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}

type RecognitionClass = new () => Recognition

function recognitionClass(): RecognitionClass | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

/** A touch screen as the main pointer: a phone or a tablet, not a PC. */
const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches

export const canDictate = (): boolean => typeof window !== 'undefined' && !!recognitionClass() && isTouchDevice()

/** What to tell the person for each error of the Web Speech API (none for a stop on purpose). */
export function dictationError(code: string): string | undefined {
  switch (code) {
    case 'aborted':
      return undefined
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Para dictar, permite el micrófono a Family-App en los ajustes del navegador.'
    case 'no-speech':
      return 'No te he oído. Toca el micrófono y habla.'
    case 'audio-capture':
      return 'No encuentro el micrófono. Revisa que no lo esté usando otra app.'
    case 'network':
      return 'El dictado necesita conexión. Prueba otra vez o usa el micrófono del teclado.'
    default:
      return 'No se ha podido dictar. Prueba con el micrófono del teclado o escribe el mensaje.'
  }
}

export interface Dictation {
  stop(): void
}

/**
 * Starts listening to one phrase. onText gets what has been heard so far each time it changes;
 * onEnd runs once when it stops, with a message for the person if it failed.
 */
export function startDictation(onText: (text: string) => void, onEnd: (error?: string) => void): Dictation {
  const Recognition = recognitionClass()
  if (!Recognition) {
    onEnd('Este navegador no permite dictar. Escribe el mensaje.')
    return { stop() {} }
  }
  const recognition = new Recognition()
  recognition.lang = 'es-ES'
  recognition.continuous = false
  recognition.interimResults = true
  let error: string | undefined
  recognition.onresult = (e) => {
    let text = ''
    for (let i = 0; i < e.results.length; i++) text += ` ${e.results[i]![0].transcript}`
    onText(text.replace(/\s+/g, ' ').trim())
  }
  recognition.onerror = (e) => {
    error = dictationError(e.error)
  }
  recognition.onend = () => onEnd(error)
  try {
    recognition.start()
  } catch {
    onEnd('No se ha podido dictar. Prueba otra vez.')
  }
  return { stop: () => recognition.stop() }
}
