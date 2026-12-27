/** Phones get the share sheet (Save to Files, iCloud). Computers get a download. */
export async function saveFile(blob: Blob, name: string): Promise<'saved' | 'cancelled'> {
  const file = new File([blob], name, { type: blob.type })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'saved'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
      // Some browsers refuse to share after a wait. The download below still works.
    }
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return 'saved'
}

export const isInstalled = () => matchMedia('(display-mode: standalone)').matches
  || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)

export const isProtected = async () => (await navigator.storage?.persisted?.()) ?? false
export const askProtection = async () => (await navigator.storage?.persist?.().catch(() => false)) ?? false
