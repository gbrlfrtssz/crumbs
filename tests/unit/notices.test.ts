import { describe, expect, it } from 'vitest'
import { DEFAULT_NOTICES, findNotices, isQuiet, toAnnounce, visible, type Notice, type NoticeInput, type NoticeSettings, type NoticeState } from '../../src/domain/notices'
import type { Bake } from '../../src/models/bake'

const HOUR = 3_600_000, now = new Date(2027, 0, 10, 12, 0).getTime(), iso = (at: number) => new Date(at).toISOString()
const input = (change: Partial<NoticeInput>): NoticeInput => ({ jars: [], plans: [], bakes: [], patterns: [], leadMinutes: 30, targetOf: plan => ({ ...plan, doughAt: Date.parse(plan.doughAt), createdAt: Date.parse(plan.createdAt) }), when: iso, ...change })
const bake = (text: string, change: Partial<Bake> = {}) => ({ id: 'b', status: 'active', current: 0, rating: null, finishedAt: null, content: { title: 'Loaf' }, steps: [{ id: 's', text, minutes: 60, startedAt: iso(now - HOUR - 60_000), doneAt: null }], ...change }) as unknown as Bake
const notice = (id: string, kind: Notice['kind'] = 'starters'): Notice => ({ id, kind, title: id, text: '', href: '', at: now })
const state = (id: string, change: Partial<NoticeState>): NoticeState => ({ id, dismissedAt: null, snoozedUntil: null, notifiedAt: null, ...change })

describe('notices', () => {
  it('watches rising steps closely and gives other steps five minutes', () => {
    expect(findNotices(input({ bakes: [bake('Bulk ferment for 1 hour')] }), now)[0]).toMatchObject({ kind: 'fermentation' })
    expect(findNotices(input({ bakes: [bake('Bake for 1 hour')] }), now)).toEqual([])
    expect(findNotices(input({ bakes: [bake('Bake for 1 hour')] }), now + 5 * 60_000)[0]).toMatchObject({ kind: 'cooking' })
  })
  it('asks for a rating after three hours, for one week', () => {
    const done = bake('x', { status: 'finished', finishedAt: iso(now) }), at = (hours: number) => findNotices(input({ bakes: [done] }), now + hours * HOUR).length
    expect([at(1), at(4), at(24 * 8)]).toEqual([0, 1, 0])
  })
  it('hides what is off, snoozed or dismissed, and brings it back once the time passed', () => {
    const see = (states: NoticeState[], at = now, settings = DEFAULT_NOTICES) => visible([notice('a')], states, settings, at).length
    expect(see([])).toBe(1)
    expect(see([], now, { ...DEFAULT_NOTICES, kinds: { ...DEFAULT_NOTICES.kinds, starters: { on: false, priority: 'high', repeatHours: 1 } } })).toBe(0)
    expect(see([state('a', { snoozedUntil: now + HOUR })])).toBe(0); expect(see([state('a', { snoozedUntil: now + HOUR })], now + 2 * HOUR)).toBe(1)
    expect(see([state('a', { dismissedAt: now })], now + 11 * HOUR)).toBe(0); expect(see([state('a', { dismissedAt: now })], now + 12 * HOUR)).toBe(1)
  })
  it('knows quiet hours over midnight', () => {
    const at = (hour: number) => isQuiet(DEFAULT_NOTICES, new Date(2027, 0, 10, hour).getTime())
    expect([at(21), at(22), at(3), at(7)]).toEqual([false, true, true, false])
  })
  it('announces once, respects quiet hours and priority, and repeats only after a snooze', () => {
    const on: NoticeSettings = { ...DEFAULT_NOTICES, system: true }, night = new Date(2027, 0, 10, 23).getTime(), all = [notice('a'), notice('f', 'fermentation'), notice('i', 'insights')]
    const ids = (states: NoticeState[], at: number, settings = on) => toAnnounce(all, states, settings, at).map(item => item.id)
    expect(ids([], now, DEFAULT_NOTICES)).toEqual([])
    expect(ids([], now)).toEqual(['a', 'f']); expect(ids([], night)).toEqual(['f'])
    expect(ids([state('a', { notifiedAt: now }), state('f', { notifiedAt: now })], now + HOUR)).toEqual([])
    expect(ids([state('a', { notifiedAt: now, snoozedUntil: now + HOUR }), state('f', { notifiedAt: now })], now + 2 * HOUR)).toEqual(['a'])
  })
})
