// Ask Crumbs. Answers come from the recipe, the starter, the kitchen and past bakes, by fixed rules.
// A question it does not know is handed over with its context, never answered with a guess.
import type { Bake } from '../models/bake'
import type { Equipment } from '../models/kitchen'
import type { Category, RecipeContent } from '../models/recipe'
import { analyseRecipe } from './analysis'
import type { Certainty } from './certainty'
import { isRising, schedule, stepTemperature } from './cooking'
import { formatGrams } from './format'
import { ASPECT_KEYS, ASPECTS, nextTime, type BakeFacts } from './history'
import { kitchenNotes, substitutionsFor } from './kitchen'
import { afterDough } from './planner'
import { shares } from './scaling'
import { paceAt, type StarterStatus } from './starters'

export type AskMode = 'expert' | 'child'
export interface AskContext {
  content: RecipeContent; category: Category; version: number; note: string; scaled: boolean
  starter: { name: string; status: StarterStatus; flour: string } | null
  equipment: readonly Equipment[]; history: readonly BakeFacts[]; active: Bake | null; now: number
  when: (at: number) => string; span: (ms: number) => string
}
export interface Answer { expert: string; child: string; certainty: Certainty; basis: string }
export interface Topic { id: string; question: string; words: RegExp; answer: (context: AskContext, question: string) => Answer | null }

const answer = (expert: string, child: string, certainty: Certainty, basis: string): Answer => ({ expert, child, certainty, basis })
const waterRow = (content: RecipeContent) => content.ingredients.find(item => item.kind === 'water' && item.grams)
const riseText = (content: RecipeContent) => content.steps.find(step => isRising(step.text) && stepTemperature(step.text) !== null)?.text

