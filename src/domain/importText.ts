// Reads recipe text in English or Portuguese. No AI and no network: the same text always gives the
// same result. It never guesses in silence: every weight says how it was found, and lines that do
// not fit are listed, not dropped.
import type { Category, IngredientKind } from '../models/recipe'
import { suggestKind } from './bakers'

export type Cups = 'au' | 'us'
export type AmountState = 'exact' | 'approximate' | 'missing'
export interface ReadIngredient {
  raw: string; name: string; grams: number | null; state: AmountState; why: string; kind: IngredientKind
  part: string | null; line: number
}
export interface ReadRecipe {
  title: string; description: string; yieldText: string; totalMinutes: number | null
  ovenC: number | null; ovenFromF: number | null; category: Category
  ingredients: ReadIngredient[]; steps: { text: string; line: number }[]
  unused: { text: string; line: number }[]
}

const FRACTIONS: Record<string, string> = { '½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8' }
const NUMBER = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)`
const RANGE = String.raw`(${NUMBER})(?:\s*(?:-|–|—|to|a|até)\s*(${NUMBER}))?`
const WEIGHT = new RegExp(String.raw`${RANGE}\s*(kg|kilos?|quilos?|g|gr|grams?|gramas?|lbs?|pounds?|oz|ounces?)\b\.?`, 'gi')
const VOLUME = new RegExp(String.raw`${RANGE}\s*(fl\.?\s*oz|cups?|x[ií]caras?|tbsps?|tablespoons?|tsps?|teaspoons?|colher(?:es)?\s*(?:de\s*)?\(?(?:sopa|ch[aá])\)?|ml|millilit(?:er|re)s?|l|lit(?:er|re|ro)s?)(?![a-zà-ú])\.?`, 'gi')

/** Grams per ml, from published weight charts for a 237 ml cup. Always shown as approximate. */
const DENSITY: [RegExp, number][] = [
  [/icing|powdered|confectioner/, 0.48], [/brown sugar|mascavo/, 0.9], [/sugar|a[çc][uú]car/, 0.84], [/cocoa|cacau/, 0.36],
  [/baking powder|qu[ií]mico|p[oó] royal/, 0.81], [/bicarb|baking soda/, 1.2], [/starter|levain|fermento natural/, 0.96],
  [/yeast|fermento/, 0.64], [/\bsalt\b|\bsal\b/, 1.15], [/flour|farinha/, 0.51], [/honey|\bmel\b|syrup/, 1.42],
  [/butter|manteiga/, 0.96], [/\boil\b|[oó]leo|azeite/, 0.84], [/\bmilk\b|\bleite\b/, 1.02], [/\bwater\b|água/, 1], [/\boats?\b|aveia/, 0.38],
]

const tidyLine = (line: string) => line.normalize('NFC')
  .replace(/[½¼¾⅓⅔⅛⅜⅝⅞]/g, char => ` ${FRACTIONS[char]}`).replace(/\s+/g, ' ').trim()

function numberOf(text: string) {
  const value = text.trim()
  if (/^\d{1,3},\d{3}$/.test(value)) return Number(value.replace(',', ''))
  return value.split(/\s+/).reduce((total, part) => {
    const [top, bottom] = part.split('/')
    return total + (bottom ? Number(top) / Number(bottom) : Number(top!.replace(',', '.')))
  }, 0)
}
const amountOf = (match: RegExpMatchArray) => match[2] ? (numberOf(match[1]!) + numberOf(match[2])) / 2 : numberOf(match[1]!)

function gramsPerWeightUnit(unit: string) {
  const first = unit[0]!.toLowerCase()
  return first === 'k' || first === 'q' ? 1000 : first === 'g' ? 1 : first === 'o' ? 28.3495 : 453.592
}
function mlPerUnit(unit: string, cups: Cups) {
  const u = unit.toLowerCase()
  if (u.startsWith('fl')) return 29.57
  if (/^x/.test(u)) return 240
  if (/^cup/.test(u)) return cups === 'au' ? 250 : 237
  if (/sopa/.test(u)) return 15
  if (/^(tb|table)/.test(u)) return cups === 'au' ? 20 : 15
  if (/^(ts|tea)|ch[aá]/.test(u)) return 5
  return u.startsWith('m') ? 1 : 1000
}

const cleanName = (text: string) => text
  .replace(/\(\s*[^a-zà-ú]*\)/gi, ' ').replace(/\b\d+([.,]\d+)?\s*%/g, ' ')
  .replace(/\(\s*(?:about|approx\.?|or|cerca de)?\s*\)/gi, ' ')
  .replace(/^[\s,:;/|+–—-]+|[\s,:;/|+–—-]+$/g, '').replace(/^(?:of|de|da|do)\s+/i, '').replace(/\s+/g, ' ').trim()

export function readIngredient(raw: string, cups: Cups): Omit<ReadIngredient, 'part' | 'line'> {
  const line = tidyLine(raw).replace(/^(?:[-•*·▢□☐]|\d+[.)](?=\s))\s*/, '')
  const weights = [...line.matchAll(WEIGHT)].filter(match => !/fl\.?\s*$/i.test(line.slice(0, match.index)))
  const volumes = [...line.matchAll(VOLUME)]
  let name = cleanName([...weights, ...volumes].reduce((text, match) => text.replace(match[0], ' '), line))
  let grams: number | null = null, state: AmountState = 'missing', why = 'The source gives no weight'

  if (weights.length) {
    const metric = weights.find(match => /^[gkq]/i.test(match[3]!))
    const used = metric ?? weights[0]!
    const next = weights[1]
    const poundsAndOunces = !metric && next && /^[lp]/i.test(used[3]!) && /^o/i.test(next[3]!) && next.index - (used.index + used[0].length) < 3
    grams = amountOf(used) * gramsPerWeightUnit(used[3]!) + (poundsAndOunces ? amountOf(next) * 28.3495 : 0)
    state = used[2] ? 'approximate' : 'exact'
    why = used[2] ? `The source gives a range. This is the middle of ${used[1]} to ${used[2]}` : metric ? '' : 'Converted from ounces or pounds'
  } else if (volumes.length) {
    const used = volumes[0]!
    const density = DENSITY.find(([pattern]) => pattern.test(name.toLowerCase()))?.[1]
    if (density) {
      grams = amountOf(used) * mlPerUnit(used[3]!, cups) * density
      state = 'approximate'
      why = density === 1 ? '1 ml of water weighs 1 g' : 'Volume to weight, using a typical density'
    } else why = 'No typical weight for this ingredient'
  } else {
    const eggs = line.match(new RegExp(String.raw`^${RANGE}\s*(?:(?:extra[- ])?large|medium|small|x-large|grandes?|m[eé]dios?)?\s*(egg yolks?|egg whites?|eggs?|ovos?|gemas?|claras?)\b`, 'i'))
    const sachet = line.match(new RegExp(String.raw`^${RANGE}\s*(?:sachets?|packets?|envelopes?|pacotes?)\s*(?:of|de)?\s*(.*(?:yeast|fermento).*)`, 'i'))
    if (eggs) {
      const each = /yolk|gema/i.test(eggs[3]!) ? 18 : /white|clara/i.test(eggs[3]!) ? 32 : 50
      grams = amountOf(eggs) * each
      state = 'approximate'
      why = `Typical weight without shell, ${each} g each`
      name = cleanName(line.replace(/^[\d\s./,–-]+/, ''))
    } else if (sachet) {
      grams = amountOf(sachet) * 7
      state = 'approximate'
      why = 'Typical sachet of 7 g'
      name = cleanName(sachet[3]!)
    }
  }
  if (grams !== null) {
    grams = grams < 10 ? Math.round(grams * 10) / 10 : Math.round(grams)
    if (!(grams > 0)) { grams = null; state = 'missing'; why = 'The source gives no weight' }
  }
  return { raw: raw.slice(0, 200), name: (name || line).slice(0, 120), grams, state, why, kind: suggestKind(name) ?? 'other' }
}

const INGREDIENTS = /^(?:ingredients?|ingredientes?|you(?:'ll| will) need|what you need)\b.{0,25}$/i
const METHOD = /^(?:method|directions?|instructions?|steps|preparation|how to make.*|modo de (?:preparo|fazer)|preparo|prepara[çc][aã]o)\s*:?$/i
const NOTES = /^(?:notes?|tips?|baker'?s notes?|dicas?|observa[çc][oõ]es|nutrition.*)\s*:?$/i
const YIELD = /^(?:serves|makes|yields?|servings|rende|rendimento|por[çc][oõ]es)\s*:?\s*(.+)/i
const TOTAL_TIME = /^(?:total(?: time)?|tempo total|ready in)\s*:?\s*(.*\d.*)/i
const PART_TIME = /^(?:prep(?:aration)?|cook(?:ing)?|bake|baking|rest(?:ing)?|ris(?:e|ing)|proof(?:ing)?|tempo)\b[\w ]*:\s*.*\d/i

function minutesIn(text: string) {
  const hours = text.match(/(\d+(?:[.,]\d+)?)\s*(?:h\b|hours?|hrs?|horas?)/i)
  const minutes = text.match(/(\d+)\s*(?:m\b|min)/i)
  return Math.round((hours ? Number(hours[1]!.replace(',', '.')) * 60 : 0) + (minutes ? Number(minutes[1]) : 0))
}
const amountFirst = new RegExp(String.raw`^(?:[-•*·]\s*)?${NUMBER}\s*\S`)
const amountLast = new RegExp(String.raw`${NUMBER}\s*(?:g|kg|ml)\b\s*(?:\(.*\))?$`, 'i')
const looksLikeIngredient = (line: string) => line.length < 95
  && ((amountFirst.test(tidyLine(line)) && !/^\d+[.)]\s/.test(line)) || amountLast.test(tidyLine(line)))

export const splitLines = (text: string) => text.replace(/\r/g, '').split('\n').map(line => line.trim())

export function readRecipe(text: string, cups: Cups): ReadRecipe {
  const lines = splitLines(text)
  const recipe: ReadRecipe = {
    title: '', description: '', yieldText: '', totalMinutes: null, ovenC: null, ovenFromF: null, category: 'Sourdough',
    ingredients: [], steps: [], unused: [],
  }
  const hasHeadings = lines.some(line => INGREDIENTS.test(line) || METHOD.test(line))
  let zone: 'top' | 'ingredients' | 'method' | 'notes' = 'top', part: string | null = null
  const description: { line: string; index: number }[] = []

  lines.forEach((line, index) => {
    if (!line) return
    if (INGREDIENTS.test(line)) { zone = 'ingredients'; part = null; return }
    if (METHOD.test(line)) { zone = 'method'; return }
    if (NOTES.test(line)) { zone = 'notes'; return }
    if (zone !== 'method' && line.length < 70) {
      const yields = line.match(YIELD)
      if (yields) { recipe.yieldText = yields[1]!.slice(0, 60); return }
      const total = line.match(TOTAL_TIME)
      if (total && minutesIn(total[1]!)) { recipe.totalMinutes = minutesIn(total[1]!); return }
      // Parts are never added up: a missing rest would give a wrong total.
      if (PART_TIME.test(line)) { recipe.unused.push({ text: line, line: index }); return }
    }
    if (!recipe.title && zone === 'top' && !looksLikeIngredient(line)) { recipe.title = line.replace(/^#+\s*/, '').slice(0, 120); return }
    if (!hasHeadings) zone = looksLikeIngredient(line) ? 'ingredients' : recipe.ingredients.length ? 'method' : 'top'
    if (zone === 'top') description.push({ line, index })
    else if (zone === 'notes') recipe.unused.push({ text: line, line: index })
    else if (zone === 'ingredients') {
      if (/:$/.test(line) || (/^(for the|para (?:a|o|as|os)) /i.test(line) && !/\d/.test(line))) part = line.replace(/:$/, '').slice(0, 80).trim() || null
      else recipe.ingredients.push({ ...readIngredient(line, cups), part, line: index })
    } else {
      const step = line.replace(/^(?:step\s*)?\d+\s*[.):-]\s+/i, '').replace(/^[-•*]\s*/, '')
      if (!/^(?:step\s*)?\d+\s*[.):]?$/i.test(step)) recipe.steps.push({ text: step.slice(0, 4000), line: index })
    }
  })
  for (const { line, index } of description) {
    const joined = [recipe.description, line].filter(Boolean).join(' ')
    if (joined.length <= 300) recipe.description = joined
    else recipe.unused.push({ text: line, line: index })
  }

  const celsius = text.match(/(\d{3})\s*(?:°|º|degrees|graus)?\s*C\b/)
  const fahrenheit = text.match(/(\d{3})\s*(?:°|º|degrees)?\s*F\b/)
  if (celsius) recipe.ovenC = Number(celsius[1])
  else if (fahrenheit) {
    recipe.ovenFromF = Number(fahrenheit[1])
    recipe.ovenC = Math.round((recipe.ovenFromF - 32) * 5 / 9 / 5) * 5
  }
  const words = `${recipe.title} ${recipe.ingredients.map(item => item.name).join(' ')}`.toLowerCase()
  recipe.category = /pizza/.test(words) ? 'Pizza' : /focaccia|flatbread|pita|naan/.test(words) ? 'Flatbread'
    : /bagel|rolls?\b|\bbuns?\b|pãezinho/.test(words) ? 'Rolls & bagels' : /cookie|brownie|cake|bolo|muffin/.test(words) ? 'Sweets'
    : /starter|levain|fermento natural/.test(words) ? 'Sourdough' : 'Enriched'
  return recipe
}

/** American recipes give themselves away with Fahrenheit. The user can always switch. */
export const likelyCups = (text: string): Cups => /\d\s*°?\s*F\b/.test(text) && /cups?\b|tbsp|tablespoon/i.test(text) ? 'us' : 'au'
export const usesCups = (text: string) => /cups?\b|tbsp|tsp|(?:table|tea)spoon/i.test(text)
