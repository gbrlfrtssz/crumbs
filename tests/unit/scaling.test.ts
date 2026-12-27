import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { summarise } from '../../src/domain/bakers'
import { factorForTotal, isOriginal, originalScale, readYield, scaledContent, scaleIngredients, scaleNotes, writeYield, type ScaleState } from '../../src/domain/scaling'
import { formatWeight, toGrams, weightInput } from '../../src/domain/units'
import { contentSchema, newId } from '../../src/models/recipe'
import { countryLoaf } from '../fixtures'

const loaf = countryLoaf()
const [flour, water, starter] = loaf.ingredients.map(item => item.id) as [string, string, string]
const with_ = (part: Partial<ScaleState>): ScaleState => ({ ...originalScale(loaf), ...part })
const grams = (state: ScaleState) => scaleIngredients(loaf, state).map(item => item.grams)
const titles = (state: ScaleState, content = loaf) => scaleNotes(content, state, scaleIngredients(content, state), false).map(note => note.title)

describe('scaling', () => {
  it('doubles without changing proportions (worked by hand)', () => {
    expect(grams(with_({ factor: 2, pieces: 2 }))).toEqual([1000, 700, 200, 20])
    expect(titles(with_({ factor: 2, pieces: 2 }))).toEqual([])
  })
  it('matches the example in the approved plan when the starter is locked', () => {
    const state = with_({ factor: 2, pieces: 2, locks: { [starter]: 100 } })
    expect(grams(state)).toEqual([1000, 700, 100, 20])
    expect(summarise(scaleIngredients(loaf, state)).hydration).toBeCloseTo(71.43, 2)
    expect(titles(state)).toEqual(['Hydration went down', 'Less starter for the flour'])
  })
  it('reaches a hydration by changing only the water', () => {
    const state = with_({ hydration: 80 })
    expect(grams(state)).toEqual([500, 390, 100, 10])
    expect(summarise(scaleIngredients(loaf, state)).hydration).toBe(80)
    expect(titles(with_({ hydration: 30, locks: { [flour]: 20 } }))).toContain('That hydration cannot be reached')
  })
  it('keeps decimals for small weights and rounds the rest', () => {
    expect(grams(with_({ factor: 0.333 }))).toEqual([167, 117, 33, 3.3])
    expect(grams(with_({ factor: 0.333, step: 5 }))).toEqual([165, 115, 35, 3.3])
  })
  it('never touches as-needed ingredients', () => {
    const content = countryLoaf()
    content.ingredients[3]!.grams = null
    expect(scaleIngredients(content, { ...originalScale(content), factor: 3 })[3]!.grams).toBeNull()
  })
  it('returns to exactly the original, whatever happened before', () => {
    const before = JSON.stringify(loaf)
    fc.assert(fc.property(fc.double({ min: 0.05, max: 40, noNaN: true }), factor => {
      scaleIngredients(loaf, with_({ factor }))
      scaledContent(loaf, with_({ factor }))
      expect(JSON.stringify(loaf)).toBe(before)
      expect(grams(originalScale(loaf))).toEqual([500, 350, 100, 10])
    }))
  })
  it('finds the factor for any total, with locks and a hydration target', () => {
    fc.assert(fc.property(fc.integer({ min: 700, max: 9000 }), fc.option(fc.double({ min: 1, max: 400, noNaN: true })), fc.option(fc.integer({ min: 55, max: 95 })), (total, lock, hydration) => {
      const state = with_({ locks: lock === null ? {} : { [starter]: lock }, hydration, step: 0.1 })
      const factor = factorForTotal(loaf, state, total)
      if (factor === null) return
      expect(Math.abs(summarise(scaleIngredients(loaf, { ...state, factor })).total - total)).toBeLessThan(0.5)
    }), { numRuns: 500 })
    expect(factorForTotal(loaf, with_({ locks: { [flour]: 500, [water]: 350 } }), 600)).toBeNull()
  })
  it('warns about eggs and piece weight, and says nothing about the oven it did not change', () => {
    const content = countryLoaf()
    content.ingredients.push({ id: newId(), name: 'Eggs', grams: 200, kind: 'egg', conversion: 'approximate' })
    expect(titles({ ...originalScale(content), factor: 0.6 }, content)).toEqual(['Baking time may change', 'Not a whole number of eggs'])
  })
  it('makes a valid version that forgets source wording that no longer fits', () => {
    const content = countryLoaf()
    content.ingredients[3] = { ...content.ingredients[3]!, originalText: '2 tsp salt', conversion: 'approximate' }
    const next = contentSchema.parse(scaledContent(content, { ...originalScale(content), factor: 2, pieces: 2 }))
    expect(next.yieldText).toBe('2 loaves')
    expect(next.ingredients[3]).toMatchObject({ grams: 20, conversion: 'approximate' })
    expect(next.ingredients[3]!.originalText).toBeUndefined()
    expect([next.ovenC, next.totalMinutes, next.steps]).toEqual([content.ovenC, content.totalMinutes, content.steps])
  })
  it('reads and writes what a recipe makes', () => {
    expect([readYield('1 loaf'), readYield('About 12 rolls'), readYield(''), readYield('One tray')].map(y => y.count)).toEqual([1, 12, 1, 1])
    expect([writeYield('1 loaf', 3), writeYield('4 bases', 1), writeYield('12 pãezinhos', 24), writeYield('', 2), writeYield('2 loaves', 5)])
      .toEqual(['3 loaves', '1 base', '24 pãezinhos', '2 pieces', '5 loaves'])
  })
  it('knows when nothing changed', () => {
    expect(isOriginal(loaf, originalScale(loaf))).toBe(true)
    expect(isOriginal(loaf, with_({ locks: { [flour]: 400 } }))).toBe(false)
  })
})

describe('units', () => {
  it('shows ounces and pounds, and stores grams', () => {
    expect([formatWeight(500, 'metric'), formatWeight(100, 'imperial'), formatWeight(960, 'imperial'), formatWeight(453.592, 'imperial'), weightInput(10, 'imperial')])
      .toEqual(['500 g', '3.5 oz', '2 lb 1.9 oz', '1 lb 0.0 oz', '0.35'])
    expect(toGrams(16, 'imperial')).toBeCloseTo(453.592, 2)
  })
})
