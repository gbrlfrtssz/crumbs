// Reads times from recipe steps and keeps the estimated schedule. The recipe itself is never changed.
import type { Bake, BakeStep, Timer } from '../models/bake'
import { paceAt } from './starters'

export interface Duration { from: number; to: number; label: string }
/** Used in the schedule when a step has no time. Always shown as a guess. */
export const GUESS_MINUTES = 10
const OVERNIGHT_MINUTES = 600

const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, um: 1, uma: 1, duas: 2, dois: 2, 'três': 3, half: 0.5, 'half an': 0.5, meia: 0.5 }
const NUMBER = String.raw`\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?|half an|half|meia|an?|one|two|three|four|uma?|duas|dois|três`
const TIME = new RegExp(String.raw`(?<![\wà-ú])(${NUMBER})(?:\s*(?:-|–|to|a|até|or)\s*(${NUMBER}))?[\s-]*(hours?|hrs?|h|horas?|minutes?|mins?|min|minutos?|seconds?|secs?|segundos?)(?![\wà-ú])(\s+(?:and a half|e meia))?`, 'gi')
/** "The first two hours" is part of another time, not a wait of its own. */
const PART_OF = /(?:first|last|every|each|within|after the first|primeir[ao]s?|[úu]ltim[ao]s?|a cada|cada)\s+$/i

const read = (text: string) => {
  const word = WORDS[text.toLowerCase().replace(/\s+/g, ' ')]
  if (word !== undefined) return word
  return text.trim().split(/\s+/).reduce((total, part) => {
    const [top, bottom] = part.split('/')
    return total + (bottom ? Number(top) / Number(bottom) : Number(top!.replace(',', '.')))
  }, 0)
}
const perUnit = (unit: string) => /^h/i.test(unit) ? 60 : /^m/i.test(unit) ? 1 : 1 / 60

export function findDurations(text: string): Duration[] {
  const found: (Duration & { end: number; hours: boolean })[] = []
  for (const match of text.matchAll(TIME)) {
    if (PART_OF.test(text.slice(0, match.index))) continue
    const unit = perUnit(match[3]!), extra = match[4] ? 30 : 0
    const from = read(match[1]!) * unit + extra, to = match[2] ? read(match[2]) * unit + extra : from
    if (!(from > 0) || to > 20_000) continue
    const last = found.at(-1)
    // "1 hour 30 minutes" is one time.
    if (last?.hours && unit === 1 && /^\s*(?:and|e|,)?\s*$/i.test(text.slice(last.end, match.index))) {
      last.from += from; last.to += to; last.end = match.index + match[0].length; last.label = `${last.label} ${match[0].trim()}`
      continue
    }
    found.push({ from: Math.min(from, to), to: Math.max(from, to), label: match[0].trim(), end: match.index + match[0].length, hours: unit === 60 })
  }
  if (!found.some(item => item.to >= 240) && /overnight|durante a noite|de um dia para o outro/i.test(text)) {
    found.push({ from: OVERNIGHT_MINUTES, to: OVERNIGHT_MINUTES, label: 'overnight', end: 0, hours: true })
  }
  return found.map(({ from, to, label }) => ({ from, to, label }))
}

/** The planned length of a step: the middle of each range, added up. */
export function stepMinutes(text: string): number | null {
  const times = findDurations(text)
  return times.length ? Math.max(1, Math.round(times.reduce((total, time) => total + (time.from + time.to) / 2, 0))) : null
}
const BAKING = /\bbake|\boven\b|\broast|\basse|\bforno|\bboil|\bferva/i
const RISING = /ferment|\bris(?:e|es|ing)\b|\bproof|\bprove\b|doubl|\brest\b|overnight|\bchill|fridge|cresc|dobr|descans|geladeira/i
/** Dough observations only move the estimate of steps where the dough is rising or resting. */
export const isRising = (text: string) => RISING.test(text) && !BAKING.test(text)

export function targetRise(text: string): number | null {
  if (/tripl/i.test(text)) return 200
  if (/doubl|dobr/i.test(text)) return 100
  const percent = text.match(/(\d{2,3})\s*%/)
  if (percent) return Number(percent[1])
  return /by (?:about )?half|metade/i.test(text) ? 50 : null
}
export function stepTemperature(text: string): number | null {
  const match = text.match(/(?<!\d)(\d{2})\s*(?:°|º|degrees|graus)?\s*C\b/)
  const value = match ? Number(match[1]) : NaN
  return value >= 10 && value <= 40 ? value : null
}

