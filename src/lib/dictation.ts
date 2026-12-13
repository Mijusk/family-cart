// Speaking to the assistant: the phone's own dictation (Web Speech API) turns the voice into text
// while the person talks, and that text is what is sent. Free, and nothing is recorded. Chrome on
// Android and Safari on iPhone have it; where there is none, the microphone button isn't shown.

interface RecognitionResult {
  isFinal: boolean
  0: { transcript: string }
}

interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: { resultIndex: number; results: ArrayLike<RecognitionResult> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

type RecognitionClass = new () => Recognition

function recognitionClass(): RecognitionClass | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export const canDictate = (): boolean => typeof window !== 'undefined' && !!recognitionClass()

export interface Dictation {
  stop(): void
}

/**
 * Starts listening. onText gets everything heard so far (final and in progress) each time it
 * changes; onEnd runs once when it stops, with an error message for the person if it failed.
 */
export function startDictation(onText: (text: string) => void, onEnd: (error?: string) => void): Dictation {
  const Recognition = recognitionClass()
  if (!Recognition) {
    onEnd('Este navegador no permite dictar. Escribe el mensaje.')
    return { stop() {} }
  }
  const recognition = new Recognition()
  recognition.lang = 'es-ES'
  recognition.continuous = true
  recognition.interimResults = true
  let error: string | undefined
  // Rebuilt from every result each time: some phones send finished parts again.
  recognition.onresult = (e) => {
    let text = ''
    for (let i = 0; i < e.results.length; i++) text += ` ${e.results[i]![0].transcript}`
    onText(text.replace(/\s+/g, ' ').trim())
  }
  recognition.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') error = 'Para dictar, permite el micrófono a Family-App en los ajustes del navegador.'
    else if (e.error === 'no-speech') error = 'No te he oído. Vuelve a probar.'
    else if (e.error !== 'aborted') error = 'No se ha podido dictar. Escribe el mensaje.'
  }
  recognition.onend = () => onEnd(error)
  recognition.start()
  return { stop: () => recognition.stop() }
}
