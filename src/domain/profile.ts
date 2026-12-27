// Patterns in the user's own bakes. A pattern is never called confirmed: bakes are few, and
// several things change at once. Small samples are named as such or left out.
import type { Finding } from './certainty'
import { ASPECT_KEYS, ASPECTS, type Aspect, type BakeFacts } from './history'

const mean = (values: readonly number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
const median = (values: readonly number[]) => { const sorted = [...values].sort((a, b) => a - b), middle = sorted.length >> 1; return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2 }

/** How often a random split of the same marks gives a gap at least this big. */
export function chance(a: readonly number[], b: readonly number[]): number {
  const all = [...a, ...b], total = all.reduce((x, y) => x + y, 0), size = a.length, others = b.length
  const gap = Math.abs(mean(a)! - mean(b)!) - 1e-9
  const wide = (sum: number) => Math.abs(sum / size - (total - sum) / others) >= gap
  let ways = 1
  for (let index = 0; index < size; index++) ways = ways * (all.length - index) / (index + 1)
  if (ways <= 20_000) {
    let hits = 0, count = 0
    const walk = (start: number, left: number, sum: number) => {
      if (!left) { count++; if (wide(sum)) hits++; return }
      for (let index = start; index <= all.length - left; index++) walk(index + 1, left - 1, sum + all[index]!)
    }
    walk(0, size, 0)
    return hits / count
  }
  let seed = 7, hits = 0
  const random = () => { seed = (seed * 48_271) % 2_147_483_647; return seed / 2_147_483_647 }
  for (let turn = 0; turn < 5000; turn++) {
    const pool = [...all]
    let sum = 0
    for (let index = 0; index < size; index++) { const pick = index + Math.floor(random() * (pool.length - index)); [pool[index], pool[pick]] = [pool[pick]!, pool[index]!]; sum += pool[index]! }
    if (wide(sum)) hits++
  }
  return hits / 5000
}

export const LEAST = 3, ENOUGH = 4
const SMALLEST_GAP = 0.5
type Outcome = 'overall' | Aspect
const marks = (item: BakeFacts, outcome: Outcome) => outcome === 'overall' ? item.bake.rating : item.bake.review?.[outcome] ?? null

function compare(yes: BakeFacts[], no: BakeFacts[], outcome: Outcome, title: (better: boolean) => string, groups: string): (Finding & { weight: number }) | null {
  const a = yes.flatMap(item => marks(item, outcome) ?? []), b = no.flatMap(item => marks(item, outcome) ?? [])
  if (a.length < LEAST || b.length < LEAST) return null
  const gap = mean(a)! - mean(b)!, odds = chance(a, b)
  if (Math.abs(gap) < SMALLEST_GAP || odds >= 0.2) return null
  const strong = odds < 0.05 && a.length >= ENOUGH && b.length >= ENOUGH
  return { title: title(gap > 0), certainty: strong ? 'suggested' : 'uncertain', weight: strong ? 1 - odds : -odds,
    detail: `${outcome === 'overall' ? 'Overall marks' : `Marks for ${ASPECTS[outcome].toLowerCase()}`} average ${mean(a)!.toFixed(1)} against ${mean(b)!.toFixed(1)} (${groups}, ${a.length} and ${b.length} bakes). ${strong ? 'It is unlikely to be only luck, but other things may have changed too.' : 'It may well be luck. More bakes will tell.'}` }
}

export function patterns(facts: readonly BakeFacts[]): Finding[] {
  const done = facts.filter(item => item.bake.status === 'finished'), found: ((Finding & { weight: number }) | null)[] = []
  const split = (value: (item: BakeFacts) => number | null, outcomes: Outcome[], title: (limit: string, better: boolean) => string, show: (value: number) => string) => {
    const known = done.filter(item => value(item) !== null && item.bake.rating !== null)
    if (known.length < LEAST * 2) return
    const limit = median(known.map(item => value(item)!)), high = known.filter(item => value(item)! > limit), low = known.filter(item => value(item)! <= limit)
    for (const outcome of outcomes) found.push(compare(high, low, outcome, better => title(show(limit), better), `above and up to ${show(limit)}`))
  }
  split(item => item.hydration, ['overall', 'structure'], (limit, better) => `You rate doughs ${better ? 'above' : 'up to'} ${limit} hydration higher`, value => `${value.toFixed(0)}%`)
  split(item => item.doughC, ['overall', 'fermentation'], (limit, better) => `You rate bakes with dough ${better ? 'warmer than' : 'at or below'} ${limit} higher`, value => `${value.toFixed(1)}°C`)
  split(item => item.riseMinutes !== null && item.riseRecipe ? item.riseMinutes / item.riseRecipe * 100 : null, ['overall', 'structure'], (limit, better) => `You rate bakes that rose ${better ? 'longer' : 'no longer'} than ${limit} of the recipe time higher`, value => `${value.toFixed(0)}%`)
  const each = (names: (item: BakeFacts) => string[], outcomes: Outcome[], title: (name: string, better: boolean) => string) => {
    const known = done.filter(item => names(item).length)
    for (const name of new Set(known.flatMap(names))) {
      const yes = known.filter(item => names(item).includes(name)), no = known.filter(item => !names(item).includes(name))
      for (const outcome of outcomes) found.push(compare(yes, no, outcome, better => title(name, better), 'with and without'))
    }
  }
  each(item => item.flours, ['overall', 'flavour'], (name, better) => `Bakes with ${name} get ${better ? 'higher' : 'lower'} marks`)
  each(item => item.equipment, ['overall', 'crust'], (name, better) => `Bakes with ${name} get ${better ? 'higher' : 'lower'} marks`)
  return found.filter(item => item !== null).sort((a, b) => b.weight - a.weight).slice(0, 8).map(({ weight: _, ...item }) => item)
}

export interface Profile {
  finished: number; rated: number; recipes: number; average: number | null; recent: number | null; earlier: number | null
  aspects: { key: Aspect; average: number; count: number }[]
  hydration: [number, number] | null; doughC: number | null; risePace: number | null
  flours: [string, number][]; equipment: [string, number][]; missing: string[]
}
export function profileOf(facts: readonly BakeFacts[]): Profile {
  const done = facts.filter(item => item.bake.status === 'finished'), rated = done.filter(item => item.bake.rating !== null)
  const count = (names: string[]) => [...names.reduce((map, name) => map.set(name, (map.get(name) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1])
  const hydration = done.flatMap(item => item.hydration ?? []), pace = done.flatMap(item => item.riseMinutes !== null && item.riseRecipe ? item.riseMinutes / item.riseRecipe * 100 : [])
  const missing: string[] = [], lacks = (test: (item: BakeFacts) => boolean) => done.filter(item => !test(item)).length
  if (done.length) {
    if (lacks(item => item.bake.rating !== null)) missing.push(`${lacks(item => item.bake.rating !== null)} of ${done.length} bakes have no rating.`)
    if (lacks(item => item.doughC !== null)) missing.push(`${lacks(item => item.doughC !== null)} of ${done.length} have no dough temperature.`)
    if (lacks(item => item.flours.length > 0)) missing.push(`${lacks(item => item.flours.length > 0)} of ${done.length} do not say which flour was used.`)
  }
  return {
    finished: done.length, rated: rated.length, recipes: new Set(done.map(item => item.bake.recipeId)).size, average: mean(rated.map(item => item.bake.rating!)),
    recent: rated.length >= 6 ? mean(rated.slice(0, 3).map(item => item.bake.rating!)) : null, earlier: rated.length >= 6 ? mean(rated.slice(3).map(item => item.bake.rating!)) : null,
    aspects: ASPECT_KEYS.flatMap(key => { const values = done.flatMap(item => item.bake.review?.[key] ?? []); return values.length ? [{ key, average: mean(values)!, count: values.length }] : [] }),
    hydration: hydration.length ? [Math.min(...hydration), Math.max(...hydration)] : null, doughC: mean(done.flatMap(item => item.doughC ?? [])), risePace: pace.length ? median(pace) : null,
    flours: count(done.flatMap(item => item.flours)), equipment: count(done.flatMap(item => item.equipment)), missing,
  }
}
