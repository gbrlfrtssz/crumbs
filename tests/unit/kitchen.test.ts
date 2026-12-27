import { describe, expect, it } from 'vitest'
import { comparePantry, kitchenNotes, lastUsed, substitutionsFor } from '../../src/domain/kitchen'
import type { Bake } from '../../src/models/bake'
import type { Equipment, PantryItem } from '../../src/models/kitchen'
import { newId } from '../../src/models/recipe'
import { countryLoaf } from '../fixtures'

const at = '2027-01-01T00:00:00.000Z', base = () => ({ id: newId(), ownerId: 'local', deviceId: newId(), revision: 1, createdAt: at, updatedAt: at, deletedAt: null })
const flour = (change: Partial<PantryItem>): PantryItem => ({ ...base(), kind: 'flour', name: 'Flour', brand: '', product: '', notes: '', protein: null, flourType: null, milling: null, absorption: null, yeastType: null, fatPercent: null, ...change })
const tool = (change: Partial<Equipment>): Equipment => ({ ...base(), type: 'oven', name: 'Oven', notes: '', maxC: null, offsetC: null, precisionG: null, capacityG: null, ...change })

describe('pantry', () => {
  it('compares by recorded absorption first, then protein, and admits when it cannot', () => {
    expect(comparePantry(flour({ name: 'A', absorption: 62, protein: 13 }), flour({ name: 'B', absorption: 70, protein: 10 }))[0]).toMatchObject({ title: 'B takes more water', certainty: 'estimated', detail: expect.stringContaining('40 g') })
    expect(comparePantry(flour({ name: 'A', protein: 13 }), flour({ name: 'B', protein: 10 }))[0]).toMatchObject({ title: 'A is stronger', certainty: 'suggested' })
    expect(comparePantry(flour({}), flour({ protein: 10 }))[0]!.certainty).toBe('uncertain')
    expect(comparePantry(flour({}), flour({ kind: 'salt' }))[0]!.title).toBe('Different kinds')
  })
  it('keeps yeast swaps consistent in both directions', () => {
    const factor = (from: string, to: string) => substitutionsFor('yeast').find(swap => swap.from === from && swap.to === to)!.factor
    expect(factor('instant yeast', 'active dry yeast') * factor('active dry yeast', 'instant yeast')).toBeCloseTo(1)
    expect(factor('instant yeast', 'fresh yeast') * factor('fresh yeast', 'instant yeast')).toBeCloseTo(1)
  })
  it('finds the product used last for the same ingredient', () => {
    const bake = (startedAt: string, pantryId?: string) => { const content = countryLoaf(); return { startedAt, content, used: pantryId ? [{ ingredientId: content.ingredients[0]!.id, pantryId }] : [] } as unknown as Bake }
    expect(lastUsed(' bread FLOUR', [bake('2027-01-01', 'old'), bake('2027-01-03', 'new'), bake('2027-01-04')])).toBe('new')
    expect(lastUsed('Rye', [bake('2027-01-01', 'old')])).toBeNull()
  })
})
describe('kitchen notes', () => {
  const titles = (tools: Equipment[], change = {}) => kitchenNotes(countryLoaf(change), tools).map(note => note.title)
  it('says nothing without equipment', () => expect(titles([])).toEqual([]))
  it('uses the limit, the measured difference and the fan', () => {
    expect(titles([tool({ maxC: 220 })])).toContain('Oven does not reach 240°C')
    expect(titles([tool({ offsetC: 15 })])).toContain('Set Oven to 225°C')
    expect(titles([tool({ offsetC: -10 })])).toContain('Set Oven to 250°C')
    expect(titles([tool({ type: 'fan', name: 'Fan' })])).toContain('Fan has a fan')
  })
  it('points at small weights and missing tools', () => {
    expect(titles([tool({ type: 'scale', precisionG: 5 })])).toContain('Small weights for your scale')
    expect(titles([tool({ type: 'scale', precisionG: 1 })])).not.toContain('Small weights for your scale')
    const steps = [{ id: newId(), text: 'Bake in a Dutch oven.' }]
    expect(titles([tool({})], { steps })).toContain('You have no dutch oven registered')
    expect(titles([tool({ type: 'dutch' })], { steps })).toEqual([])
  })
})
