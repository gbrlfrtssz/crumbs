// Starter estimates. The temperature, feed-size and learning rules follow SourDough
// (MIT, see THIRD_PARTY_NOTICES.md). They are rules of thumb, so every result is a window
// marked as an estimate, and the starter's own marked peaks take over after three.
import type { Feeding, Observation, Starter } from '../models/starter'

const HOUR = 3_600_000
export const REFERENCE_C = 22
const RATE_PER_10C = 2.5
const FASTEST_C = 38
const DEFAULT_PEAK_HOURS = 6
/** Share of its counter speed that a starter keeps in the fridge. */
const FRIDGE_PACE = 0.06
export const PEAKS_TO_LEARN = 3
const LONGEST_PEAK_HOURS = 72

/** Speed compared with 22°C. */
export const paceAt = (celsius: number) => RATE_PER_10C ** ((Math.min(celsius, FASTEST_C) - REFERENCE_C) / 10)
/** A bigger feed needs more doublings. 1:1:1 is 1, 1:5:5 is about 2.2. */
export function feedSize(feed: Pick<Feeding, 'starterGrams' | 'flourGrams' | 'waterGrams'>) {
  if (!(feed.starterGrams > 0)) return 1
  const dilution = (feed.starterGrams + feed.flourGrams + feed.waterGrams) / feed.starterGrams
  return dilution > 1.05 ? Math.log2(dilution) / Math.log2(3) : 1
}
export const hydrationOf = (ratio: Starter['ratio']) => ratio.water / ratio.flour * 100
const time = (iso: string) => Date.parse(iso)

/** Corrections replace the record they point to. Everything stays stored. */
export function currentFeedings(all: readonly Feeding[]): Feeding[] {
  const replaced = new Set(all.map(feed => feed.replaces))
  return all.filter(feed => !replaced.has(feed.id) && !feed.cancelled).sort((a, b) => time(b.at) - time(a.at))
}

export function currentObservations(all: readonly Observation[]): Observation[] {
  const replaced = new Set(all.flatMap(item => item.replaces ?? []))
  return all.filter(item => !replaced.has(item.id) && !item.cancelled)
}

export interface FeedTimes { fedAt: number; peakAt: number | null; fellAt: number | null }
/** The feed and what was marked before the next one. */
export function feedMarks(feed: Feeding, feedings: readonly Feeding[], observations: readonly Observation[]) {
  const others = currentFeedings(feedings).filter(item => item.id !== feed.id).map(item => time(item.at)), fed = time(feed.at)
  const next = Math.min(Infinity, ...others.filter(at => at > fed)), previous = Math.max(-Infinity, ...others.filter(at => at < fed))
  const marked = (kind: Observation['kind']) => currentObservations(observations).filter(item => item.kind === kind && time(item.at) >= fed && time(item.at) < next).sort((a, b) => time(a.at) - time(b.at))
  const peaks = marked('peak'), falls = marked('falling')
  return { peaks, falls, previous, next, times: { fedAt: fed, peakAt: peaks.length ? time(peaks.at(-1)!.at) : null, fellAt: falls.length ? time(falls[0]!.at) : null } as FeedTimes }
}
/** Why these times cannot be right, or null. */
export function timesProblem({ fedAt, peakAt, fellAt }: FeedTimes, { previous, next }: { previous: number; next: number }, now: number): string | null {
  if (![fedAt, peakAt ?? 0, fellAt ?? 0].every(Number.isFinite)) return 'Check the dates and times.'
  if (Math.max(fedAt, peakAt ?? 0, fellAt ?? 0) > now + 60_000) return 'One of the times is in the future.'
  if (fedAt <= previous) return 'This is before the previous feeding.'
  if (peakAt !== null && peakAt <= fedAt) return 'The peak must be after the feeding.'
  if (fellAt !== null && fellAt <= fedAt) return 'The fall must be after the feeding.'
  if (peakAt !== null && fellAt !== null && fellAt < peakAt) return 'It cannot start to fall before its peak.'
  if (Math.max(fedAt, peakAt ?? 0, fellAt ?? 0) >= next) return 'This is after the next feeding.'
  return null
}

/** Hours that count between two moments, with fridge time slowed down. */
export function activeHours(from: number, to: number, celsius: number, events: readonly Observation[]) {
  const moves = events.filter(event => event.kind === 'fridge-in' || event.kind === 'fridge-out').sort((a, b) => time(a.at) - time(b.at))
  const pace = paceAt(celsius)
  let cold = false, cursor = from, hours = 0
  for (const move of moves) {
    const at = time(move.at)
    if (at <= from) { cold = move.kind === 'fridge-in'; continue }
    if (at >= to) break
    hours += (at - cursor) / HOUR * (cold ? FRIDGE_PACE : pace)
    cursor = at
    cold = move.kind === 'fridge-in'
  }
  return hours + Math.max(0, to - cursor) / HOUR * (cold ? FRIDGE_PACE : pace)
}

