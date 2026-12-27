// Step times learned from real bakes. They only move estimates. The recipe keeps its own times.
import type { Bake } from '../models/bake'
import { isRising, stepMinutes } from './cooking'
import { stepActual } from './history'

export const SAME_STEP = 3, ANY_RISE = 5, RECENT = 5
export interface Learned { minutes: number; reason: string; from: number }

const median = (values: number[]) => { const sorted = [...values].sort((a, b) => a - b), middle = sorted.length >> 1; return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2 }
const tidy = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ')
const round = (minutes: number) => Math.max(1, minutes >= 30 ? Math.round(minutes / 5) * 5 : Math.round(minutes))
const span = (minutes: number) => minutes < 60 ? `${Math.round(minutes)} min` : `${Math.floor(minutes / 60)} h${Math.round(minutes % 60) ? ` ${Math.round(minutes % 60)} min` : ''}`

/** What a step is likely to take for this user, or null when there is not enough to learn from. */
export function learnStep(text: string, recipeId: string, bakes: readonly Bake[]): Learned | null {
  const recipe = stepMinutes(text)
  const recent = bakes.filter(bake => bake.status !== 'active').sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const own = recent.filter(bake => bake.recipeId === recipeId).flatMap(bake => { const step = bake.steps.find(item => tidy(item.text) === tidy(text)); return step ? stepActual(step) ?? [] : [] }).slice(0, RECENT)
  let minutes: number, reason: string, from: number
  if (own.length >= SAME_STEP) {
    minutes = median(own); from = own.length
    reason = `Learned from your last ${from} bakes of this recipe: ${own.map(span).join(', ')}.`
  } else if (recipe !== null && isRising(text)) {
    const ratios = recent.flatMap(bake => bake.steps.flatMap(step => { const real = isRising(step.text) && step.recipeMinutes && step.recipeMinutes >= 60 ? stepActual(step) : null; return real === null ? [] : [real / step.recipeMinutes!] })).slice(0, RECENT * 2)
    if (recipe < 60 || ratios.length < ANY_RISE) return null
    minutes = recipe * median(ratios); from = ratios.length
    reason = `Your dough usually takes ${Math.round(median(ratios) * 100)}% of the time in the recipe, from ${from} rising steps.`
  } else return null
  if (recipe !== null) minutes = Math.min(recipe * 2, Math.max(recipe / 2, minutes))
  minutes = round(minutes)
  return recipe !== null && (Math.abs(minutes - recipe) < 5 || Math.abs(minutes / recipe - 1) < 0.05) ? null : { minutes, reason, from }
}
