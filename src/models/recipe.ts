import { z } from 'zod'
import type { NoticeSettings } from '../domain/notices'
import type { Units } from '../domain/units'

export const CATEGORIES = ['Sourdough', 'Flatbread', 'Pizza', 'Rolls & bagels', 'Enriched', 'Sweets'] as const
export const DIFFICULTIES = ['Easy', 'Medium', 'Hard'] as const
export const INGREDIENT_KINDS = {
  flour: 'Flour', water: 'Water', starter: 'Starter', milk: 'Milk', egg: 'Egg',
  salt: 'Salt', yeast: 'Yeast', fat: 'Fat', sugar: 'Sugar', other: 'Other',
} as const

export type Category = (typeof CATEGORIES)[number]
export type Difficulty = (typeof DIFFICULTIES)[number]
export type IngredientKind = keyof typeof INGREDIENT_KINDS

const kinds = Object.keys(INGREDIENT_KINDS) as [IngredientKind, ...IngredientKind[]]
const uuid = z.uuid()
const date = z.iso.datetime()
const filled = (max: number) => z.string().max(max).refine(value => value.trim().length > 0, 'Cannot be empty')

export const ingredientSchema = z.object({
  id: uuid,
  name: filled(120),
  /** Null means "as needed": listed, but left out of every calculation. */
  grams: z.number().positive().max(1_000_000).nullable(),
  kind: z.enum(kinds),
  /** Only for starters: water as a percentage of flour. */
  starterHydration: z.number().min(1).max(1000).optional(),
  /** The amount as written in the source, when the recipe was imported. */
  originalText: z.string().max(200).optional(),
  conversion: z.enum(['exact', 'approximate']),
  /** The part of the recipe it belongs to, such as "For the crust". */
  part: filled(80).optional(),
}).strict()

export const stepSchema = z.object({ id: uuid, text: filled(4000) }).strict()

export const contentSchema = z.object({
  title: filled(120),
  description: z.string().max(300),
  difficulty: z.enum(DIFFICULTIES),
  totalMinutes: z.number().int().min(1).max(100_000).nullable(),
  ovenC: z.number().min(0).max(1000).nullable(),
  yieldText: z.string().max(60),
  ingredients: z.array(ingredientSchema).min(1).max(100),
  steps: z.array(stepSchema).min(1).max(100),
}).strict()

/** Fields every record carries so sync and multi-user can be added without a rewrite. */
const base = {
  id: uuid, ownerId: z.string().min(1).max(80), deviceId: uuid,
  revision: z.number().int().min(1), createdAt: date, updatedAt: date, deletedAt: date.nullable(),
}

export const recipeSchema = z.object({
  ...base,
  category: z.enum(CATEGORIES),
  tags: z.array(filled(30)).max(12),
  favourite: z.boolean(),
  photoId: uuid.nullable(),
  originalVersionId: uuid,
  currentVersionId: uuid,
}).strict()

export const versionSchema = z.object({
  id: uuid, recipeId: uuid, ownerId: z.string().min(1).max(80), deviceId: uuid,
  number: z.number().int().min(1), createdAt: date, note: z.string().max(120), content: contentSchema,
  /** Tried beside the current version. It only becomes current when the user says so (0.11.0). */
  experiment: z.boolean().optional(), basedOn: uuid.optional(),
}).strict()

export const auditSchema = z.object({
  id: uuid, at: date, actor: z.enum(['user', 'system']), action: z.string().max(60),
  entityId: z.string().max(80), reason: z.string().max(300),
}).strict()

export const IMPORT_ORIGINS = { text: 'Pasted text', pdf: 'PDF', photo: 'Photo, read by Claude', ai: 'AI draft, not tested' } as const
export type ImportOrigin = keyof typeof IMPORT_ORIGINS

/** Where an imported recipe came from, word for word. Never changed after saving. */
export const importSourceSchema = z.object({
  id: uuid, recipeId: uuid, importedAt: date, origin: z.enum(Object.keys(IMPORT_ORIGINS) as [ImportOrigin, ...ImportOrigin[]]),
  text: z.string().min(1).max(60_000), cups: z.enum(['au', 'us']),
  warnings: z.array(z.object({ title: z.string().max(120), detail: z.string().max(4000) }).strict()).max(60),
}).strict()
export type ImportSource = z.infer<typeof importSourceSchema>
export type ImportWarning = ImportSource['warnings'][number]

export type Ingredient = z.infer<typeof ingredientSchema>
export type RecipeContent = z.infer<typeof contentSchema>
export type Recipe = z.infer<typeof recipeSchema>
export type RecipeVersion = z.infer<typeof versionSchema>
export type AuditEntry = z.infer<typeof auditSchema>

export interface RecipeMeta { category: Category; tags: string[] }
export interface LibraryItem { recipe: Recipe; version: RecipeVersion }

export interface Media {
  id: string; kind: 'photo'; mime: 'image/jpeg'; width: number; height: number
  bytes: number; createdAt: string; data: ArrayBuffer
}

export interface DraftIngredient {
  id: string; name: string; grams: string; kind: IngredientKind; kindChosen: boolean; starterHydration: string
  asNeeded?: boolean
  /** Null or missing means no part. An empty string is a part still being named. */
  part?: string | null
}
export interface RecipeDraft {
  /** The recipe id, or "new". */
  id: string; updatedAt: string
  title: string; description: string; category: Category; tags: string; difficulty: Difficulty
  hours: string; minutes: string; oven: string; yieldText: string; note: string
  ingredients: DraftIngredient[]; steps: { id: string; text: string }[]
  /** Only for an experiment: the version it starts from. */
  basedOn?: string
}

export interface Settings {
  id: 'local'; deviceId: string; appVersion: string; units: Units
  sidebarCollapsed: boolean; lastBackupAt: string | null; createdAt: string
  /** How Ask Crumbs explains things. Expert when missing. */
  askMode?: 'expert' | 'child'
  /** Use past bakes to estimate step times. On when missing. */
  learn?: boolean
  notices?: NoticeSettings
}

export const newId = () => crypto.randomUUID()
export const nowIso = () => new Date().toISOString()
