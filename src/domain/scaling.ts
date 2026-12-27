// Recipe scaling. The original amounts are only read. A result is a new list, never an edit.
import type { Ingredient, RecipeContent } from '../models/recipe'
import { DEFAULT_STARTER_HYDRATION, EGG_GRAMS, splitStarter, summarise } from './bakers'

export type RoundingStep = 0.1 | 1 | 5
export interface ScaleState {
  factor: number
  /** How many loaves, bases or trays to make. */
  pieces: number
  /** Ingredient id to a weight that must not move. */
  locks: Record<string, number>
  /** Target hydration. Only the water changes to reach it. */
  hydration: number | null
  step: RoundingStep
  /** One of the user's starters. Its hydration replaces the one in the recipe. */
  starter?: { id: string; hydration: number } | null
}
export interface ScaledIngredient extends Ingredient {
  originalGrams: number | null
  locked: boolean
  setByHydration: boolean
  /** The other ingredients already bring more water than the target. */
  unreachable: boolean
}

const PLURALS: Record<string, string> = { loaf: 'loaves', tray: 'trays', batch: 'batches' }

export function readYield(text: string): { count: number; word: string } {
  const match = text.match(/^\D{0,20}?(\d{1,3})(?!\d)\s*(.*)$/)
  const count = match ? Number(match[1]) : 1
  return { count: count >= 1 && count <= 500 ? count : 1, word: match?.[2]?.trim() || (match ? '' : text.trim()) }
}
/** Rewrites "1 loaf" as "3 loaves". Text without a number gets one in front. */
export function writeYield(text: string, pieces: number) {
  const { count, word } = readYield(text)
  let name = word
  if (/^[a-z]+$/i.test(word) && (count === 1) !== (pieces === 1)) {
    const lower = word.toLowerCase(), known = Object.entries(PLURALS)
    name = pieces === 1
      ? known.find(([, plural]) => plural === lower)?.[0] ?? word.replace(/s$/i, '')
      : PLURALS[lower] ?? (/s$/i.test(word) ? word : `${word}s`)
  }
  return `${pieces} ${name || (pieces === 1 ? 'piece' : 'pieces')}`.slice(0, 60)
}

export const originalScale = (content: RecipeContent): ScaleState =>
  ({ factor: 1, pieces: readYield(content.yieldText).count, locks: {}, hydration: null, step: 1 })

export const isOriginal = (content: RecipeContent, state: ScaleState) => state.factor === 1 && state.hydration === null && !state.starter
  && content.ingredients.every(item => state.locks[item.id] === undefined || state.locks[item.id] === item.grams)

const tidy = (value: number) => Math.round(value * 1000) / 1000
/** Small weights keep one decimal: a gram matters for yeast and salt. */
export const roundWeight = (grams: number, step: RoundingStep) => {
  const unit = grams < 10 ? 0.1 : step
  return tidy(Math.max(unit, Math.round(grams / unit) * unit))
}

function amounts(content: RecipeContent, state: ScaleState, rounded: boolean): ScaledIngredient[] {
  const rows: ScaledIngredient[] = content.ingredients.map(item => {
    const locked = item.grams !== null && state.locks[item.id] !== undefined
    return {
      ...item, ...(item.kind === 'starter' && state.starter ? { starterHydration: state.starter.hydration } : {}),
      originalGrams: item.grams, locked, setByHydration: false, unreachable: false,
      grams: item.grams === null ? null : locked ? state.locks[item.id]! : item.grams * state.factor,
    }
  })
  const water = state.hydration === null ? -1 : rows.findIndex(row => row.kind === 'water' && row.grams !== null)
  if (water >= 0) {
    // Any other plain water keeps its scaled amount and counts towards the target.
    const others = summarise(rows.filter((_, index) => index !== water))
    const needed = others.flour * state.hydration! / 100 - others.water
    rows[water] = { ...rows[water]!, grams: Math.max(0.1, needed), locked: false, setByHydration: true, unreachable: needed <= 0 }
  }
  return rounded ? rows.map(row => row.grams === null || row.locked ? row : { ...row, grams: roundWeight(row.grams, state.step) }) : rows
}
export const scaleIngredients = (content: RecipeContent, state: ScaleState) => amounts(content, state, true)

/** The factor that gives a total weight with the locks and hydration target in place, or null. */
export function factorForTotal(content: RecipeContent, state: ScaleState, total: number): number | null {
  const weigh = (factor: number) => summarise(amounts(content, { ...state, factor }, false)).total
  let low = 1e-4, high = 1000
  if (!(total > weigh(low)) || total > weigh(high)) return null
  for (let turn = 0; turn < 70; turn++) {
    const middle = (low + high) / 2
    if (weigh(middle) < total) low = middle
    else high = middle
  }
  return (low + high) / 2
}

export interface ScaleNote { title: string; detail: string; wholeEggs?: { id: string; count: number } }

