import { changeText, closing, daysChangeText, type MonthRecap } from './monthRecap'
import { daysText } from './streak'

// The month's summary as one picture to share (docs/resumen.md §3): story size, 1080 × 1920, drawn
// on a canvas with the app's fonts. Only my numbers go in it, no names.

const W = 1080
const H = 1920
const PAD = 90
const DISPLAY = '"Fraunces Variable", Georgia, serif'
const UI = '"Public Sans Variable", system-ui, sans-serif'

export async function recapImage(r: MonthRecap, withTasks: boolean): Promise<Blob> {
  await Promise.all([
    document.fonts?.load(`600 120px ${DISPLAY}`),
    document.fonts?.load(`700 40px ${UI}`),
    document.fonts?.load(`400 40px ${UI}`),
  ]).catch(() => undefined)

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!

  // Background: the app's green, with two soft circles.
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#3a6b52')
  bg.addColorStop(1, '#1d3a2b')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = 'rgb(255 255 255 / 0.06)'
  circle(ctx, W - 80, 260, 300)
  circle(ctx, 60, H - 380, 260)

  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'alphabetic'
  text(ctx, 'RESUMEN DEL MES', PAD, 200, `700 34px ${UI}`, 0.75, 6)
  text(ctx, `Mi ${r.monthName}`, PAD, 330, `600 124px ${DISPLAY}`)

  let y = 420
  if (withTasks) {
    card(ctx, y, 330)
    text(ctx, 'TAREAS HECHAS', PAD + 50, y + 80, `700 32px ${UI}`, 0.8, 4)
    text(ctx, String(r.tasks.done), PAD + 50, y + 245, `600 170px ${DISPLAY}`)
    const change = changeText(r.tasks.done, r.tasks.prevDone, r.prevMonthName)
    const onTime = r.tasks.withDue ? `${r.tasks.onTime} de ${r.tasks.withDue} con fecha, a tiempo` : null
    const lines = [change, onTime].filter((l): l is string => !!l)
    lines.forEach((l, i) => text(ctx, l, PAD + 330, y + 175 + i * 52, `400 36px ${UI}`, 0.9, 0, W - PAD * 2 - 380))
    y += 370
  }

  const calRows = Math.ceil((weekdayIndex(r.stretch.calendar[0]!.day) + r.stretch.calendar.length) / 7)
  const cardH = 350 + calRows * 70
  card(ctx, y, cardH)
  text(ctx, 'DÍAS ESTIRANDO', PAD + 50, y + 80, `700 32px ${UI}`, 0.8, 4)
  text(ctx, String(r.stretch.days), PAD + 50, y + 245, `600 170px ${DISPLAY}`)
  const stretchLines = [
    r.stretch.best ? `Mejor racha: ${daysText(r.stretch.best)}` : null,
    r.stretch.wildcards ? `${r.stretch.wildcards} ${r.stretch.wildcards === 1 ? 'comodín usado' : 'comodines usados'}` : null,
    daysChangeText(r.stretch.days, r.stretch.prevDays, r.prevMonthName),
  ].filter((l): l is string => !!l)
  stretchLines
    .slice(0, 3)
    .forEach((l, i) => text(ctx, l, PAD + 330, y + 145 + i * 52, `400 36px ${UI}`, 0.9, 0, W - PAD * 2 - 380))

  // The month's days, Monday first.
  const gridX = PAD + 50
  const gridW = W - PAD * 2 - 100
  const cell = gridW / 7
  const offset = weekdayIndex(r.stretch.calendar[0]!.day)
  r.stretch.calendar.forEach((d, i) => {
    const pos = offset + i
    const cx = gridX + (pos % 7) * cell + cell / 2
    const cy = y + 330 + Math.floor(pos / 7) * 70
    if (d.state === 'done') {
      ctx.fillStyle = '#f2b84b'
      circle(ctx, cx, cy, 24)
    } else if (d.state === 'wildcard') {
      ctx.strokeStyle = '#f2b84b'
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.arc(cx, cy, 22, 0, Math.PI * 2)
      ctx.stroke()
    } else {
      ctx.fillStyle = `rgb(255 255 255 / ${d.state === 'future' ? 0.08 : 0.18})`
      circle(ctx, cx, cy, 10)
    }
  })
  y += cardH + 90

  const end = closing(r)
  ctx.fillStyle = '#fff'
  text(ctx, end.title, PAD, y, `600 72px ${DISPLAY}`)
  wrap(ctx, end.text, PAD, y + 70, W - PAD * 2, 50, `400 38px ${UI}`, 0.9)

  text(ctx, 'Family App', PAD, H - 90, `700 34px ${UI}`, 0.7)

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png'))
}

/** Monday 0 … Sunday 6. */
function weekdayIndex(day: string): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

function card(ctx: CanvasRenderingContext2D, y: number, h: number) {
  ctx.fillStyle = 'rgb(255 255 255 / 0.11)'
  ctx.beginPath()
  ctx.roundRect(PAD, y, W - PAD * 2, h, 48)
  ctx.fill()
  ctx.fillStyle = '#fff'
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, font: string, alpha = 1, spacing = 0, maxWidth?: number) {
  ctx.save()
  ctx.font = font
  ctx.globalAlpha = alpha
  if (spacing) ctx.letterSpacing = `${spacing}px`
  ctx.fillText(s, x, y, maxWidth)
  ctx.restore()
}

function wrap(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, width: number, lineHeight: number, font: string, alpha: number) {
  ctx.save()
  ctx.font = font
  ctx.globalAlpha = alpha
  let line = ''
  for (const word of s.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width > width && line) {
      ctx.fillText(line, x, y)
      line = word
      y += lineHeight
    } else line = next
  }
  if (line) ctx.fillText(line, x, y)
  ctx.restore()
}

/** Shares the picture where the phone lets (WhatsApp, Instagram…), or downloads it. */
export async function shareRecap(r: MonthRecap, withTasks: boolean): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = await recapImage(r, withTasks)
  const file = new File([blob], `resumen-${r.month.slice(0, 7)}.png`, { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `Mi ${r.monthName}` })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
      throw e
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}
