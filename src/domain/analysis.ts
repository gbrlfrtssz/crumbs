// Technical checks on a recipe. They are notes beside it, never edits.
import type { Category, RecipeContent } from '../models/recipe'
import type { Finding } from './certainty'
import { shares } from './scaling'

const GENERAL = /all (?:the |of the )?(?:dry |wet |other |remaining )?ingredients|everything|remaining ingredients|rest of the|todos os|demais ingredientes|restante/i
const KIND_WORDS: Record<string, RegExp> = { flour: /flour|farinha|dough|massa/i, water: /water|água/i, starter: /starter|levain|fermento/i, salt: /salt|\bsal\b/i, yeast: /yeast|fermento/i, egg: /egg|\bovo/i, milk: /milk|leite/i, fat: /butter|oil|fat|manteiga|óleo|azeite|banha/i, sugar: /sugar|honey|açúcar|mel\b/i }

export function analyseRecipe(content: RecipeContent, category: Category): Finding[] {
  const found: Finding[] = [], dough = shares(content.ingredients), method = content.steps.map(step => step.text).join(' ')
  const approximate = dough.approximate ? 'estimated' as const : 'confirmed' as const
  const bread = category !== 'Sweets' && dough.flour >= 50
  if (bread) {
    if (dough.salt === null) found.push({ title: 'No salt with a weight', detail: 'Bread usually has 1.8 to 2.2% salt for the flour. Check that it was not left out.', certainty: 'suggested' })
    else if (dough.salt < 1.2 || dough.salt > 3) found.push({ title: `Salt is ${dough.salt < 1.2 ? 'low' : 'high'}`, detail: `It is ${dough.salt.toFixed(1)}% of the flour. Bread usually has 1.8 to 2.2%.`, certainty: approximate })
    if (dough.hydration !== null && (dough.hydration < 50 || dough.hydration > 90)) found.push({ title: `Hydration is ${dough.hydration < 50 ? 'very low' : 'very high'}`, detail: `About ${dough.hydration.toFixed(0)}%. That can be right for some breads. Check the water and the flour if it surprises you.`, certainty: approximate })
    if (dough.starterFlour !== null && dough.starterFlour > 40) found.push({ title: 'A lot of starter', detail: `${dough.starterFlour.toFixed(0)}% of the flour comes from the starter. It is likely to ferment fast and taste more sour.`, certainty: 'suggested' })
    if (dough.yeast !== null && dough.yeast > 4) found.push({ title: 'A lot of yeast', detail: `${dough.yeast.toFixed(1)}% of the flour. That is common for fresh yeast, but high for dry yeast.`, certainty: 'suggested' })
    if (dough.starterFlour === null && dough.yeast === null && category !== 'Flatbread' && !/baking powder|bicarb|baking soda|químico/i.test(content.ingredients.map(item => item.name).join(' '))) found.push({ title: 'Nothing to make it rise', detail: 'There is no starter, yeast or baking powder in the ingredients.', certainty: 'confirmed' })
  }
  if (content.ovenC !== null) {
    const said = [...method.matchAll(/(?<!\d)(\d{3})\s*(?:°|º|degrees)?\s*C\b/g)].map(match => Number(match[1])).filter(value => value >= 100 && value <= 500)
    if (said.length && said.every(value => Math.abs(value - content.ovenC!) > 5)) found.push({ title: 'Two oven temperatures', detail: `The recipe is set to ${content.ovenC}°C, but the method says ${[...new Set(said)].join(' and ')}°C.`, certainty: 'confirmed' })
  }
  if (!GENERAL.test(method)) {
    const lost = content.ingredients.filter(item => {
      const words = item.name.toLowerCase().match(/[a-zà-ú]{4,}/g) ?? []
      return !KIND_WORDS[item.kind]?.test(method) && !words.some(word => method.toLowerCase().includes(word.replace(/s$/, '')))
    })
    if (lost.length) found.push({ title: 'Not mentioned in the method', detail: `${lost.map(item => item.name).join(', ')}. The method may call ${lost.length === 1 ? 'it' : 'them'} something else.`, certainty: 'uncertain' })
  }
  return found
}
