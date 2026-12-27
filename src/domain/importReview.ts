// The review between a source and the library: editable fields, separate warnings, checked result.
import {
  newId, nowIso, type Category, type ImportOrigin, type ImportWarning, type IngredientKind, type RecipeContent, type RecipeDraft,
} from '../models/recipe'
import { DEFAULT_STARTER_HYDRATION, summarise } from './bakers'
import { blankDraft, readDraft, type DraftResult } from './draft'
import { parseNumber } from './format'
import { likelyCups, readIngredient, readRecipe, splitLines, type AmountState, type Cups } from './importText'

export const IMPORT_DRAFT_ID = 'import'
export interface ReviewRow {
  id: string; raw: string; line: number; name: string; grams: string; kind: IngredientKind; state: AmountState; why: string
  part: string | null; asNeeded: boolean; edited: boolean; starterHydration: string
}
export interface ImportDraft {
  id: typeof IMPORT_DRAFT_ID; updatedAt: string; origin: ImportOrigin; text: string; cups: Cups
  title: string; description: string; category: Category; tags: string; yieldText: string; hours: string; minutes: string; oven: string
  ovenFromF: number | null; rows: ReviewRow[]; steps: { id: string; text: string; line: number | null }[]
  unused: { text: string; line: number }[]
}

const READER = /^\s*\[Crumbs Reader: (photo|AI draft)\]\s*\n?/
/** Crumbs Reader puts its name on the first line, so a photo or an AI draft keeps its label. */
export function splitOrigin(pasted: string, origin: ImportOrigin): { origin: ImportOrigin; text: string } {
  const mark = pasted.match(READER)
  return mark ? { origin: mark[1] === 'photo' ? 'photo' : 'ai', text: pasted.replace(READER, '') } : { origin, text: pasted }
}

export function startReview(pasted: string, from: ImportOrigin): ImportDraft | null {
  const { origin, text } = splitOrigin(pasted, from)
  const cups = likelyCups(text)
  const read = readRecipe(text, cups)
  if (!read.ingredients.length && !read.steps.length) return null
  return {
    id: IMPORT_DRAFT_ID, updatedAt: nowIso(), origin, text, cups, title: read.title, description: read.description, category: read.category,
    tags: '', yieldText: read.yieldText, oven: read.ovenC === null ? '' : String(read.ovenC), ovenFromF: read.ovenFromF,
    hours: read.totalMinutes === null ? '' : String(Math.floor(read.totalMinutes / 60)),
    minutes: read.totalMinutes === null ? '' : String(read.totalMinutes % 60),
    rows: read.ingredients.map(item => ({
      ...item, id: newId(), grams: item.grams === null ? '' : String(item.grams), asNeeded: false, edited: false,
      starterHydration: String(DEFAULT_STARTER_HYDRATION),
    })),
    steps: read.steps.map(step => ({ ...step, id: newId() })), unused: read.unused,
  }
}

/** Reads the volumes again with another cup size. Weights the user typed stay. */
export function changeCups(draft: ImportDraft, cups: Cups): ImportDraft {
  return { ...draft, cups, rows: draft.rows.map(row => {
    if (row.edited || row.asNeeded) return row
    const { grams, state, why } = readIngredient(row.raw, cups)
    return { ...row, grams: grams === null ? '' : String(grams), state, why }
  }) }
}

export const rowState = (row: ReviewRow): AmountState | 'needed' | 'set' =>
  row.asNeeded ? 'needed' : !((parseNumber(row.grams) ?? 0) > 0) ? 'missing' : row.edited ? 'set' : row.state

const WORDS: [string, RegExp][] = [
  ['Salt', /\bsalt|\bsal\b/i], ['Yeast', /yeast|fermento/i], ['Sugar', /sugar|a[çc][uú]car/i], ['Honey', /honey|\bmel\b/i],
  ['Butter', /butter|manteiga/i], ['Oil', /\boil|[oó]leo|azeite/i], ['Milk', /\bmilk\b|\bleite\b/i], ['Egg', /\begg|\bovo|\bgema/i],
  ['Starter', /starter|levain|fermento natural/i], ['Water', /\bwater\b|água/i],
]

