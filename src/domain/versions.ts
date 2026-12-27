// Compares two versions of a recipe. Both are only read.
import type { Bake } from '../models/bake'
import type { Ingredient, RecipeContent } from '../models/recipe'
import { formatMinutes } from './format'
import { shares } from './scaling'

export interface FactRow { label: string; a: string; b: string }
export interface IngredientRow { name: string; before: string | null; a: Ingredient | null; b: Ingredient | null; changed: boolean }
export interface StepRow { a: string | null; b: string | null; changed: boolean }

export function compareIngredients(a: readonly Ingredient[], b: readonly Ingredient[]): IngredientRow[] {
  const left = [...b], take = (test: (item: Ingredient) => boolean) => { const index = left.findIndex(test); return index < 0 ? null : left.splice(index, 1)[0]! }
  const name = (item: Ingredient) => item.name.trim().toLowerCase()
  const pairs = a.map(item => ({ a: item, b: take(other => other.id === item.id) }))
  const rows = pairs.map(pair => ({ a: pair.a, b: pair.b ?? take(other => name(other) === name(pair.a)) }))
  return [...rows, ...left.map(item => ({ a: null, b: item }))].map(row => ({
    ...row, name: (row.b ?? row.a)!.name, before: row.a && row.b && row.a.name !== row.b.name ? row.a.name : null,
    changed: !row.a || !row.b || row.a.name !== row.b.name || row.a.grams !== row.b.grams || (row.a.starterHydration ?? 100) !== (row.b.starterHydration ?? 100),
  }))
}
/** Lines up equal steps first (longest common sequence), then pairs what is left between them. */
export function compareSteps(a: readonly string[], b: readonly string[]): StepRow[] {
  const size = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) size[i]![j] = a[i] === b[j] ? size[i + 1]![j + 1]! + 1 : Math.max(size[i + 1]![j]!, size[i]![j + 1]!)
  const rows: StepRow[] = []
  let i = 0, j = 0, onlyA: string[] = [], onlyB: string[] = []
  const flush = () => { for (let k = 0; k < Math.max(onlyA.length, onlyB.length); k++) rows.push({ a: onlyA[k] ?? null, b: onlyB[k] ?? null, changed: true }); onlyA = []; onlyB = [] }
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { flush(); rows.push({ a: a[i]!, b: b[j]!, changed: false }); i++; j++ }
    else if (j >= b.length || (i < a.length && size[i + 1]![j]! >= size[i]![j + 1]!)) onlyA.push(a[i++]!)
    else onlyB.push(b[j++]!)
  }
  flush()
  return rows
}
export function versionFacts(content: RecipeContent): [string, string][] {
  const dough = shares(content.ingredients), percent = (value: number | null) => value === null ? 'None' : `${value.toFixed(1)}%`
  return [
    ['Name', content.title], ['Makes', content.yieldText || 'Not set'], ['Hydration', percent(dough.hydration)], ['Salt', percent(dough.salt)], ['Flour from the starter', percent(dough.starterFlour)],
    ['Oven', content.ovenC === null ? 'Not set' : `${content.ovenC}°C`], ['Total time', content.totalMinutes === null ? 'Not set' : formatMinutes(content.totalMinutes)], ['Difficulty', content.difficulty],
  ]
}
export function versionResults(versionId: string, bakes: readonly Bake[]) {
  const done = bakes.filter(bake => bake.versionId === versionId && bake.status === 'finished'), rated = done.filter(bake => bake.rating !== null)
  return { bakes: done.length, rated: rated.length, average: rated.length ? rated.reduce((total, bake) => total + bake.rating!, 0) / rated.length : null }
}
