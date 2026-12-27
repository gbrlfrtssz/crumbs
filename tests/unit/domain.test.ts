import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { bakersPercent, splitStarter, suggestKind, summarise } from '../../src/domain/bakers'
import { blankDraft, draftFrom, readDraft, sameContent } from '../../src/domain/draft'
import { formatGrams, formatMinutes, parseNumber } from '../../src/domain/format'
import { filterLibrary, NO_FILTERS } from '../../src/domain/library'
import { INGREDIENT_KINDS, type IngredientKind, type LibraryItem } from '../../src/models/recipe'
import { countryLoaf } from '../fixtures'

const item = (change = {}, recipe = {}) => ({
  recipe: { id: '1', category: 'Sourdough', tags: [], favourite: false, createdAt: '2026-01-01', ...recipe }, version: { content: countryLoaf(change) },
}) as unknown as LibraryItem

describe('baker’s maths', () => {
  it('counts the flour and water inside the starter (worked by hand)', () => {
    const dough = summarise(countryLoaf().ingredients)
    expect(dough).toMatchObject({ flour: 550, water: 400, total: 960, estimated: false })
    expect(dough.hydration).toBeCloseTo(72.727, 3)
    expect(bakersPercent(500, dough.flour)).toBeCloseTo(90.909, 3)
  })
  it('uses the real hydration of a stiff starter', () => {
    const parts = splitStarter(150, 50)
    expect(parts.flour).toBeCloseTo(100)
    expect(parts.water).toBeCloseTo(50)
  })
  it('marks milk and eggs as estimated', () => {
    const dough = summarise([{ grams: 400, kind: 'flour' }, { grams: 200, kind: 'egg' }, { grams: 60, kind: 'milk' }])
    expect(dough.estimated).toBe(true)
    expect(dough.hydration).toBeCloseTo(50.55)
  })
  it('leaves as-needed ingredients out', () => {
    expect(summarise([...countryLoaf().ingredients, { grams: null, kind: 'flour' }])).toMatchObject({ flour: 550, total: 960 })
  })
  it('has no hydration without flour or without water', () => {
    expect(summarise([{ grams: 100, kind: 'water' }]).hydration).toBeNull()
    expect(summarise([{ grams: 100, kind: 'flour' }]).hydration).toBeNull()
    expect(summarise([]).total).toBe(0)
  })
  it('keeps hydration when every weight grows together, for any dough', () => {
    const kinds = fc.constantFrom(...Object.keys(INGREDIENT_KINDS) as IngredientKind[])
    const row = fc.record({ grams: fc.double({ min: 0.1, max: 5000, noNaN: true }), kind: kinds, starterHydration: fc.integer({ min: 40, max: 200 }) })
    fc.assert(fc.property(fc.array(row, { minLength: 1, maxLength: 15 }), fc.double({ min: 0.1, max: 20, noNaN: true }), (rows, factor) => {
      const before = summarise(rows), after = summarise(rows.map(r => ({ ...r, grams: r.grams * factor })))
      expect(after.total).toBeCloseTo(before.total * factor, 4)
      if (before.hydration === null) expect(after.hydration).toBeNull()
      else expect(Math.abs(after.hydration! - before.hydration) / before.hydration).toBeLessThan(1e-9)
    }), { numRuns: 500 })
  })
  it('suggests sensible types', () => {
    const names = { 'Rye starter': 'starter', 'Whole wheat flour': 'flour', 'Instant yeast': 'yeast', 'Milk chocolate': 'other', Eggs: 'egg', 'Olive oil': 'fat', 'Coconut water': 'water', Raisins: null }
    for (const [name, kind] of Object.entries(names)) expect(suggestKind(name), name).toBe(kind)
  })
})

describe('typed numbers', () => {
  it.each([['350', 350], ['350.5', 350.5], ['350,5', 350.5], ['1,000', 1000], ['12,500.5', 12500.5], [' 7 ', 7], ['.5', 0.5]])('reads %s', (text, value) => expect(parseNumber(text)).toBe(value))
  it.each(['', 'abc', '-5', '1e3', '3 g', '1.2.3'])('refuses %s', text => expect(parseNumber(text)).toBeNull())
  it('rounds only for the screen', () => {
    expect([formatGrams(1.25), formatGrams(9.98), formatGrams(10.4), formatGrams(1234.5)]).toEqual(['1.3', '10', '10', '1,235'])
    expect([formatMinutes(45), formatMinutes(120), formatMinutes(1475)]).toEqual(['45 min', '2 h', '24 h 35 min'])
  })
})