export interface PeakModel { hours: number; spread: number; learnedFrom: number }

/** The starter's own peak, once three were marked. Hours are at 22°C after a 1:1:1 feed. */
export function peakModel(starter: Starter, feedings: readonly Feeding[], observations: readonly Observation[]): PeakModel {
  const feeds = currentFeedings(feedings)
  const measured = feeds.flatMap((feed, index) => {
    const next = index > 0 ? time(feeds[index - 1]!.at) : Infinity
    const peak = observations.filter(item => item.kind === 'peak' && time(item.at) > time(feed.at) && time(item.at) < next).sort((a, b) => time(a.at) - time(b.at)).at(-1)
    if (!peak || time(peak.at) - time(feed.at) > LONGEST_PEAK_HOURS * HOUR) return []
    return [activeHours(time(feed.at), time(peak.at), feed.tempC ?? starter.roomC, observations) / feedSize(feed)]
  }).slice(0, 8).sort((a, b) => a - b)
  if (measured.length < PEAKS_TO_LEARN) return { hours: DEFAULT_PEAK_HOURS, spread: 0.33, learnedFrom: measured.length }
  const middle = measured.length >> 1
  const median = measured.length % 2 ? measured[middle]! : (measured[middle - 1]! + measured[middle]!) / 2
  const hours = Math.min(24, Math.max(1.5, median))
  const spread = Math.min(0.4, Math.max(0.12, (measured.at(-1)! - measured[0]!) / 2 / hours))
  return { hours, spread, learnedFrom: measured.length }
}

export type StarterPhase = 'no-feeding' | 'fridge' | 'rising' | 'peak' | 'falling'
export interface StarterStatus {
  phase: StarterPhase
  feed: Feeding | null
  /** Estimated peak window, unless it is in the fridge. */
  from: number | null; to: number | null
  /** The user marked the peak of this feed. */
  peakedAt: number | null
  /** The user saw it start to fall. */
  fellAt: number | null
  dueAt: number | null
  overdue: boolean
  model: PeakModel
}

export function starterStatus(starter: Starter, feedings: readonly Feeding[], observations: readonly Observation[], clock: number): StarterStatus {
  // The screen clock ticks every half minute. Something just recorded must count at once.
  const now = observations.reduce((latest, item) => Math.max(latest, time(item.at)), clock)
  const model = peakModel(starter, feedings, observations)
  const feed = currentFeedings(feedings).find(item => time(item.at) <= now) ?? null
  if (!feed) return { phase: 'no-feeding', feed, from: null, to: null, peakedAt: null, fellAt: null, dueAt: null, overdue: false, model }
  const fed = time(feed.at)
  const since = observations.filter(item => time(item.at) >= fed && time(item.at) <= now)
  const peak = since.filter(item => item.kind === 'peak').sort((a, b) => time(b.at) - time(a.at))[0]
  const peakedAt = peak ? time(peak.at) : null
  const dueAt = starter.fridgeSince ? fed + starter.fridgeEveryDays * 24 * HOUR : fed + starter.feedEveryHours * HOUR
  const falls = since.filter(item => item.kind === 'falling').map(item => time(item.at)), fellAt = falls.length ? Math.min(...falls) : null
  const common = { feed, peakedAt, fellAt, dueAt, overdue: now > dueAt, model }
  if (starter.fridgeSince) return { ...common, phase: 'fridge', from: null, to: null }
  const celsius = feed.tempC ?? starter.roomC
  const needed = model.hours * feedSize(feed), used = activeHours(fed, now, celsius, observations)
  const at = (share: number) => now + (needed * share - used) / paceAt(celsius) * HOUR
  const from = at(1 - model.spread), to = at(1 + model.spread)
  const phase = fellAt !== null || (peakedAt !== null && now - peakedAt > 3 * HOUR) ? 'falling' : peakedAt !== null ? 'peak' : now < from ? 'rising' : now <= to ? 'peak' : 'falling'
  return { ...common, phase, from, to }
}

/** Measured growth since the feed, in percent. */
export function growth(feed: Feeding, observations: readonly Observation[], until = Infinity) {
  if (!feed.startHeightMm) return []
  return observations.filter(item => item.heightMm !== null && time(item.at) >= time(feed.at) && time(item.at) < until)
    .sort((a, b) => time(a.at) - time(b.at))
    .map(item => ({ id: item.id, at: item.at, heightMm: item.heightMm!, percent: (item.heightMm! / feed.startHeightMm! - 1) * 100 }))
}

/** What to mix so there is enough for the dough and some left in the jar. */
export function feedFor(total: number, ratio: Starter['ratio']) {
  const starterGrams = Math.max(1, Math.ceil(total * ratio.starter / (ratio.starter + ratio.flour + ratio.water)))
  const flourGrams = Math.max(1, Math.round(starterGrams * ratio.flour / ratio.starter))
  const waterGrams = Math.max(1, Math.round(starterGrams * ratio.water / ratio.starter))
  return { starterGrams, flourGrams, waterGrams }
}
