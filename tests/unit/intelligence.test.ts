import { describe, expect, it } from 'vitest'
import { bakeFacts, type BakeFacts } from '../../src/domain/history'
import { learnStep } from '../../src/domain/learning'
import { chance, patterns, profileOf } from '../../src/domain/profile'
import { compareIngredients, compareSteps, versionResults } from '../../src/domain/versions'
import type { Bake } from '../../src/models/bake'
import { newId } from '../../src/models/recipe'
import { countryLoaf } from '../fixtures'

const RISE = 'Bulk ferment for 4 hours at 24°C.', t0 = Date.parse('2027-01-01T00:00:00Z')
let day = 0
const bake = (minutes: number, rating: number | null, change: Partial<Bake> = {}, water = 350): Bake => {
  const start = t0 + day++ * 86_400_000, at = (offset: number) => new Date(start + offset * 60_000).toISOString(), content = countryLoaf()
  content.ingredients[1]!.grams = water
  return { id: newId(), ownerId: 'local', deviceId: newId(), revision: 1, createdAt: at(0), updatedAt: at(0), recipeId: 'r', versionId: 'v', category: 'Sourdough', content, scaled: false, starterId: null, status: 'finished', startedAt: at(0), finishedAt: at(minutes), current: 0,
    steps: [{ id: newId(), text: RISE, minutes: 240, recipeMinutes: 240, startedAt: at(0), doneAt: at(minutes) }], changes: [], rating, result: '', photoId: null, ...change }
}
const facts = (items: Bake[]): BakeFacts[] => items.map(item => bakeFacts(item, [], [], []))

describe('comparing versions', () => {
  it('matches ingredients by id, then name, and lists added and removed ones', () => {
    const a = countryLoaf().ingredients, b = [{ ...a[0]!, grams: 450 }, { ...a[1]!, id: newId() }, a[3]!, { ...a[0]!, id: newId(), name: 'Rye', grams: 50 }]
    expect(compareIngredients(a, b).map(row => [row.name, row.a?.grams ?? null, row.b?.grams ?? null, row.changed])).toEqual([['Bread flour', 500, 450, true], ['Water', 350, 350, false], ['Starter', 100, null, true], ['Salt', 10, 10, false], ['Rye', null, 50, true]])
  })
  it('lines up equal steps around a change', () => {
    expect(compareSteps(['Mix', 'Rest', 'Bake'], ['Mix', 'Fold', 'Rest', 'Bake long'])).toEqual([{ a: 'Mix', b: 'Mix', changed: false }, { a: null, b: 'Fold', changed: true }, { a: 'Rest', b: 'Rest', changed: false }, { a: 'Bake', b: 'Bake long', changed: true }])
  })
  it('averages only rated, finished bakes of that version', () => {
    expect(versionResults('v', [bake(240, 4), bake(240, 2), bake(240, null), bake(240, 5, { versionId: 'other' }), bake(240, 5, { status: 'stopped' })])).toEqual({ bakes: 3, rated: 2, average: 3 })
  })
})
describe('patterns', () => {
  it('gives the exact chance for small groups', () => {
    expect(chance([5, 5, 5], [1, 1, 1])).toBeCloseTo(2 / 20)
    expect(chance([3, 3, 3], [3, 3, 3])).toBe(1)
    const big = chance(Array(20).fill(5).concat(Array(5).fill(4)), Array(20).fill(3))
    expect(big).toBeLessThan(0.01)
  })
  it('says nothing from a few bakes and never says confirmed', () => {
    expect(patterns(facts([bake(240, 5), bake(240, 1, {}, 400)]))).toEqual([])
    const wet = [5, 5, 4, 5, 5].map(mark => bake(240, mark, {}, 400)), dry = [2, 3, 2, 2, 3].map(mark => bake(240, mark, {}, 325))
    const found = patterns(facts([...wet, ...dry]))
    expect(found[0]).toMatchObject({ certainty: 'suggested', title: expect.stringMatching(/above \d+% hydration higher/) })
    expect(found.every(item => item.certainty !== 'confirmed')).toBe(true)
  })
  it('finds nothing in marks without a pattern', () => {
    expect(patterns(facts([3, 4, 3, 4, 3, 4, 3, 4].map((mark, index) => bake(240, mark, {}, index % 4 < 2 ? 330 : 390))))).toEqual([])
  })
  it('counts only finished bakes and names what is missing', () => {
    const me = profileOf(facts([bake(240, 4), bake(240, null), bake(240, 5, { status: 'stopped' })]))
    expect(me).toMatchObject({ finished: 2, rated: 1, average: 4 }); expect(me.missing[0]).toContain('1 of 2 bakes have no rating')
  })
})
describe('learned times', () => {
  it('needs three bakes of the same step, then uses their median', () => {
    expect(learnStep(RISE, 'r', [bake(300, 4), bake(310, 4)])).toBeNull()
    expect(learnStep(RISE, 'r', [bake(300, 4), bake(310, 4), bake(330, 4)])).toMatchObject({ minutes: 310, from: 3, reason: expect.stringContaining('5 h 10 min') })
  })
  it('ignores steps left open, stays within half and double, and is quiet when nothing differs', () => {
    expect(learnStep(RISE, 'r', [bake(3000, 4), bake(310, 4), bake(330, 4)])).toBeNull()
    expect(learnStep(RISE, 'r', [bake(700, 4), bake(710, 4), bake(720, 4)])!.minutes).toBe(480)
    expect(learnStep(RISE, 'r', [bake(240, 4), bake(242, 4), bake(238, 4)])).toBeNull()
  })
  it('carries the pace of the user to rising steps of another recipe only', () => {
    const past = [300, 300, 300, 300, 300].map(minutes => bake(minutes, 4))
    expect(learnStep('Proof for 2 hours.', 'new', past)).toMatchObject({ minutes: 150, from: 5 })
    expect(learnStep('Bake for 2 hours.', 'new', past)).toBeNull()
    expect(learnStep('Proof for 2 hours.', 'new', past.slice(1))).toBeNull()
  })
})
