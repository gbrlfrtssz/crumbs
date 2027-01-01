import { describe, expect, it } from 'vitest'
import { adjustStep, countdown, findDurations, isRinging, isRising, schedule, stepMinutes, stepStartProblem, stepTemperature, targetRise, timerLeft } from '../../src/domain/cooking'
import type { Bake, BakeStep, Timer } from '../../src/models/bake'

const T0 = Date.parse('2026-12-20T08:00:00.000Z'), MIN = 60_000
const at = (minutes: number) => new Date(T0 + minutes * MIN).toISOString()

describe('times inside a step', () => {
  it.each([
    ['Rest for 45 minutes.', 45], ['Bake for 40 to 50 minutes.', 45], ['Rise 1-2 hours', 90], ['Rest for 1 1/2 hours.', 90], ['Rest for 1 hour 30 minutes.', 90],
    ['Prove for an hour and a half.', 90], ['Rest half an hour.', 30], ['Bake at 240°C in a covered dutch oven for 20 minutes, then uncovered for 20 to 25 minutes.', 43],
    ['Bulk ferment at 24°C. Do four sets of folds in the first two hours.', null], ['Fold every 30 minutes for 2 hours.', 120], ['Proof in the fridge overnight.', 600],
    ['Chill overnight, 12 to 14 hours.', 780], ['Boil for 45 seconds on each side.', 1], ['Deixe crescer por 1 hora e meia.', 90], ['Asse a 180°C por 25 minutos.', 25],
    ['Mix 500 g flour with 3 eggs.', null], ['Shape the dough.', null], ['Add a handful of seeds.', null],
  ])('reads %s', (text, minutes) => expect(stepMinutes(text)).toBe(minutes))
  it('offers one timer for each time', () => {
    expect(findDurations('Bake 20 minutes covered, then 20 to 25 minutes uncovered.')).toEqual([{ from: 20, to: 20, label: '20 minutes' }, { from: 20, to: 25, label: '20 to 25 minutes' }])
  })
  it('knows rising steps from baking steps', () => {
    expect(['Bulk ferment for 5 hours.', 'Rest for 30 minutes.', 'Deixe crescer.', 'Bake until risen, 30 minutes.', 'Shape.'].map(isRising)).toEqual([true, true, true, false, false])
    expect(['until doubled', 'risen by about half', 'grown 75%', 'puffy'].map(targetRise)).toEqual([100, 50, 75, null])
    expect(['at 24°C', 'Bake at 240°C', 'at 180°C'].map(stepTemperature)).toEqual([24, null, null])
  })
})

describe('correcting when a step started', () => {
  const bake = { current: 1, steps: [{ startedAt: new Date(T0 + 40_000).toISOString(), doneAt: at(80) }, { startedAt: at(80), doneAt: null }, { startedAt: null, doneAt: null }] } as unknown as Bake
  const check = (index: number, minutes: number) => stepStartProblem(bake, index, T0 + minutes * MIN, T0 + 90 * MIN)
  it('accepts times between the step before and now', () => expect([check(1, 30), check(1, 85), check(1, 0), check(0, -60)]).toEqual([null, null, null, null]))
  it('explains what is wrong', () => {
    expect(check(1, 91)).toMatch(/future/)
    expect(check(1, -1)).toMatch(/Step 1 had not started/)
    expect(check(0, 81)).toMatch(/after the step finished/)
    expect(check(2, 85)).toMatch(/not started yet/)
    expect(check(1, NaN)).toMatch(/Check/)
  })
})

describe('estimates', () => {
  const step = (change: Partial<BakeStep> = {}): BakeStep => ({ id: 's', text: 'Bulk ferment for 5 hours at 24°C until doubled.', minutes: 300, recipeMinutes: 300, startedAt: at(0), doneAt: null, ...change })
  const signs = { risePercent: null, doughC: null, pace: null }
  const later = (minutes: number) => T0 + minutes * MIN
  it('uses the measured rise first', () => {
    expect(adjustStep(step(), { ...signs, risePercent: 50, pace: 'slower' }, later(120))).toMatchObject({ minutes: 240 })
    expect(adjustStep(step(), { ...signs, risePercent: 100 }, later(200))).toMatchObject({ minutes: 200 })
    expect(adjustStep(step(), { ...signs, risePercent: 5 }, later(200))!.minutes).toBe(600)
  })
  it('uses the temperature against the one in the recipe', () => {
    expect(adjustStep(step(), { ...signs, doughC: 28 }, later(60))!.minutes).toBeLessThan(300)
    expect(adjustStep(step(), { ...signs, doughC: 20 }, later(60))!.minutes).toBeGreaterThan(300)
    expect(adjustStep(step(), { ...signs, doughC: 24 }, later(60))).toBeNull()
  })
  it('moves only the time that is left', () => {
    expect(adjustStep(step(), { ...signs, pace: 'faster' }, later(200))).toMatchObject({ minutes: 280, reason: 'You said it is going faster than expected.' })
    expect(adjustStep(step(), { ...signs, pace: 'slower' }, later(200))!.minutes).toBe(320)
  })
  it('leaves baking, finished and untimed steps alone', () => {
    for (const other of [step({ text: 'Bake for 45 minutes.' }), step({ doneAt: at(10) }), step({ minutes: null }), step({ startedAt: null })]) expect(adjustStep(other, { ...signs, pace: 'faster' }, later(20))).toBeNull()
  })
  it('builds the schedule from real times and estimates', () => {
    const bake = { startedAt: at(0), status: 'active', current: 1, steps: [
      step({ minutes: 30, doneAt: at(40) }), step({ minutes: 60, startedAt: at(40) }), step({ minutes: null, startedAt: null }), step({ minutes: 45, startedAt: null }),
    ] } as unknown as Bake
    const minutes = (now: number) => schedule(bake, later(now)).map(row => [(row.start - T0) / MIN, (row.end - T0) / MIN])
    expect(minutes(50)).toEqual([[0, 40], [40, 100], [100, 110], [110, 155]])
    expect(minutes(130)).toEqual([[0, 40], [40, 130], [130, 140], [140, 185]])
    expect(schedule(bake, later(50)).map(row => [row.state, row.guessed])).toEqual([['done', false], ['now', false], ['next', true], ['next', false]])
  })
  it('counts timers from their end time', () => {
    const timer = { endsAt: T0 + 90_000, leftMs: null } as Timer
    expect([timerLeft(timer, T0), isRinging(timer, T0), isRinging(timer, T0 + 90_000)]).toEqual([90_000, false, true])
    expect(isRinging({ ...timer, endsAt: null, leftMs: 0 }, T0)).toBe(false)
    expect([countdown(90_000), countdown(3_725_000), countdown(-5)]).toEqual(['01:30', '1:02:05', '00:00'])
  })
})
