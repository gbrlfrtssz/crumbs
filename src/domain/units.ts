import { formatGrams } from './format'

export type Units = 'metric' | 'imperial'
export const GRAMS_PER_OUNCE = 28.349523125
export const unitName = (units: Units) => units === 'imperial' ? 'oz' : 'g'
export const toGrams = (value: number, units: Units) => units === 'imperial' ? value * GRAMS_PER_OUNCE : value

/** A bare number for an input box. */
export function weightInput(grams: number, units: Units) {
  if (units === 'metric') return String(grams < 10 || grams % 1 ? Math.round(grams * 10) / 10 : Math.round(grams))
  const ounces = grams / GRAMS_PER_OUNCE
  return ounces < 1 ? ounces.toFixed(2) : ounces.toFixed(1)
}
export function formatWeight(grams: number, units: Units) {
  if (units === 'metric') return `${formatGrams(grams)} g`
  const tenths = Math.round(grams / GRAMS_PER_OUNCE * 10)
  return tenths >= 160 ? `${Math.floor(tenths / 160)} lb ${((tenths % 160) / 10).toFixed(1)} oz` : `${weightInput(grams, units)} oz`
}