export interface DoughSigns { risePercent: number | null; doughC: number | null; pace: 'faster' | 'slower' | null }

const hoursText = (minutes: number) => minutes < 60 ? `${Math.round(minutes)} min` : `${Math.floor(minutes / 60)} h${Math.round(minutes % 60) ? ` ${Math.round(minutes % 60)} min` : ''}`

/** A new estimate for the running step, with its reason, or null when the signs say nothing new. */
export function adjustStep(step: BakeStep, signs: DoughSigns, now: number): { minutes: number; reason: string } | null {
  if (!step.startedAt || step.doneAt || !step.minutes || !isRising(step.text)) return null
  const elapsed = Math.max(0, (now - Date.parse(step.startedAt)) / 60_000)
  const left = Math.max(0, step.minutes - elapsed)
  const wanted = targetRise(step.text), usual = stepTemperature(step.text)
  let minutes: number, reason: string
  if (signs.risePercent !== null && wanted !== null && signs.risePercent > 0 && elapsed >= 15) {
    const planned = step.recipeMinutes ?? step.minutes
    minutes = signs.risePercent >= wanted ? elapsed : Math.min(planned * 2, Math.max(planned / 2, elapsed + 5, elapsed * wanted / signs.risePercent))
    reason = `Dough up ${signs.risePercent}% after ${hoursText(elapsed)}. The recipe wants about ${wanted}%.`
  } else if (signs.doughC !== null && usual !== null && Math.abs(signs.doughC - usual) >= 1) {
    minutes = elapsed + left * Math.min(2, Math.max(0.5, paceAt(usual) / paceAt(signs.doughC)))
    reason = `Dough at ${signs.doughC}°C. The recipe expects ${usual}°C.`
  } else if (signs.pace) {
    minutes = elapsed + left * (signs.pace === 'faster' ? 0.8 : 1.2)
    reason = signs.pace === 'faster' ? 'You said it is going faster than expected.' : 'You said it is going slower than expected.'
  } else return null
  minutes = Math.max(1, minutes >= 30 ? Math.round(minutes / 5) * 5 : Math.round(minutes))
  return Math.abs(minutes - step.minutes) < 3 ? null : { minutes, reason }
}

export interface ScheduledStep { step: BakeStep; index: number; start: number; end: number; state: 'done' | 'now' | 'next'; guessed: boolean }

/** Real times for finished steps, estimates for the rest. */
export function schedule(bake: Bake, now: number): ScheduledStep[] {
  let cursor = Date.parse(bake.startedAt)
  return bake.steps.map((step, index) => {
    const length = (step.minutes ?? GUESS_MINUTES) * 60_000
    const guessed = step.minutes === null
    if (step.doneAt) {
      const row = { step, index, start: Date.parse(step.startedAt ?? step.doneAt), end: Date.parse(step.doneAt), state: 'done' as const, guessed: false }
      cursor = row.end
      return row
    }
    const running = index === bake.current && bake.status === 'active' && step.startedAt !== null
    const start = running ? Date.parse(step.startedAt!) : cursor
    const end = running ? Math.max(now, start + length) : start + length
    cursor = end
    return { step, index, start, end, state: running ? 'now' as const : 'next' as const, guessed }
  })
}

/** Why a step cannot have started at this moment, or null when it can. */
export function stepStartProblem(bake: Bake, index: number, at: number, now: number): string | null {
  const step = bake.steps[index], before = bake.steps[index - 1]
  if (!step?.startedAt) return 'This step has not started yet.'
  if (!Number.isFinite(at)) return 'Check the time.'
  if (at > now) return 'The time is in the future.'
  // Typed times have no seconds, so the same minute is accepted.
  if (before?.startedAt && at < Math.floor(Date.parse(before.startedAt) / 60_000) * 60_000) return `Step ${index} had not started yet. Correct that one first.`
  if (step.doneAt && at > Date.parse(step.doneAt)) return 'This is after the step finished. Correct the next step first.'
  return null
}

export const timerLeft = (timer: Timer, now: number) => timer.leftMs ?? (timer.endsAt ?? now) - now
export const isRinging = (timer: Timer, now: number) => timer.leftMs === null && timerLeft(timer, now) <= 0
export function countdown(ms: number) {
  const seconds = Math.ceil(Math.max(0, ms) / 1000), pad = (value: number) => String(value).padStart(2, '0')
  const hours = Math.floor(seconds / 3600)
  return `${hours ? `${hours}:` : ''}${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`
}