export const summariseReview = (draft: ImportDraft) => summarise(draft.rows.map(row => ({
  grams: row.asNeeded ? null : parseNumber(row.grams) || null, kind: row.kind, starterHydration: parseNumber(row.starterHydration) || DEFAULT_STARTER_HYDRATION,
  conversion: rowState(row) === 'approximate' ? 'approximate' as const : 'exact' as const,
})))

/** Notes about the source. They never change the recipe. */
export function reviewWarnings(draft: ImportDraft): ImportWarning[] {
  const warnings: ImportWarning[] = []
  const add = (title: string, detail: string) => warnings.push({ title, detail: detail.slice(0, 4000) })
  const method = draft.steps.map(step => step.text).join(' ')
  const dough = summariseReview(draft)
  const complete = draft.rows.every(row => rowState(row) !== 'missing')

  const said = draft.text.match(/(\d{2,3}(?:[.,]\d)?)\s*%\s*(?:hydration|de hidrata)|(?:hydration|hidrata[çc][aã]o)\s*:?\s*(\d{2,3}(?:[.,]\d)?)\s*%/i)
  if (said && dough.hydration !== null && complete) {
    const stated = Number((said[1] ?? said[2])!.replace(',', '.'))
    if (Math.abs(stated - dough.hydration) > 2) {
      add('Hydration does not match', `The source says ${stated}%. These ingredients give ${dough.estimated ? 'about ' : ''}${dough.hydration.toFixed(1)}%.`)
    }
  }
  if (draft.ovenFromF !== null) {
    add('Oven converted', `${draft.ovenFromF}°F became ${Math.round((draft.ovenFromF - 32) * 5 / 9 / 5) * 5}°C, rounded to the nearest 5.`)
  }
  if (/\bfan\b|convection|ventilado/i.test(draft.text)) add('Fan oven mentioned', 'The temperature may be for a fan-forced oven. Check it against yours.')

  const together = /everything|all (?:of )?the (?:remaining |other |dry )?ingredients|dry ingredients|todos os ingredientes/i.test(method)
  if (method.trim()) for (const [label, pattern] of WORDS) {
    const listed = draft.rows.some(row => pattern.test(row.name)), used = pattern.test(method)
    if (listed && !used && !together) add(`${label} is not in the method`, 'It is in the ingredients, but no step says when to add it.')
    if (!listed && used && label !== 'Water') add(`${label} is not in the ingredients`, 'A step mentions it. It may be missing from the list, or optional.')
  }
  if (dough.flour > 0 && complete) {
    const salt = draft.rows.reduce((total, row) => row.kind === 'salt' && !row.asNeeded ? total + (parseNumber(row.grams) ?? 0) : total, 0)
    const share = salt / dough.flour * 100
    if (share > 3) add('A lot of salt', `${share.toFixed(1)}% of the flour weight. Around 2% is usual for bread.`)
  }
  if (draft.unused.length) add('Lines kept out of the recipe', draft.unused.map(item => item.text).join(' / '))
  return warnings
}

export function readReview(draft: ImportDraft): DraftResult {
  const form: RecipeDraft = {
    ...blankDraft(), title: draft.title, description: draft.description, category: draft.category, tags: draft.tags, yieldText: draft.yieldText,
    hours: draft.hours, minutes: draft.minutes, oven: draft.oven, difficulty: 'Medium',
    ingredients: draft.rows.map(row => ({ ...row, kindChosen: true })), steps: draft.steps.map(({ id, text }) => ({ id, text })),
  }
  const result = readDraft(form)
  const errors = result.ok ? [] : result.errors
  if ([draft.title, ...draft.rows.map(row => row.name), ...draft.steps.map(step => step.text)].some(text => text.includes('[?]'))) {
    errors.push('Some words are marked [?] because the photo was not clear. Fix or remove them.')
  }
  if (!result.ok || errors.length) return { ok: false, errors }
  const rows = new Map(draft.rows.map(row => [row.id, row]))
  const content: RecipeContent = { ...result.content, ingredients: result.content.ingredients.map(item => {
    const row = rows.get(item.id)!
    const state = rowState(row)
    return {
      ...item, conversion: state === 'approximate' ? 'approximate' : 'exact',
      ...(state === 'exact' && !row.why ? {} : { originalText: row.raw }),
    }
  }) }
  return { ...result, content }
}

export { splitLines }
