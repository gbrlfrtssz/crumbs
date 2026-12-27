// What really happened in a bake, as numbers that can be compared.
import type { Bake } from '../models/bake'
import type { Equipment, PantryItem } from '../models/kitchen'
import type { Observation } from '../models/starter'
import { summarise } from './bakers'
import { isRising } from './cooking'

export const ASPECTS = { crust: 'Crust', texture: 'Texture', flavour: 'Flavour', structure: 'Structure', fermentation: 'Fermentation', appearance: 'Appearance' } as const
export type Aspect = keyof typeof ASPECTS
export const ASPECT_KEYS = Object.keys(ASPECTS) as Aspect[]

export interface BakeFacts {
  bake: Bake; hydration: number | null; doughGrams: number
  /** Real minutes in the steps where the dough rises, and what the recipe said for the same steps. */
  riseMinutes: number | null; riseRecipe: number | null
  doughC: number | null; highestRise: number | null
  flours: string[]; equipment: string[]; totalMinutes: number | null
}
const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
/** A step left open for days says nothing about the dough. */
const LONGEST = 4

export function stepActual(step: Bake['steps'][number]): number | null {
  if (!step.startedAt || !step.doneAt) return null
  const minutes = (Date.parse(step.doneAt) - Date.parse(step.startedAt)) / 60_000
  return minutes < 1 || (step.recipeMinutes !== null && (minutes > step.recipeMinutes * LONGEST || minutes < step.recipeMinutes / LONGEST)) ? null : minutes
}
export function bakeFacts(bake: Bake, observations: readonly Observation[], pantry: readonly PantryItem[], tools: readonly Equipment[]): BakeFacts {
  const dough = summarise(bake.content.ingredients)
  const rising = bake.steps.filter(step => isRising(step.text) && step.recipeMinutes !== null).map(step => ({ recipe: step.recipeMinutes!, real: stepActual(step) }))
  const known = rising.length > 0 && rising.every(step => step.real !== null)
  const own = observations.filter(item => item.subjectId === bake.id && item.kind === 'dough')
  const flours = (bake.used ?? []).flatMap(use => { const item = pantry.find(entry => entry.id === use.pantryId); return item?.kind === 'flour' ? [item.name] : [] })
  return {
    bake, hydration: bake.category === 'Sweets' ? null : dough.hydration, doughGrams: dough.total,
    riseMinutes: known ? rising.reduce((total, step) => total + step.real!, 0) : null, riseRecipe: known ? rising.reduce((total, step) => total + step.recipe, 0) : null,
    doughC: mean(own.flatMap(item => item.tempC ?? [])), highestRise: own.some(item => item.risePercent !== undefined) ? Math.max(...own.map(item => item.risePercent ?? 0)) : null,
    flours: [...new Set(flours)], equipment: (bake.equipment ?? []).flatMap(id => tools.find(tool => tool.id === id)?.name ?? []),
    totalMinutes: bake.status === 'finished' && bake.finishedAt ? (Date.parse(bake.finishedAt) - Date.parse(bake.startedAt)) / 60_000 : null,
  }
}
/** The last thing the user wanted to change, for the next bake. */
export function nextTime(bakes: readonly Bake[]) {
  return [...bakes].filter(bake => bake.status === 'finished').sort((a, b) => b.startedAt.localeCompare(a.startedAt)).find(bake => bake.review?.change.trim()) ?? null
}
