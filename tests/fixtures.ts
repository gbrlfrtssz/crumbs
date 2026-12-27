import { newId, type RecipeContent, type RecipeMeta } from '../src/models/recipe'

export const meta: RecipeMeta = { category: 'Sourdough', tags: ['overnight'] }
export function countryLoaf(change: Partial<RecipeContent> = {}): RecipeContent {
  const row = (name: string, grams: number, kind: RecipeContent['ingredients'][number]['kind']) =>
    ({ id: newId(), name, grams, kind, conversion: 'exact' as const })
  return {
    title: 'Country loaf', description: '', difficulty: 'Medium', totalMinutes: 1440, ovenC: 240, yieldText: '1 loaf',
    ingredients: [row('Bread flour', 500, 'flour'), row('Water', 350, 'water'), { ...row('Starter', 100, 'starter'), starterHydration: 100 }, row('Salt', 10, 'salt')],
    steps: [{ id: newId(), text: 'Mix.' }, { id: newId(), text: 'Bake.' }], ...change,
  }
}
