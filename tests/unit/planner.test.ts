import { describe, expect, it } from 'vitest'
import { bestParts, partsOptions, planStarter, starterNeed, afterDough } from '../../src/domain/planner'
import { newId } from '../../src/models/recipe'
import type { Feeding, Observation, Starter } from '../../src/models/starter'
import { countryLoaf } from '../fixtures'

const HOUR = 3_600_000, now = Date.parse('2027-01-10T08:00:00Z'), iso = (at: number) => new Date(at).toISOString()
const owner = { ownerId: 'local', deviceId: newId() }
const starter = (change: Partial<Starter> = {}): Starter => ({
  id: 'a', ...owner, revision: 1, createdAt: iso(now), updatedAt: iso(now), deletedAt: null, name: 'Bob', flour: 'White', ratio: { starter: 1, flour: 1, water: 1 },
  roomC: 22, feedEveryHours: 24, fridgeEveryDays: 5, fridgeSince: null, reactivatingSince: null, notes: '', ...change,
})
const fed = (at: number, grams = [20, 100, 100]): Feeding => ({ id: newId(), ...owner, starterId: 'a', at: iso(at), createdAt: iso(at), starterGrams: grams[0]!, flourGrams: grams[1]!, waterGrams: grams[2]!, flour: '', tempC: 22, startHeightMm: null, note: '', replaces: null, cancelled: false })
const seen = (at: number, kind: Observation['kind']): Observation => ({ id: newId(), ...owner, subjectId: 'a', at: iso(at), createdAt: iso(at), kind, heightMm: null, tempC: null, bubbles: null, consistency: null, aroma: null, note: '' })
const target = { doughAt: now + 30 * HOUR, needGrams: 100, extraGrams: 20, starterHydration: 100, roomC: 22, parts: 1, createdAt: now }

describe('starter planning', () => {
  it('works back from the start of the dough', () => {
    const plan = planStarter({ starter: starter(), feedings: [fed(now - 2 * HOUR)], observations: [] }, target, now)
    expect(plan.feeds.map(feed => feed.kind)).toEqual(['build'])
    expect((target.doughAt - plan.feeds[0]!.at) / HOUR).toBeCloseTo(6, 5)
    const { starterGrams, flourGrams, waterGrams } = plan.feeds[0]!.amounts
    expect(starterGrams + flourGrams + waterGrams).toBeGreaterThanOrEqual(120)
    expect(plan.late).toBe(false)
  })
  it('needs more time in a cold kitchen, for a bigger feed, and wakes a starter from the fridge', () => {
    const facts = { starter: starter(), feedings: [fed(now)], observations: [] }
    const start = (change: object) => planStarter(facts, { ...target, ...change }, now).feeds.at(-1)!.at
    expect(start({ roomC: 18 })).toBeLessThan(start({}))
    expect(start({ parts: 5 })).toBeLessThan(start({}))
    const cold = { ...facts, starter: starter({ fridgeSince: iso(now - 3 * 24 * HOUR) }), feedings: [fed(now - 3 * 24 * HOUR)] }
    const plan = planStarter(cold, target, now)
    expect(plan.feeds.map(feed => feed.kind)).toEqual(['refresh', 'build'])
    expect(plan.takeOutAt).toBe(plan.feeds[0]!.at - HOUR)
    expect(planStarter({ ...cold, feedings: [fed(now - 20 * 24 * HOUR)] }, target, now).feeds).toHaveLength(3)
  })
  it('says when there is no time left, and the earliest start works', () => {
    const facts = { starter: starter(), feedings: [fed(now - HOUR, [5, 5, 5])], observations: [] }
    const late = planStarter(facts, { ...target, doughAt: now + 2 * HOUR }, now)
    expect(late.late).toBe(true)
    expect(planStarter(facts, { ...target, doughAt: late.earliest }, now).late).toBe(false)
  })
  it('follows the real feeding once it is recorded, and the marked peak after that', () => {
    const at = target.doughAt - 5 * HOUR, facts = { starter: starter(), feedings: [fed(now - 24 * HOUR), fed(at, [40, 40, 40])], observations: [] as Observation[] }
    const plan = planStarter(facts, target, at + HOUR)
    expect(plan.feeds).toEqual([])
    expect((plan.built!.readyAt - target.doughAt) / HOUR).toBeCloseTo(1, 1)
    expect(plan.built!.enough).toBe(true)
    const peaked = planStarter({ ...facts, observations: [seen(at + 4 * HOUR, 'peak')] }, target, at + 4.1 * HOUR)
    expect(peaked.built!.readyAt).toBe(at + 4 * HOUR)
  })
  it('uses a feeding made before the plan only when it is big enough', () => {
    const at = target.doughAt - 6 * HOUR, facts = (grams: number[]) => ({ starter: starter(), feedings: [fed(at, grams)], observations: [] })
    expect(planStarter(facts([50, 50, 50]), { ...target, createdAt: Infinity }, at + HOUR).built).not.toBeNull()
    expect(planStarter(facts([10, 10, 10]), { ...target, createdAt: Infinity }, at + HOUR).built).toBeNull()
  })
  it('a wake-up feeding is not taken for the last one', () => {
    const plan = planStarter({ starter: starter(), feedings: [fed(now + HOUR, [40, 40, 40])], observations: [] }, target, now + 2 * HOUR)
    expect(plan.built).toBeNull()
    expect(plan.feeds.map(feed => feed.kind)).toEqual(['build'])
  })
  it('prefers a feed size that is possible and not at night', () => {
    const options = partsOptions({ starter: starter(), feedings: [fed(now)], observations: [] }, target, now)
    const best = options.find(item => item.parts === bestParts(options))!
    expect(best.late).toBe(false)
    if (options.some(item => !item.late && !item.night)) expect(best.night).toBe(false)
    expect(bestParts([{ parts: 1, at: 0, hours: 1, night: true, late: false }, { parts: 2, at: 0, hours: 1, night: false, late: false }])).toBe(2)
  })
  it('reads the need from the recipe and runs the method forward', () => {
    const content = countryLoaf({ steps: [{ id: newId(), text: 'Rest for 30 minutes.' }, { id: newId(), text: 'Shape.' }] })
    expect(starterNeed(content)).toEqual({ grams: 100, hydration: 100 })
    expect(afterDough(content, 0).at(-1)).toMatchObject({ start: 30 * 60_000, end: 40 * 60_000, guessed: true })
  })
})
