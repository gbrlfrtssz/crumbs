import { describe, expect, it } from 'vitest'
import { analyseRecipe } from '../../src/domain/analysis'
import { contextText, matchTopic, TOPICS, type AskContext } from '../../src/domain/ask'
import { bakeFacts, nextTime } from '../../src/domain/history'
import { EMPTY_REVIEW, type Bake } from '../../src/models/bake'
import { newId } from '../../src/models/recipe'
import { countryLoaf } from '../fixtures'

const steps = [{ id: newId(), text: 'Mix the flour, water, starter and salt.' }, { id: newId(), text: 'Bulk ferment for 4 hours at 24°C.' }, { id: newId(), text: 'Bake at 240°C for 45 minutes.' }]
const now = Date.parse('2027-01-10T08:00:00Z')
const context = (change: Partial<AskContext> = {}): AskContext => ({ content: countryLoaf({ steps }), category: 'Sourdough', version: 2, note: 'Hotter', scaled: false, starter: null, equipment: [], history: [], active: null, now, when: at => new Date(at).toISOString(), span: ms => `${Math.round(ms / 60_000)} min`, ...change })
const bake = (minutes: number, change: Partial<Bake> = {}): Bake => {
  const at = (offset: number) => new Date(now + offset * 60_000).toISOString()
  return { id: newId(), ownerId: 'local', deviceId: newId(), revision: 1, createdAt: at(0), updatedAt: at(0), recipeId: newId(), versionId: newId(), category: 'Sourdough', content: countryLoaf({ steps }), scaled: false, starterId: null, status: 'finished', startedAt: at(0), finishedAt: at(minutes + 60), current: 2,
    steps: [{ id: steps[0]!.id, text: steps[0]!.text, minutes: null, recipeMinutes: null, startedAt: at(0), doneAt: at(10) }, { id: steps[1]!.id, text: steps[1]!.text, minutes: 240, recipeMinutes: 240, startedAt: at(10), doneAt: at(10 + minutes) }, { id: steps[2]!.id, text: steps[2]!.text, minutes: 45, recipeMinutes: 45, startedAt: at(10 + minutes), doneAt: at(55 + minutes) }],
    changes: [], rating: 3, result: '', photoId: null, ...change }
}
const ask = (question: string, change: Partial<AskContext> = {}) => matchTopic(question)?.answer(context(change), question) ?? null

describe('bake facts', () => {
  it('compares the real rise with the recipe and drops steps left open for days', () => {
    expect(bakeFacts(bake(180), [], [], [])).toMatchObject({ riseMinutes: 180, riseRecipe: 240, hydration: expect.closeTo(72.7, 1) })
    expect(bakeFacts(bake(5000), [], [], []).riseMinutes).toBeNull()
  })
  it('finds the latest wish', () => {
    const old = bake(200, { startedAt: '2027-01-01T00:00:00.000Z', review: { ...EMPTY_REVIEW, change: 'Less salt' } })
    expect(nextTime([old, bake(200)])?.id).toBe(old.id)
  })
})
describe('recipe analysis', () => {
  it('stays quiet on a normal loaf', () => expect(analyseRecipe(countryLoaf({ steps }), 'Sourdough')).toEqual([]))
  it('finds missing salt, no leavening, two oven temperatures and unused ingredients', () => {
    const content = countryLoaf({ steps: [{ id: newId(), text: 'Mix flour and water. Bake at 200°C.' }] })
    content.ingredients = [...content.ingredients.slice(0, 2), { id: newId(), name: 'Walnuts', grams: 80, kind: 'other', conversion: 'exact' }]
    expect(analyseRecipe(content, 'Sourdough').map(item => item.title)).toEqual(['No salt with a weight', 'Nothing to make it rise', 'Two oven temperatures', 'Not mentioned in the method'])
  })
})
describe('Ask Crumbs', () => {
  it.each([['My kitchen is 30°C, what changes?', 'temperature'], ['Is my starter ready?', 'starter'], ['the dough is too STICKY', 'sticky'], ['why is my bread so dense', 'dense'], ['when will it be done', 'ready'], ['what do I do now?', 'now'], ['I ran out, what can I use instead of butter?', 'swap'], ['que horas fica pronto?', 'ready']])('%s', (question, id) => expect(matchTopic(question)?.id).toBe(id))
  it('hands over what it does not know', () => expect(matchTopic('Can I freeze this bread?')).toBeNull())
  it('every common question answers in both modes and matches its own text', () => {
    for (const topic of TOPICS) {
      const reply = topic.answer(context(), topic.question)!
      expect(reply.expert.length, topic.id).toBeGreaterThan(20); expect(reply.child.length).toBeGreaterThan(3); expect(reply.child.length).toBeLessThanOrEqual(Math.max(reply.expert.length, 90))
      expect(matchTopic(topic.question)?.id).toBe(topic.id)
    }
  })
  it('uses the numbers of the recipe and the question', () => {
    expect(ask('hydration?')!.expert).toContain('72.7%')
    const hot = ask('My kitchen is 34°C')!
    expect(hot.expert).toContain('about 40% of the time'); expect(hot.certainty).toBe('estimated')
  })
  it('uses the last bake for a dense loaf, and says when it has no clue', () => {
    expect(ask('dense')!.certainty).toBe('uncertain')
    const history = [bakeFacts(bake(150), [], [], [])]
    expect(ask('dense', { history })!.expert).toContain('2.5 hours and the recipe says 4')
  })
  it('writes a context a person can read', () => {
    const text = contextText(context({ history: [bakeFacts(bake(150, { review: { ...EMPTY_REVIEW, change: 'Longer' } }), [], [], [])] }), 'child', 'Why?')
    for (const part of ['Mode: Child', 'Question: Why?', '500 g Bread flour', '2. Bulk ferment', 'version 2, Hotter', 'to change: Longer']) expect(text).toContain(part)
  })
})
