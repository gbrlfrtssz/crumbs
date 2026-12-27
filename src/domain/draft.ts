// Turns the text people type into a checked recipe, and a recipe back into text.
import {
  newId, nowIso, type LibraryItem, type RecipeContent, type RecipeDraft, type RecipeMeta,
} from '../models/recipe'
import { DEFAULT_STARTER_HYDRATION } from './bakers'
import { parseNumber } from './format'

export const NEW_DRAFT_ID = 'new'

export function blankDraft(): RecipeDraft {
  const row = (kind: 'flour' | 'water' | 'salt') =>
    ({ id: newId(), name: '', grams: '', kind, kindChosen: false, starterHydration: '100' })
  return {
    id: NEW_DRAFT_ID, updatedAt: nowIso(), title: '', description: '', category: 'Sourdough', tags: '',
    difficulty: 'Easy', hours: '', minutes: '', oven: '', yieldText: '', note: '',
    ingredients: [row('flour'), row('water'), row('salt')],
    steps: [{ id: newId(), text: '' }, { id: newId(), text: '' }],
  }
}

export function draftFrom({ recipe, version: { content } }: LibraryItem): RecipeDraft {
  return {
    id: recipe.id, updatedAt: nowIso(), title: content.title, description: content.description,
    category: recipe.category, tags: recipe.tags.join(', '), difficulty: content.difficulty,
    hours: content.totalMinutes === null ? '' : String(Math.floor(content.totalMinutes / 60)),
    minutes: content.totalMinutes === null ? '' : String(content.totalMinutes % 60),
    oven: content.ovenC === null ? '' : String(content.ovenC), yieldText: content.yieldText, note: '',
    ingredients: content.ingredients.map(i => ({
      id: i.id, name: i.name, grams: i.grams === null ? '' : String(i.grams), kind: i.kind, kindChosen: true,
      asNeeded: i.grams === null, part: i.part ?? null,
      starterHydration: String(i.starterHydration ?? DEFAULT_STARTER_HYDRATION),
    })),
    steps: content.steps.map(step => ({ ...step })),
  }
}

export type DraftResult =
  | { ok: true; content: RecipeContent; meta: RecipeMeta; note: string }
  | { ok: false; errors: string[] }

export function readDraft(draft: RecipeDraft, previous?: RecipeContent): DraftResult {
  const errors: string[] = []
  const optional = (text: string, label: string, max: number) => {
    if (!text.trim()) return null
    const value = parseNumber(text)
    if (value === null) errors.push(`${label} must be a number.`)
    else if (value > max) errors.push(`${label} is too high. The limit is ${max.toLocaleString('en-AU')}.`)
    return value
  }
  const title = draft.title.trim()
  if (!title) errors.push('Add a recipe name.')

  const rows = draft.ingredients.filter(row => row.name.trim() || row.grams.trim())
  if (!rows.length) errors.push('Add at least one ingredient.')
  const ingredients = rows.map(row => {
    const name = row.name.trim()
    const grams = row.asNeeded ? null : parseNumber(row.grams) ?? 0
    if (!name) errors.push('One ingredient has a weight but no name.')
    else if (grams !== null && (!(grams > 0) || grams > 1_000_000)) errors.push(`${name} needs a weight above 0, or mark it as needed.`)
    const hydration = row.kind === 'starter' ? parseNumber(row.starterHydration) : null
    if (row.kind === 'starter' && (hydration === null || hydration < 1 || hydration > 1000)) {
      errors.push(`Check the hydration of ${name || 'the starter'}. It must be between 1 and 1,000%.`)
    }
    // The source text only stays true while the name and weight are untouched.
    const before = previous?.ingredients.find(i => i.id === row.id && i.name === name && i.grams === grams)
    return {
      id: row.id, name, grams, kind: row.kind,
      ...(hydration === null ? {} : { starterHydration: hydration }),
      ...(before?.originalText ? { originalText: before.originalText } : {}),
      conversion: before?.conversion ?? 'exact' as const,
      ...(row.part?.trim() ? { part: row.part.trim() } : {}),
    }
  })

  const steps = draft.steps.map(step => ({ id: step.id, text: step.text.trim() })).filter(step => step.text)
  if (!steps.length) errors.push('Add at least one step.')

  const hours = optional(draft.hours, 'Hours', 1000) ?? 0
  const minutes = optional(draft.minutes, 'Minutes', 60_000) ?? 0
  // Optional: an empty or zero time is stored as "not set".
  const totalMinutes = Math.round(hours * 60 + minutes) || null
  const ovenC = optional(draft.oven, 'Oven temperature', 1000)

  if (errors.length) return { ok: false, errors: [...new Set(errors)] }
  const tags = [...new Set(draft.tags.split(',').map(tag => tag.trim().toLowerCase().slice(0, 30).trim()).filter(Boolean))].slice(0, 12)
  return {
    ok: true, note: draft.note.trim(), meta: { category: draft.category, tags },
    content: {
      title, description: draft.description.trim(), difficulty: draft.difficulty, totalMinutes, ovenC,
      yieldText: draft.yieldText.trim(), ingredients, steps,
    },
  }
}

const comparable = (content: RecipeContent) => JSON.stringify([
  content.title, content.description, content.difficulty, content.totalMinutes, content.ovenC, content.yieldText,
  content.ingredients.map(i => [i.name, i.grams, i.kind, i.starterHydration ?? null, i.originalText ?? null, i.conversion, i.part ?? null]),
  content.steps.map(step => step.text),
])
export const sameContent = (a: RecipeContent, b: RecipeContent) => comparable(a) === comparable(b)
