// What the pantry and the equipment mean for a recipe. The recipe is only read.
import type { Bake } from '../models/bake'
import { EQUIPMENT, isOven, type Equipment, type PantryItem } from '../models/kitchen'
import type { IngredientKind, RecipeContent } from '../models/recipe'
import { summarise } from './bakers'
import type { Finding } from './certainty'
import { formatGrams } from './format'
import { readYield } from './scaling'

export interface Substitution { from: string; to: string; factor: number; note: string }
/** General kitchen rules, by weight. */
const SWAPS: Partial<Record<IngredientKind, Substitution[]>> = {
  yeast: [
    { from: 'instant yeast', to: 'active dry yeast', factor: 1.25, note: 'Wake it in warm water first.' },
    { from: 'instant yeast', to: 'fresh yeast', factor: 3, note: 'Crumble it into the liquid.' },
    { from: 'active dry yeast', to: 'instant yeast', factor: 0.8, note: 'Mix it straight into the flour.' },
    { from: 'fresh yeast', to: 'instant yeast', factor: 1 / 3, note: 'Mix it straight into the flour.' },
    { from: 'fresh yeast', to: 'active dry yeast', factor: 0.4, note: 'Wake it in warm water first.' },
  ],
  flour: [
    { from: 'bread flour', to: 'plain flour', factor: 1, note: 'It takes less water. Hold some water back and add it only if the dough can carry it.' },
    { from: 'plain flour', to: 'bread flour', factor: 1, note: 'It takes more water and gives more chew.' },
    { from: 'white flour', to: 'wholemeal flour', factor: 1, note: 'It takes more water, ferments faster and rises less. Start by swapping a quarter of the flour.' },
  ],
  fat: [
    { from: 'butter', to: 'oil', factor: 0.8, note: 'Butter is about 80% fat. The dough also loses a little water.' },
    { from: 'oil', to: 'butter', factor: 1.25, note: 'Butter brings some water and milk solids too.' },
  ],
  sugar: [
    { from: 'sugar', to: 'honey', factor: 1, note: 'Honey brings water and browns faster. Hold back a little liquid.' },
    { from: 'honey', to: 'sugar', factor: 1, note: 'Add a little water, because honey is about 17% water.' },
  ],
  milk: [{ from: 'milk', to: 'water', factor: 0.87, note: 'The crumb is less soft and the crust browns less.' }],
}
export const substitutionsFor = (kind: IngredientKind) => SWAPS[kind] ?? []

export function describePantry(item: PantryItem) {
  return [item.brand, item.product, item.flourType && `${item.flourType} flour`, item.protein !== null && `${item.protein}% protein`, item.milling,
    item.absorption !== null && `takes ${item.absorption}% water`, item.yeastType && `${item.yeastType} yeast`, item.fatPercent !== null && `${item.fatPercent}% fat`].filter(Boolean).join(', ')
}

export function comparePantry(a: PantryItem, b: PantryItem): Finding[] {
  const found: Finding[] = []
  if (a.kind !== b.kind) return [{ title: 'Different kinds', detail: 'These are not the same kind of ingredient, so their numbers do not compare.', certainty: 'confirmed' }]
  if (a.kind === 'flour') {
    if (a.absorption !== null && b.absorption !== null) {
      const gap = b.absorption - a.absorption
      found.push({ title: Math.abs(gap) < 1 ? 'Same water' : `${gap > 0 ? b.name : a.name} takes more water`, detail: Math.abs(gap) < 1 ? 'You recorded about the same absorption for both.' : `About ${formatGrams(Math.abs(gap) * 5)} g more for 500 g of flour, from the absorption you recorded.`, certainty: 'estimated' })
    } else if (a.protein !== null && b.protein !== null) {
      const gap = b.protein - a.protein, strong = gap > 0 ? b : a
      found.push(Math.abs(gap) < 0.5 ? { title: 'Similar strength', detail: 'Their protein is within half a percent, so they are likely to behave alike. Milling can still make a difference.', certainty: 'suggested' }
        : { title: `${strong.name} is stronger`, detail: `${Math.abs(gap).toFixed(1)}% more protein. It usually takes more water and gives a chewier crumb. Try small changes: protein alone does not tell how much water.`, certainty: 'suggested' })
    } else found.push({ title: 'Not enough to compare', detail: 'Add the protein or the absorption of both flours. Protein is on the nutrition panel.', certainty: 'uncertain' })
    if ([a, b].some(item => item.flourType === 'Wholemeal' || item.flourType === 'Rye' || item.milling === 'Whole grain') && a.flourType !== b.flourType) {
      found.push({ title: 'Whole grains behave differently', detail: 'Bran and rye drink more water and ferment faster, whatever the protein says.', certainty: 'suggested' })
    }
  }
  if (a.kind === 'yeast' && a.yeastType && b.yeastType && a.yeastType !== b.yeastType) {
    const swap = SWAPS.yeast!.find(item => item.from.startsWith(a.yeastType!.toLowerCase()) && item.to.startsWith(b.yeastType!.toLowerCase()))
    if (swap) found.push({ title: 'Different amounts', detail: `Use ${formatGrams(swap.factor * 10)} g of ${b.name} for every 10 g of ${a.name}. ${swap.note}`, certainty: 'suggested' })
  }
  if (a.kind === 'fat' && a.fatPercent !== null && b.fatPercent !== null && Math.abs(a.fatPercent - b.fatPercent) >= 1) {
    found.push({ title: 'Different fat content', detail: `For the same fat as 100 g of ${a.name}, use about ${b.fatPercent > 0 ? formatGrams(a.fatPercent / b.fatPercent * 100) : '?'} g of ${b.name}.`, certainty: 'estimated' })
  }
  return found.length ? found : [{ title: 'Nothing technical to compare', detail: 'Both are recorded, but there are no numbers that differ.', certainty: 'uncertain' }]
}

