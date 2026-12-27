import { z } from 'zod'
import { INGREDIENT_KINDS, type IngredientKind } from './recipe'
import { recordBase, type Details } from './shared'

const kinds = Object.keys(INGREDIENT_KINDS) as [IngredientKind, ...IngredientKind[]]
const percent = z.number().min(0).max(100)
const text = (max: number) => z.string().max(max)
const filled = (max: number) => text(max).refine(value => value.trim().length > 0, 'Cannot be empty')

export const FLOUR_TYPES = ['Bread', 'Plain', 'Pizza (00)', 'Wholemeal', 'Rye', 'Spelt', 'Semolina', 'Self-raising', 'Gluten free', 'Other'] as const
export const MILLINGS = ['White, roller milled', 'Stoneground', 'Sifted', 'Whole grain'] as const
export const YEAST_TYPES = ['Instant', 'Active dry', 'Fresh'] as const

/** Something in the pantry. Technical fields are optional and depend on the kind. */
export const pantrySchema = z.object({
  ...recordBase, kind: z.enum(kinds), name: filled(120), brand: text(80), product: text(120), notes: text(2000),
  protein: percent.nullable(), flourType: z.enum(FLOUR_TYPES).nullable(), milling: z.enum(MILLINGS).nullable(),
  /** Water the flour takes comfortably, as a percentage of its weight. */
  absorption: z.number().min(30).max(150).nullable(),
  yeastType: z.enum(YEAST_TYPES).nullable(), fatPercent: percent.nullable(),
}).strict()
export type PantryItem = z.infer<typeof pantrySchema>
export type PantryDetails = Details<PantryItem>

export const EQUIPMENT = {
  oven: 'Conventional oven', fan: 'Fan-forced oven', pizza: 'Pizza oven', dutch: 'Dutch oven', steel: 'Baking steel', stone: 'Baking stone',
  mixer: 'Mixer', banneton: 'Banneton', tray: 'Baking tray or tin', scale: 'Scale', thermometer: 'Thermometer', other: 'Other',
} as const
export type EquipmentType = keyof typeof EQUIPMENT
export const isOven = (type: EquipmentType) => type === 'oven' || type === 'fan' || type === 'pizza'

export const equipmentSchema = z.object({
  ...recordBase, type: z.enum(Object.keys(EQUIPMENT) as [EquipmentType, ...EquipmentType[]]), name: filled(120), notes: text(2000),
  maxC: z.number().min(50).max(1000).nullable(),
  /** Measured with a thermometer: real temperature minus the one on the dial. */
  offsetC: z.number().min(-100).max(100).nullable(),
  /** Smallest step a scale shows. */
  precisionG: z.number().min(0.001).max(100).nullable(),
  /** Dough a banneton, tin or mixer takes. */
  capacityG: z.number().min(1).max(100_000).nullable(),
}).strict()
export type Equipment = z.infer<typeof equipmentSchema>
export type EquipmentDetails = Details<Equipment>
