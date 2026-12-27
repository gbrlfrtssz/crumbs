// Works back from the start of the dough to the starter feedings. Every time is an estimate from
// the same model as the starter page, so what a starter teaches there also improves its plans.
import type { RecipeContent } from '../models/recipe'
import type { Feeding, Observation, Starter } from '../models/starter'
import { GUESS_MINUTES, stepMinutes } from './cooking'
import { currentFeedings, feedFor, feedSize, paceAt, peakModel, PEAKS_TO_LEARN, starterStatus } from './starters'

const HOUR = 3_600_000, DAY = 24 * HOUR
/** Cold starter needs time to warm before it is fed. */
const WARM_UP = HOUR
export const PARTS = [1, 2, 3, 5] as const

export interface PlanTarget { doughAt: number; needGrams: number; extraGrams: number; starterHydration: number; roomC: number; parts: number; createdAt: number }
export interface StarterFacts { starter: Starter; feedings: readonly Feeding[]; observations: readonly Observation[] }
export interface PlanFeed {
  kind: 'refresh' | 'build'; at: number; readyFrom: number; readyTo: number; readyAt: number
  amounts: ReturnType<typeof feedFor>; why: string
}
export interface PlanResult {
  feeds: PlanFeed[]
  /** The feeding for the dough is already recorded. */
  built: { feed: Feeding; from: number; to: number; readyAt: number; enough: boolean; peakedAt: number | null } | null
  /** When the starter must leave the fridge, if it is there. */
  takeOutAt: number | null
  /** The first thing to do is already in the past. */
  late: boolean
  /** The earliest start of the dough that still leaves time for the feedings. */
  earliest: number
  notes: string[]
}

export const starterNeed = (content: RecipeContent) => {
  const rows = content.ingredients.filter(item => item.kind === 'starter' && item.grams)
  return { grams: rows.reduce((total, item) => total + item.grams!, 0), hydration: rows[0]?.starterHydration ?? 100 }
}
const ratioFor = (parts: number, hydration: number) => ({ starter: 1, flour: parts, water: parts * hydration / 100 })
const asGrams = (ratio: Starter['ratio']) => ({ starterGrams: ratio.starter, flourGrams: ratio.flour, waterGrams: ratio.water })

export function hoursToPeak({ starter, feedings, observations }: StarterFacts, ratio: Starter['ratio'], roomC: number) {
  return peakModel(starter, feedings, observations).hours * feedSize(asGrams(ratio)) / paceAt(roomC)
}
const plural = (days: number) => `${days} ${days === 1 ? 'day' : 'days'}`

