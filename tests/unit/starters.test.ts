import { describe, expect, it } from 'vitest'
import { activeHours, currentFeedings, feedFor, feedMarks, feedSize, growth, hydrationOf, paceAt, peakModel, starterStatus, timesProblem } from '../../src/domain/starters'
import { calendarText } from '../../src/integrations/calendar'
import { newId } from '../../src/models/recipe'
import type { Feeding, Observation, Starter } from '../../src/models/starter'

const HOUR = 3_600_000, T0 = Date.parse('2026-12-20T08:00:00.000Z')
const iso = (hours: number) => new Date(T0 + hours * HOUR).toISOString()
const jar = (change: Partial<Starter> = {}) => ({ id: 's', ratio: { starter: 1, flour: 1, water: 1 }, roomC: 22, feedEveryHours: 24, fridgeEveryDays: 5, fridgeSince: null, ...change }) as Starter
const feed = (hours: number, change: Partial<Feeding> = {}) => ({ id: newId(), at: iso(hours), starterGrams: 50, flourGrams: 50, waterGrams: 50, tempC: 22, startHeightMm: 40, replaces: null, cancelled: false, ...change }) as Feeding
const seen = (hours: number, kind: Observation['kind'], heightMm: number | null = null) => ({ id: newId(), at: iso(hours), kind, heightMm }) as Observation
const status = (at: number, feeds: Feeding[], events: Observation[] = [], change: Partial<Starter> = {}) => starterStatus(jar(change), feeds, events, T0 + at * HOUR)

describe('starter estimates', () => {
  it('follows the rules of thumb: warmer is faster, bigger feeds are slower', () => {
    expect([paceAt(22), paceAt(32), paceAt(12)]).toEqual([1, 2.5, 0.4])
    expect(feedSize({ starterGrams: 10, flourGrams: 50, waterGrams: 50 })).toBeCloseTo(2.18, 2)
    const window = (feeding: Feeding) => { const s = status(1, [feeding]); return (s.from! + s.to!) / 2 - T0 }
    expect(window(feed(0)) / HOUR).toBeCloseTo(6)
    expect(window(feed(0, { tempC: 27 })) / HOUR).toBeCloseTo(3.79, 1)
    expect(window(feed(0, { starterGrams: 10 })) / HOUR).toBeCloseTo(13.1, 1)
  })
  it('moves through its phases and puts marked peaks above the estimate', () => {
    const feeds = [feed(0)]
    expect([1, 6, 12].map(at => status(at, feeds).phase)).toEqual(['rising', 'peak', 'falling'])
    expect(status(2, feeds, [seen(1.5, 'peak')])).toMatchObject({ phase: 'peak', peakedAt: T0 + 1.5 * HOUR })
    expect(status(3, feeds, [seen(2, 'falling')]).phase).toBe('falling')
    expect(status(1, []).phase).toBe('no-feeding')
  })
  it('counts a peak recorded after the last tick of the screen clock', () => {
    expect(status(5.99, [feed(0)], [seen(6, 'peak')]).peakedAt).toBe(T0 + 6 * HOUR)
  })
  it('checks edited times against the feed, the next feed and the clock', () => {
    const first = feed(0), feeds = [first, feed(24)], marks = feedMarks(first, feeds, [seen(8, 'peak'), seen(10, 'falling'), seen(30, 'peak')])
    expect(marks.times).toEqual({ fedAt: T0, peakAt: T0 + 8 * HOUR, fellAt: T0 + 10 * HOUR })
    const check = (fed: number, peak: number | null, fall: number | null, now = 40) => timesProblem({ fedAt: T0 + fed * HOUR, peakAt: peak === null ? null : T0 + peak * HOUR, fellAt: fall === null ? null : T0 + fall * HOUR }, marks, T0 + now * HOUR)
    expect([check(-1, 6, 7), check(0, null, null), check(0, null, 5)]).toEqual([null, null, null])
    expect(check(9, 8, 10)).toMatch(/after the feeding/)
    expect(check(0, 8, 7)).toMatch(/before its peak/)
    expect(check(0, 25, null)).toMatch(/next feeding/)
    expect(check(0, 8, null, 5)).toMatch(/future/)
    expect(check(NaN, null, null)).toMatch(/Check/)
  })
  it('learns only after three peaks', () => {
    const feeds = [0, 24, 48].map(at => feed(at)), peaks = [4, 28.5, 51.5].map(at => seen(at, 'peak'))
    expect(peakModel(jar(), feeds, peaks.slice(0, 2))).toMatchObject({ hours: 6, learnedFrom: 2 })
    const model = peakModel(jar(), feeds, peaks)
    expect(model).toMatchObject({ hours: 4, learnedFrom: 3 })
    expect(model.spread).toBeGreaterThanOrEqual(0.12)
  })
  it('slows down in the fridge and changes the reminder', () => {
    const events = [seen(1, 'fridge-in'), seen(49, 'fridge-out')]
    expect(activeHours(T0, T0 + 50 * HOUR, 22, events)).toBeCloseTo(1 + 48 * 0.06 + 1)
    const cold = status(30, [feed(0)], [seen(1, 'fridge-in')], { fridgeSince: iso(1) })
    expect(cold).toMatchObject({ phase: 'fridge', from: null, overdue: false, dueAt: T0 + 120 * HOUR })
    expect(status(30, [feed(0)]).overdue).toBe(true)
  })
  it('uses corrections and ignores removed feedings', () => {
    const wrong = feed(0), right = feed(1, { replaces: wrong.id }), removed = feed(1, { replaces: right.id, cancelled: true })
    expect(currentFeedings([wrong, right])).toEqual([right])
    expect(currentFeedings([wrong, right, removed])).toEqual([])
  })
  it('measures growth from the height at feeding', () => {
    expect(growth(feed(0), [seen(3, 'check', 80), seen(5, 'check', 100)]).map(item => item.percent)).toEqual([100, 150])
    expect(growth(feed(0, { startHeightMm: null }), [seen(3, 'check', 80)])).toEqual([])
  })
  it('works out a feeding that makes enough', () => {
    const ratio = { starter: 1, flour: 5, water: 4 }
    const mix = feedFor(200, ratio)
    expect(mix).toEqual({ starterGrams: 20, flourGrams: 100, waterGrams: 80 })
    expect(hydrationOf(ratio)).toBe(80)
    for (let total = 5; total < 900; total += 7) { const m = feedFor(total, ratio); expect(m.starterGrams + m.flourGrams + m.waterGrams).toBeGreaterThanOrEqual(total) }
  })
})

describe('calendar file', () => {
  it('has an alarm, escapes text and folds long lines', () => {
    const text = calendarText({ title: 'Feed Bread, Pitt; now', start: T0, note: `${'pão '.repeat(40)}\nsecond line` }, 'x')
    expect(text).toContain('DTSTART:20261220T080000Z\r\nDTEND:20261220T081500Z')
    expect(text).toContain('SUMMARY:Feed Bread\\, Pitt\\; now')
    expect(text).toContain('BEGIN:VALARM')
    expect(text.replace(/\r\n /g, '')).toContain('\\nsecond line')
    for (const line of text.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
  })
})