const starterFlour = (items: readonly Ingredient[]) => items.reduce((total, item) =>
  item.kind === 'starter' && item.grams !== null ? total + splitStarter(item.grams, item.starterHydration).flour : total, 0)
const weightOf = (items: readonly Ingredient[], kind: Ingredient['kind']) =>
  items.reduce((total, item) => item.kind === kind ? total + (item.grams ?? 0) : total, 0)

export function shares(items: readonly Ingredient[]) {
  const dough = summarise(items)
  const share = (grams: number) => dough.flour > 0 && grams > 0 ? grams / dough.flour * 100 : null
  return { ...dough, starterFlour: share(starterFlour(items)), salt: share(weightOf(items, 'salt')), yeast: share(weightOf(items, 'yeast')) }
}

/** What the new amounts mean for the bake. Facts are numbers; effects are worded as likely. */
export function scaleNotes(content: RecipeContent, state: ScaleState, scaled: readonly ScaledIngredient[], sweets: boolean): ScaleNote[] {
  const before = shares(content.ingredients), after = shares(scaled), notes: ScaleNote[] = []
  const percent = (value: number) => `${value.toFixed(1)}%`
  if (!sweets && before.hydration !== null && after.hydration !== null && Math.abs(after.hydration - before.hydration) >= 1) {
    const up = after.hydration > before.hydration
    notes.push({ title: `Hydration went ${up ? 'up' : 'down'}`, detail: `${percent(before.hydration)} to ${percent(after.hydration)}. The dough is likely to feel ${up ? 'softer and stickier' : 'firmer'}.` })
  }
  if (before.starterFlour !== null && after.starterFlour !== null && Math.abs(after.starterFlour / before.starterFlour - 1) > 0.1) {
    const more = after.starterFlour > before.starterFlour
    notes.push({ title: `${more ? 'More' : 'Less'} starter for the flour`, detail: `${percent(before.starterFlour)} of the flour came from the starter, now ${percent(after.starterFlour)}. Fermentation is likely to be ${more ? 'faster' : 'slower'}.` })
  }
  if (before.yeast !== null && after.yeast !== null && Math.abs(after.yeast / before.yeast - 1) > 0.1) {
    const more = after.yeast > before.yeast
    notes.push({ title: `${more ? 'More' : 'Less'} yeast for the flour`, detail: `${percent(before.yeast)} of the flour weight, now ${percent(after.yeast)}. Rising is likely to be ${more ? 'faster' : 'slower'}.` })
  }
  if (before.salt !== null && after.salt !== null && Math.abs(after.salt - before.salt) >= 0.3) {
    notes.push({ title: `${after.salt > before.salt ? 'More' : 'Less'} salt for the flour`, detail: `Salt went from ${percent(before.salt)} to ${percent(after.salt)} of the flour weight.` })
  }
  const pieceBefore = before.total / readYield(content.yieldText).count, pieceAfter = after.total / state.pieces
  if (pieceBefore > 0 && Math.abs(pieceAfter / pieceBefore - 1) > 0.1) {
    const heavier = pieceAfter > pieceBefore
    notes.push({ title: 'Baking time may change', detail: `Each piece is ${heavier ? 'heavier' : 'lighter'} than in the original. The oven and times stay as written, so check ${heavier ? 'later' : 'earlier'} than they say.` })
  }
  for (const row of scaled) {
    if (row.unreachable) notes.push({ title: 'That hydration cannot be reached', detail: 'The other ingredients already bring more water than this.' })
    if (row.kind !== 'egg' || row.grams === null || !/^(?:large |medium |small )?eggs?\b|ovos?\b/i.test(row.name)) continue
    const eggs = row.grams / EGG_GRAMS, count = Math.max(1, Math.round(eggs))
    if (Math.abs(eggs - count) > 0.08) {
      notes.push({ title: 'Not a whole number of eggs', detail: `${tidy(row.grams)} g is about ${eggs.toFixed(1)} eggs. Beat and weigh them, or use whole eggs.`, wholeEggs: { id: row.id, count } })
    }
  }
  return notes
}

/** The scaled recipe as content for a new version. Source wording is left behind: it no longer matches. */
export function scaledContent(content: RecipeContent, state: ScaleState): RecipeContent {
  return {
    ...content, yieldText: writeYield(content.yieldText, state.pieces),
    ingredients: scaleIngredients(content, state).map(({ originalGrams, locked, setByHydration: _s, unreachable: _u, originalText, ...item }) => ({
      ...item, conversion: locked ? 'exact' as const : item.conversion, ...(item.grams === originalGrams && originalText ? { originalText } : {}),
    })),
  }
}
export const usedStarterHydration = (content: RecipeContent) =>
  content.ingredients.find(item => item.kind === 'starter')?.starterHydration ?? DEFAULT_STARTER_HYDRATION