export const TOPICS: Topic[] = [
  { id: 'now', question: 'What do I do now?', words: /what (?:do|should) i do (?:now|next|first)|next step|where do i start|o que (?:eu )?fa[çc]o|pr[óo]ximo passo/i, answer: ({ content, active, when, now }) => {
    if (active) {
      const step = active.steps[active.current]!, row = schedule(active, now)[active.current]!
      return answer(`You are on step ${active.current + 1} of ${active.steps.length}: ${step.text}${row.guessed ? '' : ` Likely done about ${when(row.end)}.`}`, `Do this: ${step.text}`, row.guessed ? 'confirmed' : 'estimated', 'Your bake in progress')
    }
    return answer(`Weigh everything first. Then start with step 1: ${content.steps[0]!.text}`, `First, weigh everything. Then: ${content.steps[0]!.text}`, 'confirmed', 'The method')
  } },
  { id: 'ready', question: 'When will it be ready?', words: /when.*(?:ready|done|finish)|how long|what time|que horas|quanto tempo|quando.*pront/i, answer: ({ content, active, now, when, span }) => {
    const rows = active ? schedule(active, now) : null, plan = afterDough(content, now), end = rows ? rows.at(-1)!.end : plan.at(-1)!.end
    const guessed = rows ? rows.filter(row => row.guessed && row.state !== 'done').length : plan.filter(row => row.guessed).length
    return answer(`${active ? 'At this pace it' : 'If you start now, it'} is likely to finish about ${when(end)}, ${span(end - now)} from now.${guessed ? ` ${guessed} ${guessed === 1 ? 'step has' : 'steps have'} no time in the recipe, so 10 minutes are assumed for each.` : ''} Go by the dough more than the clock.`,
      `It should be ready about ${when(end)}.`, 'estimated', active ? 'Your bake in progress' : 'The times in the method')
  } },
  { id: 'hydration', question: 'What does the hydration mean here?', words: /hydration|how wet|hidrata/i, answer: ({ content, category }) => {
    const dough = shares(content.ingredients)
    if (category === 'Sweets' || dough.hydration === null) return answer('Hydration does not say much for this recipe. It compares water with flour in doughs.', 'This one is not that kind of dough.', 'confirmed', 'The ingredients')
    const h = dough.hydration, feel = h < 60 ? 'firm and easy to shape' : h < 70 ? 'soft but manageable' : h < 78 ? 'soft and a bit sticky' : 'loose and sticky, so folds work better than kneading'
    return answer(`Hydration is ${dough.estimated ? 'about ' : ''}${h.toFixed(1)}%: ${formatGrams(dough.water)} g of water for ${formatGrams(dough.flour)} g of flour${dough.hasStarter ? ', counting what is inside the starter' : ''}. Expect a dough that is ${feel}. Stronger or wholegrain flour makes it feel drier.`,
      `The dough will feel ${feel}.`, dough.estimated ? 'estimated' : 'confirmed', 'The ingredients. How it feels is a rule of thumb')
  } },
  { id: 'sticky', question: 'The dough is too sticky. What can I do?', words: /stick|too wet|slack|grud|mole demais/i, answer: ({ content }) => {
    const h = shares(content.ingredients).hydration, water = waterRow(content)
    return answer(`${h === null ? '' : h >= 72 ? `At ${h.toFixed(0)}% hydration, some stickiness is normal. ` : `At ${h.toFixed(0)}% hydration it should not be very sticky, so check the weights. `}Rest it for 20 minutes, then do a set of folds with wet hands. Warm dough is stickier, so a cooler spot helps. Do not add flour yet: it changes the recipe.${water ? ` Next time, hold back about ${formatGrams(water.grams! * 0.05)} g of the water and add it only if the dough can take it.` : ''}`,
      'Wait 20 minutes. Wet your hands. Fold the dough. Do not add flour.', 'suggested', 'Hydration of this recipe and common practice')
  } },
  { id: 'dense', question: 'Why was my bread dense?', words: /dense|heavy|gummy|\bflat\b|not ris|did ?n.t rise|won.t rise|solad|denso|n[ãa]o cresce/i, answer: ({ history, content }) => {
    const last = history.find(item => item.riseMinutes !== null), usual = riseText(content), degrees = usual ? stepTemperature(usual) : null
    const clues = [
      last && last.riseRecipe && last.riseMinutes! < last.riseRecipe * 0.85 ? `In your last bake the dough rose for ${Math.round(last.riseMinutes! / 6) / 10} hours and the recipe says ${Math.round(last.riseRecipe / 6) / 10}.` : '',
      last && last.doughC !== null && degrees !== null && last.doughC < degrees - 1 ? `The dough was at ${last.doughC.toFixed(0)}°C and the recipe expects ${degrees}°C, which slows it down.` : '',
    ].filter(Boolean)
    return answer(`${clues.length ? `${clues.join(' ')} Too little fermentation is the first thing to check. ` : 'The most common reason is too little fermentation, then a starter used before or long after its peak, then cutting the loaf hot. '}Large holes with dense parts between them point to too little. A flat loaf that tears easily points to too much. Note the rise and the dough temperature next time, so there is something to compare.`,
      'It probably needed more time to rise. Next time, wait until it is bigger and full of air.', clues.length ? 'suggested' : 'uncertain', clues.length ? 'Your last bake' : 'Common causes. Your bakes have no clue yet')
  } },
  { id: 'crust', question: 'The crust is too pale or too dark. What now?', words: /crust|\bpale\b|\bdark\b|burn|brown|casca|queim|p[áa]lid/i, answer: ({ content, equipment }) => {
    const notes = kitchenNotes(content, equipment.filter(item => ['oven', 'fan', 'pizza'].includes(item.type)))
    return answer(`${notes.map(note => `${note.title}. ${note.detail}`).join(' ')} Pale: preheat longer, keep the steam for the first part only, and bake a few minutes more. Dark outside and wet inside: lower the oven by 10 to 15°C and bake longer.`.trim(),
      'Too light? Bake a little longer. Too dark? Turn the oven down a little next time.', 'suggested', notes.length ? 'Your oven and common practice' : 'Common practice')
  } },
  { id: 'temperature', question: 'My kitchen is hot or cold. What changes?', words: /\b(?:hot|cold|warm|quente|frio|calor)\b|kitchen|cozinha|(?<!\d)\d{2}\s*(?:°|degrees|graus)/i, answer: ({ content }, question) => {
    const text = riseText(content), base = text ? stepTemperature(text) : null, said = question.match(/(?<!\d)(\d{2})(?!\d)/), kitchen = said ? Number(said[1]) : null
    if (base !== null && kitchen !== null && kitchen >= 5 && kitchen <= 45) {
      const speed = paceAt(kitchen) / paceAt(base), share = Math.round(100 / speed)
      return answer(`The recipe ferments at ${base}°C. At ${kitchen}°C the dough is likely to need about ${share}% of the time. ${kitchen > 28 ? 'Use cooler water and check early.' : kitchen < base ? 'Slightly warm water helps, or find a warmer spot.' : ''} What counts is the temperature of the dough, not the air.`, speed > 1.1 ? 'It will be faster. Look at the dough early.' : speed < 0.9 ? 'It will be slower. Give it more time.' : 'It is fine. Keep going.', 'estimated', 'The temperature in the method and a general fermentation rule')
    }
    return answer(`Fermentation runs about two and a half times faster for every 10°C more${base === null ? '. The recipe gives no temperature, so its times suit an unknown kitchen' : `, and this recipe expects ${base}°C`}. In the heat, use cooler water and check early. In the cold, wait longer. Add your temperature to the question, such as "my kitchen is 28°C", for a number.`, 'Hot kitchen: faster. Cold kitchen: slower. Look at the dough.', 'suggested', 'A general fermentation rule')
  } },
  { id: 'starter', question: 'Is my starter ready?', words: /starter|levain|fermento/i, answer: ({ starter, when, now }) => {
    if (!starter) return answer('No starter is registered. Drop a spoonful in water: if it floats and smells pleasant, it is usually ready.', 'Put a spoon of it in water. Does it float? Good.', 'suggested', 'Common practice')
    const { status, name } = starter
    if (status.phase === 'no-feeding') return answer(`${name} has no feeding recorded, so there is nothing to work from. Record one and Crumbs can estimate its peak.`, `Feed ${name} first.`, 'uncertain', 'Your starter')
    if (status.phase === 'fridge') return answer(`${name} is in the fridge. Take it out, let it warm for an hour, feed it and wait for its peak.`, `Take ${name} out of the fridge and feed it.`, 'confirmed', 'Your starter')
    if (status.peakedAt !== null) return answer(`You marked its peak ${when(status.peakedAt)}. ${now - status.peakedAt < 3 * 3_600_000 ? 'It is good to use now.' : 'It is past it, so feeding it again is safer.'}`, now - status.peakedAt < 3 * 3_600_000 ? 'Yes. Use it now.' : 'Feed it again first.', 'confirmed', 'The peak you marked')
    const ready = now >= status.from! && now <= status.to!
    return answer(`${ready ? 'Probably yes.' : now < status.from! ? 'Probably not yet.' : 'It is probably past its peak.'} The estimated window is ${when(status.from!)} to ${when(status.to!)}. Look for a domed top and many bubbles before you use it.`, ready ? `Probably. Look for lots of bubbles.` : now < status.from! ? 'Not yet. Wait for more bubbles.' : 'Feed it again first.', 'estimated', 'Your last feeding')
  } },
  { id: 'check', question: 'Does anything look wrong in this recipe?', words: /wrong|mistake|check|make sense|correct|errad|confer/i, answer: ({ content, category }) => {
    const found = analyseRecipe(content, category)
    return found.length ? answer(found.map(item => `${item.title}: ${item.detail}`).join(' '), `Look at this again: ${found.map(item => item.title.toLowerCase()).join(', ')}.`, found.some(item => item.certainty === 'confirmed') ? 'confirmed' : 'suggested', 'The ingredients and the method')
      : answer('Nothing stands out. Salt, water and what makes it rise are in the usual range, and the method mentions every ingredient.', 'It looks good.', 'suggested', 'Usual ranges for bread')
  } },
  { id: 'last', question: 'What should I change from last time?', words: /last time|next time|should i change|improve|previous|better|[úu]ltima vez|melhor|mudar/i, answer: ({ history }) => {
    const bakes = history.map(item => item.bake), wish = nextTime(bakes), last = history.find(item => item.bake.status === 'finished')
    if (!last) return answer('There is no finished bake of this recipe yet. Rate the next one and note what you would change.', 'Bake it once first.', 'confirmed', 'Your history')
    const weak = ASPECT_KEYS.filter(key => { const value = last.bake.review?.[key]; return value != null && value <= 3 }).map(key => ASPECTS[key].toLowerCase())
    const text = [wish && `You wrote: "${wish.review!.change.trim()}"`, weak.length && `Your lowest marks last time were for ${weak.join(', ')}.`, last.riseMinutes !== null && last.riseRecipe && `The dough rose for ${Math.round(last.riseMinutes / last.riseRecipe * 100)}% of the time in the recipe.`].filter(Boolean)
    return text.length ? answer(`${text.join(' ')} Change one thing at a time, so you know what made the difference.`, wish ? `You wanted to: ${wish.review!.change.trim()}` : 'Change just one thing.', 'confirmed', 'Your last bakes')
      : answer('Your last bake has no notes. Rate it and write one thing to change, and it shows up here.', 'Write down what you liked.', 'uncertain', 'Your last bake')
  } },
  { id: 'swap', question: 'What can I use instead of an ingredient?', words: /instead|substitut|swap|replace|don.t have|no more|run out|trocar|no lugar/i, answer: ({ content }) => {
    const rows = content.ingredients.filter(item => item.grams !== null).flatMap(item => {
      const swap = substitutionsFor(item.kind).find(option => item.name.toLowerCase().includes(option.from.split(' ')[0]!) || (item.kind === 'yeast' && option.from === 'instant yeast' && !/fresh|active/i.test(item.name)))
      return swap ? [`${formatGrams(item.grams!)} g of ${item.name}: about ${formatGrams(item.grams! * swap.factor)} g of ${swap.to}. ${swap.note}`] : []
    })
    return rows.length ? answer(rows.join(' '), rows[0]!, 'suggested', 'General kitchen rules, by weight') : answer('Crumbs has no safe swap for these ingredients. Send the question to Claude below.', 'There is no easy swap for this one.', 'uncertain', 'General kitchen rules')
  } },
]

