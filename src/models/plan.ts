import { z } from 'zod'
import { recordBase, type Details } from './shared'

const date = z.iso.datetime()
export const planSchema = z.object({
  ...recordBase,
  recipeId: z.uuid(), versionId: z.uuid(), title: z.string().min(1).max(120),
  starterId: z.uuid().nullable(),
  /** The target: when dough preparation starts, not when the bread is ready. */
  doughAt: date,
  /** Starter the recipe asks for, and what should stay in the jar. */
  needGrams: z.number().min(0).max(100_000), extraGrams: z.number().min(0).max(10_000),
  starterHydration: z.number().min(1).max(1000), roomC: z.number().min(-5).max(60),
  /** Flour parts for one part of starter in the last feed. */
  parts: z.number().min(0.5).max(20),
  /** When the starter is now expected to peak. Moves with real feedings. */
  expectedAt: date.nullable(),
  changes: z.array(z.object({ at: date, from: date.nullable(), to: date.nullable(), reason: z.string().max(300), actor: z.enum(['user', 'system']) }).strict()).max(1000),
  doneAt: date.nullable(),
}).strict()
export type Plan = z.infer<typeof planSchema>
export type PlanDetails = Details<Plan>
