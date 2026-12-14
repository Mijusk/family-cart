// A soft chime made on the device with Web Audio (no sound files): a pure tone with a faint octave
// above, a gentle start and a long fade, quiet. Meant to be heard many times in a row without
// tiring (Estiramientos, each new stretch; Luis, 14-dic). Browsers only let sound start after a
// tap, so `unlock()` goes in the tap that starts the session.

let ctx: AudioContext | null = null

function context(): AudioContext | null {
  if (ctx) return ctx
  const Ctor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    ctx = new Ctor()
  } catch {
    ctx = null
  }
  return ctx
}

/** Call from a tap (Empezar, Seguir): wakes the audio up so later chimes can sound. */
export function unlockChime() {
  const c = context()
  if (c?.state === 'suspended') void c.resume().catch(() => {})
}

/** One soft note at `freq` Hz, starting `delay` seconds from now. */
function note(c: AudioContext, freq: number, delay: number, volume: number) {
  const at = c.currentTime + delay
  const out = c.createGain()
  out.gain.setValueAtTime(0.0001, at)
  out.gain.exponentialRampToValueAtTime(volume, at + 0.03)
  out.gain.exponentialRampToValueAtTime(0.0001, at + 1.8)
  out.connect(c.destination)

  // The tone and, much quieter, its octave: round like a small bell, nothing sharp.
  for (const [mult, share] of [
    [1, 1],
    [2, 0.18],
  ] as const) {
    const osc = c.createOscillator()
    const g = c.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq * mult
    g.gain.value = share
    osc.connect(g).connect(out)
    osc.start(at)
    osc.stop(at + 1.9)
  }
}

/** The change chime: one note. */
export function playChime() {
  const c = context()
  if (!c || c.state !== 'running') return
  note(c, 659.25, 0, 0.06) // E5
}

/** The end: two notes going up, just as soft. */
export function playDoneChime() {
  const c = context()
  if (!c || c.state !== 'running') return
  note(c, 659.25, 0, 0.055) // E5
  note(c, 987.77, 0.22, 0.045) // B5
}