/** Bakes that used a pantry item, newest first. */
export const usesOf = (id: string, bakes: readonly Bake[]) => bakes.filter(bake => bake.used?.some(use => use.pantryId === id))
/** The product chosen last time for an ingredient with the same name. */
export function lastUsed(name: string, bakes: readonly Bake[]): string | null {
  const wanted = name.trim().toLowerCase()
  for (const bake of [...bakes].sort((a, b) => b.startedAt.localeCompare(a.startedAt))) {
    const row = bake.content.ingredients.find(item => item.name.trim().toLowerCase() === wanted)
    const use = row && bake.used?.find(item => item.ingredientId === row.id)
    if (use) return use.pantryId
  }
  return null
}

/** Notes for one recipe in this kitchen. Never a change to the recipe. */
export function kitchenNotes(content: RecipeContent, equipment: readonly Equipment[]): Finding[] {
  if (!equipment.length) return []
  const notes: Finding[] = [], text = content.steps.map(step => step.text).join(' ')
  const has = (type: Equipment['type']) => equipment.some(item => item.type === type)
  if (content.ovenC !== null) for (const oven of equipment.filter(item => isOven(item.type))) {
    const wanted = content.ovenC
    if (oven.maxC !== null && oven.maxC < wanted) notes.push({ title: `${oven.name} does not reach ${wanted}°C`, detail: `Its limit is ${oven.maxC}°C. Preheat fully and expect a longer bake with a paler crust.`, certainty: 'confirmed' })
    if (oven.offsetC) notes.push({ title: `Set ${oven.name} to ${Math.round(wanted - oven.offsetC)}°C`, detail: `You measured it ${Math.abs(oven.offsetC)}°C ${oven.offsetC > 0 ? 'hotter' : 'cooler'} than its dial, and the recipe asks for ${wanted}°C.`, certainty: 'estimated' })
    if (oven.type === 'fan' && !/fan/i.test(text)) notes.push({ title: `${oven.name} has a fan`, detail: `The recipe does not say it is for a fan oven. The usual rule is 20°C less, about ${wanted - 20}°C. Fans differ, so watch the colour.`, certainty: 'suggested' })
  }
  const scales = equipment.filter(item => item.type === 'scale' && item.precisionG !== null).map(item => item.precisionG!)
  if (scales.length) {
    const best = Math.min(...scales), small = content.ingredients.filter(item => item.grams !== null && item.grams < best * 10)
    if (small.length) notes.push({ title: 'Small weights for your scale', detail: `Your scale shows steps of ${best} g, so ${small.map(item => `${item.name} (${formatGrams(item.grams!)} g)`).join(', ')} can be more than 5% off.`, certainty: 'confirmed' })
  }
  const dough = summarise(content.ingredients).total / readYield(content.yieldText).count
  for (const item of equipment.filter(entry => entry.type === 'banneton' && entry.capacityG !== null)) {
    if (/banneton|proofing basket/i.test(text) && dough > item.capacityG! * 1.1) notes.push({ title: `Too much dough for ${item.name}`, detail: `Each piece is about ${formatGrams(dough)} g and it takes ${formatGrams(item.capacityG!)} g.`, certainty: 'estimated' })
  }
  const missing: [RegExp, Equipment['type'][], string][] = [
    [/dutch oven|cast[- ]iron pot|lidded pot/i, ['dutch'], 'Bake on a hot tray or stone with a tray of boiling water below for the first 20 minutes. Take care with the steam.'],
    [/baking steel|baking stone|pizza stone/i, ['steel', 'stone', 'pizza'], 'Preheat a heavy tray upside down in the oven instead. The base will brown less.'],
    [/banneton|proofing basket/i, ['banneton'], 'Line a bowl with a well-floured tea towel.'],
    [/stand mixer|dough hook|\bmixer\b/i, ['mixer'], 'Knead by hand and go by the feel of the dough, not the minutes.'],
  ]
  for (const [pattern, types, detail] of missing) if (pattern.test(text) && !types.some(has)) notes.push({ title: `You have no ${EQUIPMENT[types[0]!].toLowerCase()} registered`, detail, certainty: 'suggested' })
  return notes
}