export function planStarter(facts: StarterFacts, target: PlanTarget, now: number, { ignoreFed = false } = {}): PlanResult {
  const { starter, feedings, observations } = facts
  const model = peakModel(starter, feedings, observations)
  const total = target.needGrams + target.extraGrams
  const last = currentFeedings(feedings)[0] ?? null
  const notes: string[] = []
  if (model.learnedFrom < PEAKS_TO_LEARN) notes.push(`Uses a general rule, because only ${model.learnedFrom} of 3 peaks were marked for ${starter.name}. Keep the day flexible.`)
  if (/rye|whole|wholemeal|centeio|integral/i.test(starter.flour) && model.learnedFrom < PEAKS_TO_LEARN) notes.push('Wholegrain and rye starters often peak earlier than this.')
  const usual = starter.ratio.water / starter.ratio.flour * 100
  if (Math.abs(usual - target.starterHydration) >= 5) notes.push(`The recipe uses starter at ${Math.round(target.starterHydration)}% hydration. ${starter.name} is usually at ${Math.round(usual)}%, so the last feeding follows the recipe.`)

  // A feeding that is likely to be ready near the dough is the one for the dough. Older than the plan,
  // it only counts when it is also big enough and not too late.
  if (last && !ignoreFed && !starter.fridgeSince) {
    const status = starterStatus(starter, feedings, observations, now)
    if (status.from !== null && status.to !== null) {
      const readyAt = status.peakedAt ?? (status.from + status.to) / 2
      const made = last.starterGrams + last.flourGrams + last.waterGrams, slack = Math.max(3 * HOUR, (status.to - status.from) / 2)
      const own = Date.parse(last.at) >= target.createdAt - 60_000
      if (readyAt >= target.doughAt - slack && (own || (readyAt <= target.doughAt + slack && made >= total))) {
        return { feeds: [], built: { feed: last, from: status.from, to: status.to, readyAt, enough: made >= target.needGrams, peakedAt: status.peakedAt }, takeOutAt: null, late: false, earliest: readyAt, notes }
      }
    }
  }

  const ratio = ratioFor(target.parts, target.starterHydration)
  const buildHours = hoursToPeak(facts, ratio, target.roomC), refreshHours = hoursToPeak(facts, starter.ratio, target.roomC)
  const feedAt = (kind: PlanFeed['kind'], at: number, hours: number, amounts: PlanFeed['amounts'], why: string): PlanFeed =>
    ({ kind, at, readyAt: at + hours * HOUR, readyFrom: at + hours * (1 - model.spread) * HOUR, readyTo: at + hours * (1 + model.spread) * HOUR, amounts, why })
  const build = feedAt('build', target.doughAt - buildHours * HOUR, buildHours, feedFor(Math.max(1, total), ratio), 'The feeding for the dough.')

  const rested = last ? build.at - Date.parse(last.at) : null
  const cold = Boolean(starter.fridgeSince), waking = Boolean(starter.reactivatingSince) && (!last || last.at < starter.reactivatingSince!)
  let refreshes = 0, why = ''
  if (!last) { refreshes = 1; why = 'No feeding is recorded, so one before it wakes the starter.' }
  else if (cold || waking) {
    refreshes = rested! > 10 * DAY ? 2 : 1
    why = `It comes from the fridge, ${plural(Math.max(0, Math.round(rested! / DAY)))} after its last feeding.`
  } else if (rested! > Math.max(36 * HOUR, 1.5 * starter.feedEveryHours * HOUR)) { refreshes = 1; why = 'It would be too long without food by then.' }

  const feeds = [build]
  for (let index = 0; index < refreshes; index++) {
    const next = feeds[0]!
    feeds.unshift(feedAt('refresh', next.at - refreshHours * HOUR, refreshHours, feedFor(Math.max(30, next.amounts.starterGrams + 10), starter.ratio), why))
  }
  const takeOutAt = cold ? feeds[0]!.at - WARM_UP : null
  const first = takeOutAt ?? feeds[0]!.at
  return { feeds, built: null, takeOutAt, late: first < now - 5 * 60_000, earliest: target.doughAt + Math.max(0, now - first), notes }
}

export interface PartsOption { parts: number; at: number; hours: number; night: boolean; late: boolean }
export const isNight = (at: number) => { const hour = new Date(at).getHours(); return hour >= 23 || hour < 6 }
/** What each feed size means for the time of the last feeding. */
export function partsOptions(facts: StarterFacts, target: Omit<PlanTarget, 'parts' | 'createdAt'>, now: number): PartsOption[] {
  return PARTS.map(parts => {
    const plan = planStarter(facts, { ...target, parts, createdAt: Infinity }, now, { ignoreFed: true })
    const build = plan.feeds.at(-1)!
    return { parts, at: build.at, hours: (build.readyAt - build.at) / HOUR, night: isNight(build.at), late: plan.late }
  })
}
/** The smallest feed that is still possible and does not fall in the night. */
export const bestParts = (options: readonly PartsOption[]) =>
  (options.find(item => !item.late && !item.night) ?? options.find(item => !item.late) ?? options[0]!).parts

/** From the start of the dough to the end of the recipe. */
export function afterDough(content: RecipeContent, doughAt: number, minutes: (text: string) => number | null = stepMinutes) {
  let cursor = doughAt
  return content.steps.map(step => {
    const length = minutes(step.text), start = cursor
    cursor += (length ?? GUESS_MINUTES) * 60_000
    return { id: step.id, text: step.text, start, end: cursor, guessed: length === null }
  })
}
