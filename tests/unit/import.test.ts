import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { changeCups, readReview, reviewWarnings, rowState, startReview, summariseReview } from '../../src/domain/importReview'
import { likelyCups, readIngredient, readRecipe } from '../../src/domain/importText'
import { contentSchema } from '../../src/models/recipe'
import { PT, SOURDOUGH, US } from '../sources'

const titles = (review: ReturnType<typeof startReview>) => reviewWarnings(review!).map(item => item.title)

describe('one ingredient line', () => {
  it.each([
    ['500g strong white bread flour', 500, 'exact', 'strong white bread flour', 'flour'],
    ['300 g (2 1/2 cups) plain flour', 300, 'exact', 'plain flour', 'flour'],
    ['2 cups (240g) flour, plus extra', 240, 'exact', 'flour, plus extra', 'flour'],
    ['Strong bread flour 800g (89%)', 800, 'exact', 'Strong bread flour', 'flour'],
    ['Water: 350g', 350, 'exact', 'Water', 'water'],
    ['1,000 g flour', 1000, 'exact', 'flour', 'flour'],
    ['1.5 kg de farinha', 1500, 'exact', 'farinha', 'flour'],
    ['1 lb 2 oz flour', 510, 'exact', 'flour', 'flour'],
    ['100g/3½oz butter', 100, 'exact', 'butter', 'fat'],
    ['10g/2 tsp salt', 10, 'exact', 'salt', 'salt'],
    ['Active starter 180-200g', 190, 'approximate', 'Active starter', 'starter'],
    ['1½ cups warm water', 375, 'approximate', 'warm water', 'water'],
    ['2 tbsp olive oil', 34, 'approximate', 'olive oil', 'fat'],
    ['8 fl oz milk', 241, 'approximate', 'milk', 'milk'],
    ['3 colheres (sopa) de manteiga', 43, 'approximate', 'manteiga', 'fat'],
    ['2 ovos', 100, 'approximate', 'ovos', 'egg'],
    ['3 egg yolks', 54, 'approximate', 'egg yolks', 'egg'],
    ['1 packet instant yeast', 7, 'approximate', 'instant yeast', 'yeast'],
    ['Salt, to taste', null, 'missing', 'Salt, to taste', 'salt'],
    ['1 cup raisins', null, 'missing', 'raisins', 'other'],
    ['0 g sugar', null, 'missing', 'sugar', 'sugar'],
  ])('reads %s', (line, grams, state, name, kind) => {
    expect(readIngredient(line, 'au')).toMatchObject({ raw: line, grams, state, name, kind })
  })
  it('uses the chosen cup size', () => {
    expect([readIngredient('1 cup water', 'us').grams, readIngredient('1 cup water', 'au').grams]).toEqual([237, 250])
    expect([likelyCups(US), likelyCups('1 cup flour, bake at 180°C')]).toEqual(['us', 'au'])
  })
})

describe('a whole recipe', () => {
  it('takes the total time only when the source states it', () => {
    expect(readRecipe(US, 'us')).toMatchObject({ title: 'Honey Oat Sandwich Loaf', yieldText: '1 loaf', totalMinutes: null, ovenC: 190, ovenFromF: 375 })
    expect(readRecipe(PT, 'au')).toMatchObject({ title: 'Pão de leite da vó', totalMinutes: 160, ovenC: 180 })
  })
  it('keeps the parts of a recipe', () => {
    const recipe = readRecipe(SOURDOUGH, 'au')
    expect(recipe.ingredients.map(item => item.part)).toEqual([...Array(5).fill('For the dough'), 'For the crust'])
    expect(recipe.steps).toHaveLength(4)
  })
  it('works without headings', () => {
    const recipe = readRecipe('Quick flatbread\n300 g flour\n180 g water\nMix, rest and cook in a hot pan.', 'au')
    expect([recipe.title, recipe.ingredients.length, recipe.steps.length]).toEqual(['Quick flatbread', 2, 1])
  })
  it('accounts for every line of any text', () => {
    const words = fc.constantFrom('Ingredients', 'Method', 'Notes', 'For the top:', '500 g flour', '2 cups milk', 'Salt', 'Mix it well.', '1. Bake at 200°C.', 'Serves 4', 'Prep time: 10 min', 'Total time: 1 h', 'Lovely bread', '')
    fc.assert(fc.property(fc.array(fc.oneof(words, fc.string({ maxLength: 60 })), { maxLength: 25 }), lines => {
      const recipe = readRecipe(lines.join('\n'), 'au')
      const kept = [recipe.title, recipe.description, recipe.yieldText, ...recipe.ingredients.flatMap(i => [i.raw, i.part ?? '']), ...recipe.steps.map(s => s.text), ...recipe.unused.map(u => u.text)].join('\n')
      for (const line of ['Lovely bread', 'Mix it well.', 'Prep time: 10 min']) if (lines.includes(line)) expect(kept).toContain(line)
    }), { numRuns: 400 })
  })
})

describe('the review', () => {
  it('finds the planted mistakes and never edits the recipe for them', () => {
    const review = startReview(US, 'text')!
    expect(titles(review)).toEqual(['Oven converted', 'Honey is not in the ingredients', 'Oil is not in the method', 'Lines kept out of the recipe'])
    expect(readReview(review)).toMatchObject({ ok: false, errors: ['Rolled oats, for the top needs a weight above 0, or mark it as needed.'] })
    const ready = { ...review, rows: review.rows.map(row => rowState(row) === 'missing' ? { ...row, asNeeded: true } : row) }
    expect(titles(ready)[0]).toBe('Hydration does not match')
    const result = readReview(ready)
    if (!result.ok) throw new Error(result.errors.join())
    contentSchema.parse(result.content)
    expect(result.content.totalMinutes).toBeNull()
    expect(result.content.ingredients[0]).toMatchObject({ grams: 423, conversion: 'approximate', originalText: '3 1/2 cups bread flour' })
    expect(result.content.ingredients.at(-1)).toMatchObject({ grams: null, conversion: 'exact' })
  })
  it('raises no false alarm on clean recipes', () => {
    expect(titles(startReview(PT, 'text'))).toEqual([])
    expect(titles(startReview(SOURDOUGH, 'text'))).toEqual([])
    expect(summariseReview(startReview(SOURDOUGH, 'text')!).hydration).toBeCloseTo(72.86, 1)
  })
  it('changes cups without touching typed weights', () => {
    const review = startReview(US, 'text')!
    review.rows[1] = { ...review.rows[1]!, grams: '300', edited: true }
    expect(changeCups(review, 'au').rows.slice(0, 2).map(row => row.grams)).toEqual(['446', '300'])
  })
  it('keeps the label from Crumbs Reader and stops at unreadable words', () => {
    const review = startReview('[Crumbs Reader: AI draft]\nRye\nIngredients\n500 g rye [?]\nMethod\nBake.', 'text')!
    expect([review.origin, review.title]).toEqual(['ai', 'Rye'])
    const result = readReview(review)
    expect(result.ok ? '' : result.errors.join()).toContain('[?]')
    expect(startReview('hello', 'text')).toBeNull()
  })
})
