import { z } from 'zod'
import { CATEGORIES, contentSchema } from './recipe'

const uuid = z.uuid()
const date = z.iso.datetime()
const minutes = z.number().min(0).max(100_000)

export const bakeStepSchema = z.object({
  id: uuid, text: z.string().max(4000),
  /** Current estimate. Null when the recipe gives no time. */
  minutes: minutes.nullable(),
  /** What the recipe said at the start. Never changed. */
  recipeMinutes: minutes.nullable(),
  startedAt: date.nullable(), doneAt: date.nullable(),
}).strict()

const stars = z.number().int().min(1).max(5).nullable()
export const reviewSchema = z.object({
  crust: stars, texture: stars, flavour: stars, structure: stars, fermentation: stars, appearance: stars,
  worked: z.string().max(2000), didnt: z.string().max(2000), change: z.string().max(2000),
}).strict()
export type Review = z.infer<typeof reviewSchema>
export const EMPTY_REVIEW: Review = { crust: null, texture: null, flavour: null, structure: null, fermentation: null, appearance: null, worked: '', didnt: '', change: '' }
export const MORE_PHOTOS = 5

export const bakeSchema = z.object({
  id: uuid, ownerId: z.string().min(1).max(80), deviceId: uuid, revision: z.number().int().min(1), createdAt: date, updatedAt: date,
  recipeId: uuid, versionId: uuid, category: z.enum(CATEGORIES),
  /** The recipe with the amounts used, copied so later edits cannot change this record. */
  content: contentSchema, scaled: z.boolean(), starterId: uuid.nullable(),
  status: z.enum(['active', 'finished', 'stopped']), startedAt: date, finishedAt: date.nullable(),
  current: z.number().int().min(0), steps: z.array(bakeStepSchema).min(1).max(100),
  /** Every change to an estimate: what, when, why and who. */
  changes: z.array(z.object({
    at: date, stepId: uuid, from: minutes.nullable(), to: minutes.nullable(), reason: z.string().max(300), actor: z.enum(['user', 'system']),
  }).strict()).max(2000),
  rating: z.number().int().min(1).max(5).nullable(), result: z.string().max(4000), photoId: uuid.nullable(),
  // Later additions. Bakes from before them do not have these fields.
  /** Which product was used for an ingredient (0.7.0). */
  used: z.array(z.object({ ingredientId: uuid, pantryId: uuid }).strict()).max(100).optional(),
  /** Equipment used (0.8.0). */
  equipment: z.array(uuid).max(60).optional(),
  /** Detailed marks and lessons (0.9.0). */
  review: reviewSchema.optional(),
  morePhotos: z.array(uuid).max(MORE_PHOTOS).optional(),
}).strict()

export type BakeStep = z.infer<typeof bakeStepSchema>
export type Bake = z.infer<typeof bakeSchema>

export interface Timer {
  id: string; bakeId: string; stepId: string; label: string; minutes: number; createdAt: string
  /** The moment it ends, not a countdown, so closing the app changes nothing. */
  endsAt: number | null
  /** Only while paused. */
  leftMs: number | null
}