/** The topic a free question is about, or null when none fits. */
export function matchTopic(question: string): Topic | null {
  const order = ['last', 'swap', 'sticky', 'dense', 'crust', 'hydration', 'starter', 'now', 'temperature', 'ready', 'check']
  return order.map(id => TOPICS.find(topic => topic.id === id)!).find(topic => topic.words.test(question)) ?? null
}

/** Everything Claude needs to answer about this recipe, as plain text the user can read before sending. */
export function contextText(context: AskContext, mode: AskMode, question = ''): string {
  const { content, starter, equipment, history, active, scaled } = context, dough = shares(content.ingredients)
  const lines = [
    '[Crumbs context]', `Mode: ${mode === 'child' ? 'Child' : 'Expert'}`, ...(question.trim() ? [`Question: ${question.trim()}`] : []), '',
    `Recipe: ${content.title} (version ${context.version}${context.note ? `, ${context.note}` : ''}${scaled ? ', scaled' : ''})`,
    ...(content.yieldText ? [`Makes: ${content.yieldText}`] : []), ...(content.ovenC === null ? [] : [`Oven: ${content.ovenC}°C`]),
    ...(dough.hydration === null ? [] : [`Hydration: ${dough.estimated ? 'about ' : ''}${dough.hydration.toFixed(1)}%`]),
    '', 'Ingredients', ...content.ingredients.map(item => `${item.grams === null ? 'As needed' : `${item.conversion === 'approximate' ? 'About ' : ''}${formatGrams(item.grams)} g`} ${item.name}${item.kind === 'starter' ? ` (${item.starterHydration ?? 100}% hydration)` : ''}`),
    '', 'Method', ...content.steps.map((step, index) => `${index + 1}. ${step.text}`),
  ]
  if (active) lines.push('', `Baking now: step ${active.current + 1}, started ${context.when(Date.parse(active.steps[active.current]!.startedAt ?? active.startedAt))}`)
  if (starter) lines.push('', `Starter: ${starter.name}${starter.flour ? `, ${starter.flour}` : ''}, ${starter.status.phase === 'fridge' ? 'in the fridge' : starter.status.from === null ? 'no feeding recorded' : `estimated peak ${context.when(starter.status.from)} to ${context.when(starter.status.to!)}`}`)
  if (equipment.length) lines.push('', `Equipment: ${equipment.map(item => `${item.name}${item.maxC ? ` (up to ${item.maxC}°C)` : ''}${item.offsetC ? ` (${item.offsetC > 0 ? '+' : ''}${item.offsetC}°C against its dial)` : ''}`).join(', ')}`)
  const done = history.filter(item => item.bake.status === 'finished').slice(0, 5)
  if (done.length) lines.push('', 'Last bakes', ...done.map(item => `- ${[context.when(Date.parse(item.bake.startedAt)), item.bake.rating && `${item.bake.rating} of 5`, item.riseMinutes !== null && `rose ${Math.round(item.riseMinutes)} min (recipe ${Math.round(item.riseRecipe!)})`, item.doughC !== null && `dough ${item.doughC.toFixed(1)}°C`, item.flours.length && item.flours.join(' and '),
    item.bake.review?.worked && `worked: ${item.bake.review.worked}`, item.bake.review?.didnt && `did not work: ${item.bake.review.didnt}`, item.bake.review?.change && `to change: ${item.bake.review.change}`, item.bake.result].filter(Boolean).join('; ')}`))
  return lines.join('\n').slice(0, 20_000)
}
