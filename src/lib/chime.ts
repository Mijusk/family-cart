// A soft chime made on the device with Web Audio (no sound files), like a small singing bowl: a
// low round tone with faint inharmonic partials and a second voice a hair off, which gives it a
// slow shimmer, and a long fade. Quiet. Meant to be heard many times in a row without tiring
// (Estiramientos, each new stretch). Luis chose it on 14-dic among ten («Cuenco», the more
// ambient one). Browsers only let sound start after a tap, so `unlockChime()` goes in the tap
// that starts the session.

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

/** Partials of the bowl: [multiple of the tone, share of its volume]. */
type Partials = readonly (readonly [number, number])[]
const BOWL: Partials = [
  [1, 1],
  [2.76, 0.12],
  [5.4, 0.04],
]
const PURE: Partials = [[1, 1]]

/** One voice at `freq` Hz, `delay` seconds from now: a gentle start and a long fade. */
function voice(c: AudioContext, freq: number, delay: number, volume: number, seconds: number, partials: Partials) {
  const at = c.currentTime + delay
  const out = c.createGain()
  out.gain.setValueAtTime(0.0001, at)
  out.gain.exponentialRampToValueAtTime(volume, at + 0.03)
  out.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
  out.connect(c.destination)
  for (const [mult, share] of partials) {
    const osc = c.createOscillator()
    const g = c.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq * mult
    g.gain.value = share
    osc.connect(g).connect(out)
    osc.start(at)
    osc.stop(at + seconds + 0.1)
  }
}

/** A bowl struck at `freq`: the main voice and one 1.5 Hz above, for the shimmer. */
function bowl(c: AudioContext, freq: number, delay: number, volume: number) {
  voice(c, freq, delay, volume, 3, BOWL)
  voice(c, freq + 1.5, delay, volume * 0.57, 3, PURE)
}

/** The change chime: one bowl. */
export function playChime() {
  const c = context()
  if (!c || c.state !== 'running') return
  bowl(c, 330, 0, 0.07)
}

/** The end: the bowl and then its fifth, just as soft. */
export function playDoneChime() {
  const c = context()
  if (!c || c.state !== 'running') return
  bowl(c, 330, 0, 0.065)
  bowl(c, 495, 0.45, 0.05)
}