describe('library filters', () => {
  const items = [item(), item({ title: 'Focaccia', totalMinutes: 120, ovenC: 200 }, { id: '2', category: 'Flatbread', createdAt: '2026-02-01', tags: ['café'] }), item({ title: 'Cookies', ovenC: null }, { id: '3', category: 'Sweets' })]
  const ids = (change: object) => filterLibrary(items, { ...NO_FILTERS, ...change }).map(i => i.recipe.id)
  it('searches names, ingredients and tags, ignoring accents', () => {
    expect(ids({ query: 'focac' })).toEqual(['2'])
    expect(ids({ query: 'STARTER flour' })).toHaveLength(3)
    expect(ids({ query: 'cafe' })).toEqual(['2'])
    expect(ids({ query: 'focaccia zzz' })).toEqual([])
  })
  it('puts limits in one band only', () => {
    expect(ids({ time: 'low' })).toEqual(['2'])
    expect(ids({ time: 'mid' })).toEqual([])
    expect(filterLibrary([item({ totalMinutes: null })], { ...NO_FILTERS, time: 'low' })).toEqual([])
    expect(ids({ oven: 'low' })).toEqual([])
    expect(ids({ oven: 'mid' })).toEqual(['2'])
  })
  it('leaves sweets out of hydration filters', () => expect(ids({ hydration: 'high' })).toEqual(['2', '1']))
  it('sorts by name', () => expect(ids({ sort: 'name' })).toEqual(['3', '1', '2']))
})

describe('drafts', () => {
  const recipe = { recipe: { id: 'r', category: 'Sourdough', tags: ['a', 'b'] }, version: { content: countryLoaf() } } as unknown as LibraryItem
  it('round-trips a recipe without changing it', () => {
    const result = readDraft(draftFrom(recipe), recipe.version.content)
    expect(result.ok && sameContent(result.content, recipe.version.content)).toBe(true)
    expect(result.ok && result.meta.tags).toEqual(['a', 'b'])
  })
  it('lists every problem at once', () => {
    const result = readDraft(blankDraft())
    expect(result.ok ? [] : result.errors).toEqual(['Add a recipe name.', 'Add at least one ingredient.', 'Add at least one step.'])
  })
  it('keeps parts and as-needed amounts, and treats an empty time as not set', () => {
    const content = countryLoaf({ totalMinutes: null })
    content.ingredients[0] = { ...content.ingredients[0]!, part: 'For the dough' }
    content.ingredients[3] = { ...content.ingredients[3]!, grams: null }
    const draft = draftFrom({ ...recipe, version: { content } } as unknown as LibraryItem)
    expect([draft.hours, draft.minutes]).toEqual(['', ''])
    const result = readDraft(draft, content)
    expect(result.ok && sameContent(result.content, content)).toBe(true)
    draft.hours = '0'
    const zero = readDraft(draft, content)
    expect(zero.ok && zero.content.totalMinutes).toBeNull()
  })
  it('never saves an unreadable weight', () => {
    const draft = draftFrom(recipe)
    draft.ingredients[0]!.grams = '5OO'
    expect(readDraft(draft).ok).toBe(false)
  })
  it('keeps the source text only while the amount is untouched', () => {
    const content = countryLoaf()
    content.ingredients[3] = { ...content.ingredients[3]!, originalText: '2 tsp salt', conversion: 'approximate' }
    const draft = draftFrom({ ...recipe, version: { content } } as unknown as LibraryItem)
    const same = readDraft(draft, content)
    expect(same.ok && same.content.ingredients[3]).toMatchObject({ originalText: '2 tsp salt', conversion: 'approximate' })
    draft.ingredients[3]!.grams = '12'
    const edited = readDraft(draft, content)
    expect(edited.ok && edited.content.ingredients[3]).toMatchObject({ grams: 12, conversion: 'exact' })
    expect(edited.ok && edited.content.ingredients[3]!.originalText).toBeUndefined()
  })
})
