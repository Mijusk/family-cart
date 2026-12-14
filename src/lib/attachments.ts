// A photo or a PDF for the assistant, ready to send as base64. Photos are shrunk on the phone first
// (the longest side to 1568 px, which is what the model reads anyway), so a 4 MB camera photo goes
// as a few hundred KB; PDFs go as they are, up to 4 MB.

export interface AssistantAttachment {
  kind: 'image' | 'pdf'
  mediaType: string
  data: string
  name: string
  /** For the preview in the chat (an object URL of the shrunk photo); none for PDFs. */
  previewUrl?: string
}

export const MAX_PDF_BYTES = 4 * 1024 * 1024
const MAX_SIDE = 1568
const JPEG_QUALITY = 0.85

export class AttachmentError extends Error {}

export async function prepareAttachment(file: File): Promise<AssistantAttachment> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > MAX_PDF_BYTES) throw new AttachmentError('El PDF pesa más de 4 MB. Prueba con uno más pequeño o hazle una foto.')
    return { kind: 'pdf', mediaType: 'application/pdf', data: await toBase64(file), name: file.name }
  }
  if (!file.type.startsWith('image/')) throw new AttachmentError('Solo se pueden enviar fotos o PDF.')
  const blob = await shrinkPhoto(file)
  return { kind: 'image', mediaType: 'image/jpeg', data: await toBase64(blob), name: file.name, previewUrl: URL.createObjectURL(blob) }
}

/** The longest side of a photo after shrinking it (never enlarged). */
export function fitSide(width: number, height: number, max = MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

async function shrinkPhoto(file: File): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    // Honors the photo's rotation (EXIF), as the gallery shows it.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new AttachmentError('No se ha podido abrir esa foto. Prueba con otra o hazle una captura.')
  }
  const { width, height } = fitSide(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')!
  g.fillStyle = '#fff' // transparent PNGs on white, not black
  g.fillRect(0, 0, width, height)
  g.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
  if (!blob) throw new AttachmentError('No se ha podido preparar esa foto.')
  return blob
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''))
    reader.onerror = () => reject(new AttachmentError('No se ha podido leer el archivo.'))
    reader.readAsDataURL(blob)
  })
}
