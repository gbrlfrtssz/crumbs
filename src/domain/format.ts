export const formatMinutes = (minutes: number) => minutes < 60
  ? `${minutes} min`
  : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`

/** Only the screen rounds: 0.1 g below 10 g, otherwise 1 g. */
export const formatGrams = (grams: number) => grams < 10 && Math.round(grams * 10) % 10 !== 0
  ? grams.toFixed(1)
  : Math.round(grams).toLocaleString('en-AU')

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** Accepts 350, 350.5, 350,5 and 1,000. Returns null when it is not a number. */
export function parseNumber(text: string): number | null {
  const value = text.trim()
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(value)) return Number(value.replaceAll(',', ''))
  if (!/^(\d+([.,]\d*)?|[.,]\d+)$/.test(value)) return null
  return Number(value.replace(',', '.'))
}
