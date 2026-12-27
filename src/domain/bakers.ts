// Baker's maths. Pure functions: no screen, no storage, no network.
// The starter contribution follows Sourdodo's hydration core (MIT, see THIRD_PARTY_NOTICES.md).
import type { Ingredient } from '../models/recipe'

type Weighed = Pick<Ingredient, 'grams' | 'kind' | 'starterHydration'> & Partial<Pick<Ingredient, 'conversion'>>

/** Typical water share by weight. Results that use them are marked as estimated. */
export const TYPICAL_WATER = { milk: 0.87, egg: 0.75 } as const
/** One large egg without its shell. */
export const EGG_GRAMS = 50
export const DEFAULT_STARTER_HYDRATION = 100

export interface DoughSummary {
  flour: number
  water: number
  total: number
  /** Water as a percentage of all flour, or null when there is no flour or no water. */
  hydration: number | null
  /** The hydration uses typical water content or converted volumes. */
  estimated: boolean
  /** At least one weight was converted from a volume or a count. */
  approximate: boolean
  /** Milk or eggs added water, using typical values. */
  typicalWater: boolean
  hasStarter: boolean
}

/** Splits a starter into the flour and water inside it. */
export function splitStarter(grams: number, hydration = DEFAULT_STARTER_HYDRATION) {
  const flour = (grams * 100) / (100 + hydration)
  return { flour, water: grams - flour }
}

export function summarise(ingredients: readonly Weighed[]): DoughSummary {
  let flour = 0, water = 0, total = 0, typicalWater = false, approximate = false, hasStarter = false
  for (const item of ingredients) {
    if (item.grams === null) continue
    total += item.grams
    if (item.conversion === 'approximate') approximate = true
    if (item.kind === 'flour') flour += item.grams
    else if (item.kind === 'water') water += item.grams
    else if (item.kind === 'starter') {
      const parts = splitStarter(item.grams, item.starterHydration)
      flour += parts.flour
      water += parts.water
      hasStarter = true
    } else if (item.kind === 'milk' || item.kind === 'egg') {
      water += item.grams * TYPICAL_WATER[item.kind]
      typicalWater = true
    }
  }
  return { flour, water, total, hydration: flour > 0 && water > 0 ? (water / flour) * 100 : null, estimated: typicalWater || approximate, approximate, typicalWater, hasStarter }
}

export const bakersPercent = (grams: number, totalFlour: number) => (totalFlour > 0 ? (grams / totalFlour) * 100 : null)

/** Suggests an ingredient type from its name. The user can always change it. */
export function suggestKind(name: string): Ingredient['kind'] | null {
  const text = name.toLowerCase()
  if (/starter|levain|fermento natural/.test(text)) return 'starter'
  if (/flour|farinha|semolina|s\u00eamola|\brye\b|\bspelt\b/.test(text)) return 'flour'
  if (/\bwater\b|\u00e1gua/.test(text)) return 'water'
  if (/powder|bicarb|baking soda|qu[i\u00ed]mico|chocolate|coconut|\bcoco\b|almond|\boat|aveia|\bsoy|condens|peanut|cocoa|cacau/.test(text)) return 'other'
  if (/yeast|fermento/.test(text)) return 'yeast'
  if (/\bmilk\b|\bleite\b/.test(text)) return 'milk'
  if (/\beggs?\b|\bovos?\b|yolk|\bgemas?\b/.test(text)) return 'egg'
  if (/\bsalt\b|\bsal\b/.test(text)) return 'salt'
  if (/butter|manteiga|\boil\b|[o\u00f3]leo|azeite|lard|\bbanha\b/.test(text)) return 'fat'
  if (/sugar|a[c\u00e7][u\u00fa]car|honey|\bmel\b|syrup/.test(text)) return 'sugar'
  return null
}
