// Search, filters and sorting for the recipe library.
import type { Category, Difficulty, LibraryItem } from '../models/recipe'
import { summarise } from './bakers'

export type Band = '' | 'low' | 'mid' | 'high'
export interface LibraryFilters {
  query: string; category: Category | 'All'; time: Band; oven: Band; hydration: Band
  difficulty: Difficulty | ''; sort: 'recent' | 'name'
}
export const NO_FILTERS: LibraryFilters = {
  query: '', category: 'All', time: '', oven: '', hydration: '', difficulty: '', sort: 'recent',
}
export const BANDS = {
  time: { from: 120, to: 480 }, oven: { from: 200, to: 230 }, hydration: { from: 60, to: 70 },
} as const

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Hydration only means something for doughs, so sweets have none. */
export function doughHydration({ recipe, version }: LibraryItem) {
  return recipe.category === 'Sweets' ? null : summarise(version.content.ingredients).hydration
}

/** `lowInclusive` puts the lower limit itself in the low band ("up to 2 hours"). */
function inBand(band: Band, value: number | null, { from, to }: { from: number; to: number }, lowInclusive = false) {
  if (!band) return true
  if (value === null) return false
  const low = lowInclusive ? value <= from : value < from
  return band === 'low' ? low : band === 'high' ? value > to : !low && value <= to
}

export function filterLibrary(items: readonly LibraryItem[], filters: LibraryFilters) {
  const words = fold(filters.query).split(/\s+/).filter(Boolean)
  const found = items.filter(item => {
    const { recipe, version: { content } } = item
    const text = fold([content.title, recipe.category, ...recipe.tags, ...content.ingredients.map(i => i.name)].join(' '))
    return (filters.category === 'All' || recipe.category === filters.category)
      && words.every(word => text.includes(word))
      && inBand(filters.time, content.totalMinutes, BANDS.time, true)
      && inBand(filters.oven, content.ovenC, BANDS.oven)
      && inBand(filters.hydration, doughHydration(item), BANDS.hydration)
      && (!filters.difficulty || content.difficulty === filters.difficulty)
  })
  return found.sort((a, b) => filters.sort === 'name'
    ? a.version.content.title.localeCompare(b.version.content.title)
    : b.recipe.createdAt.localeCompare(a.recipe.createdAt))
}
