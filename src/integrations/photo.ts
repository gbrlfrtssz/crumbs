// Photo checks and resizing, adapted from Savora (MIT, see THIRD_PARTY_NOTICES.md).
import { newId, nowIso, type Media } from '../models/recipe'

const MAX_SIDE = 1600

export async function preparePhoto(file: File): Promise<Media> {
  if (file.type === 'image/svg+xml' || (file.type && !file.type.startsWith('image/'))) throw new Error('Choose a photo, such as a JPEG or PNG.')
  if (!file.size || file.size > 40 * 1024 * 1024) throw new Error('The photo must be under 40 MB.')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode().catch(() => { throw new Error('This photo could not be opened. Try a JPEG or PNG.') })
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error('This browser could not prepare the photo.')
    context.fillStyle = '#fbf3e2'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.82))
    if (!blob || blob.type !== 'image/jpeg' || blob.size > 5 * 1024 * 1024) throw new Error('This browser could not prepare the photo.')
    return {
      id: newId(), kind: 'photo', mime: 'image/jpeg', width: canvas.width, height: canvas.height,
      bytes: blob.size, createdAt: nowIso(), data: await blob.arrayBuffer(),
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}
