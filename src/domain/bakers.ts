// Baker's maths. Pure functions: no screen, no storage, no network.
// The starter contribution follows Sourdodo's hydration core (MIT, see THIRD_PARTY_NOTICES.md).
import type { Ingredient } from '../models/recipe'

type Weighed = Pick<Ingredient, 'grams' | 'kind' | 'starterHydration'>

/** Typical water share by weight. Results that use them are marked as estimated. */
export const TYPICAL_WATER = { milk: 0.87, egg: 0.75 } as const
export const DEFAULT_STARTER_HYDRATION = 100

export interface DoughSummary {
  flour: number
  water: number
  total: number
  /** Water as a percentage of all flour, or null when there is no flour or no water. */
  hydration: number | null
  estimated: boolean
  hasStarter: boolean
}

/** Splits a starter into the flour and water inside it. */
export function splitStarter(grams: number, hydration = DEFAULT_STARTER_HYDRATION) {
  const flour = (grams * 100) / (100 + hydration)
  return { flour, water: grams - flour }
}

export function summarise(ingredients: readonly Weighed[]): DoughSummary {
  let flour = 0, water = 0, total = 0, estimated = false, hasStarter = false
  for (const item of ingredients) {
    total += item.grams
    if (item.kind === 'flour') flour += item.grams
    else if (item.kind === 'water') water += item.grams
    else if (item.kind === 'starter') {
      const parts = splitStarter(item.grams, item.starterHydration)
      flour += parts.flour
      water += parts.water
      hasStarter = true
    } else if (item.kind === 'milk' || item.kind === 'egg') {
      water += item.grams * TYPICAL_WATER[item.kind]
      estimated = true
    }
  }
  return { flour, water, total, hydration: flour > 0 && water > 0 ? (water / flour) * 100 : null, estimated, hasStarter }
}

export const bakersPercent = (grams: number, totalFlour: number) => (totalFlour > 0 ? (grams / totalFlour) * 100 : null)

/** Suggests an ingredient type from its name. The user can always change it. */
export function suggestKind(name: string): Ingredient['kind'] | null {
  const text = name.toLowerCase()
  if (/starter|levain/.test(text)) return 'starter'
  if (/flour|semolina|\brye\b|\bspelt\b/.test(text)) return 'flour'
  if (/\bwater\b/.test(text)) return 'water'
  if (/yeast/.test(text)) return 'yeast'
  if (/chocolate|powder|coconut|almond|\boat|\bsoy|condensed|peanut|cocoa/.test(text)) return 'other'
  if (/\bmilk\b/.test(text)) return 'milk'
  if (/\beggs?\b/.test(text)) return 'egg'
  if (/\bsalt\b/.test(text)) return 'salt'
  if (/butter|\boil\b|lard/.test(text)) return 'fat'
  if (/sugar|honey|syrup/.test(text)) return 'sugar'
  return null
}
