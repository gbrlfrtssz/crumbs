import { z } from 'zod'

const uuid = z.uuid()
const date = z.iso.datetime()
const owner = { ownerId: z.string().min(1).max(80), deviceId: uuid }
const weight = z.number().min(0).max(100_000)
const temperature = z.number().min(-5).max(60)

export const starterSchema = z.object({
  id: uuid, ...owner, revision: z.number().int().min(1), createdAt: date, updatedAt: date, deletedAt: date.nullable(),
  name: z.string().max(80).refine(value => value.trim().length > 0),
  flour: z.string().max(200),
  /** Usual feed, in parts: starter, flour, water. */
  ratio: z.object({ starter: z.number().positive().max(100), flour: z.number().positive().max(100), water: z.number().positive().max(200) }).strict(),
  roomC: temperature,
  feedEveryHours: z.number().min(1).max(24 * 60),
  fridgeEveryDays: z.number().int().min(1).max(90),
  /** Set while it is in the fridge. */
  fridgeSince: date.nullable(),
  /** Set from leaving the fridge until the user says it is active again. */
  reactivatingSince: date.nullable(),
  notes: z.string().max(2000),
}).strict()

export const feedingSchema = z.object({
  id: uuid, ...owner, starterId: uuid, at: date, createdAt: date,
  starterGrams: weight, flourGrams: weight, waterGrams: weight, flour: z.string().max(200),
  tempC: temperature.nullable(), startHeightMm: z.number().positive().max(1000).nullable(), note: z.string().max(1000),
  /** A correction points to the record it replaces. Both are kept. */
  replaces: uuid.nullable(), cancelled: z.boolean(),
}).strict()

export const BUBBLES = ['None', 'A few', 'Many'] as const
export const CONSISTENCIES = ['Stiff', 'Thick', 'Airy', 'Runny'] as const
export const AROMAS = ['Floury', 'Mild', 'Fruity', 'Sour', 'Sharp or like acetone'] as const

export const observationSchema = z.object({
  id: uuid, ...owner, subjectId: uuid, at: date, createdAt: date,
  kind: z.enum(['check', 'peak', 'falling', 'fridge-in', 'fridge-out', 'dough']),
  heightMm: z.number().positive().max(1000).nullable(), tempC: temperature.nullable(),
  bubbles: z.enum(BUBBLES).nullable(), consistency: z.enum(CONSISTENCIES).nullable(), aroma: z.enum(AROMAS).nullable(),
  note: z.string().max(1000),
  // Only for dough seen during a bake.
  stepId: uuid.optional(), risePercent: z.number().min(0).max(1000).optional(), pace: z.enum(['faster', 'slower']).optional(),
  // Only for a corrected time. Same rule as feedings: the old record stays.
  replaces: uuid.optional(), cancelled: z.boolean().optional(),
}).strict()

export type Starter = z.infer<typeof starterSchema>
export type Feeding = z.infer<typeof feedingSchema>
export type Observation = z.infer<typeof observationSchema>
export type StarterDetails = Pick<Starter, 'name' | 'flour' | 'ratio' | 'roomC' | 'feedEveryHours' | 'fridgeEveryDays' | 'notes'>
export type FeedingDetails = Pick<Feeding, 'at' | 'starterGrams' | 'flourGrams' | 'waterGrams' | 'flour' | 'tempC' | 'startHeightMm' | 'note'>
export type ObservationDetails = Pick<Observation, 'at' | 'kind' | 'heightMm' | 'tempC' | 'bubbles' | 'consistency' | 'aroma' | 'note'>
