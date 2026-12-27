// What deserves attention now, worked out from the records. Nothing here changes them.
import type { Bake } from '../models/bake'
import type { Plan } from '../models/plan'
import { isRising } from './cooking'
import type { Finding } from './certainty'
import { planStarter, type PlanTarget, type StarterFacts } from './planner'
import { starterStatus } from './starters'

const MINUTE = 60_000, HOUR = 60 * MINUTE
export const NOTICE_KINDS = { starters: 'Starters', fermentation: 'Fermentation', cooking: 'Cooking', planner: 'Planner', insights: 'Insights' } as const
export type NoticeKind = keyof typeof NOTICE_KINDS
export type Priority = 'low' | 'normal' | 'high'
export interface KindSettings { on: boolean; priority: Priority; /** Hours until a dismissed notice may return. 0 means never. */ repeatHours: number }
export interface NoticeSettings { kinds: Record<NoticeKind, KindSettings>; quiet: { on: boolean; from: string; to: string }; leadMinutes: number; system: boolean }
export const DEFAULT_NOTICES: NoticeSettings = {
  kinds: {
    starters: { on: true, priority: 'normal', repeatHours: 12 }, fermentation: { on: true, priority: 'high', repeatHours: 1 }, cooking: { on: true, priority: 'normal', repeatHours: 1 },
    planner: { on: true, priority: 'high', repeatHours: 2 }, insights: { on: true, priority: 'low', repeatHours: 168 },
  },
  quiet: { on: true, from: '22:00', to: '07:00' }, leadMinutes: 30, system: false,
}
export interface Notice { id: string; kind: NoticeKind; title: string; text: string; href: string; at: number }
export interface NoticeState { id: string; dismissedAt: number | null; snoozedUntil: number | null; notifiedAt: number | null }

export interface NoticeInput { jars: readonly StarterFacts[]; plans: readonly Plan[]; bakes: readonly Bake[]; patterns: readonly Finding[]; leadMinutes: number; targetOf: (plan: Plan) => PlanTarget; when: (at: number) => string }

export function findNotices({ jars, plans, bakes, patterns, leadMinutes, targetOf, when }: NoticeInput, now: number): Notice[] {
  const found: Notice[] = [], lead = leadMinutes * MINUTE
  for (const { starter, feedings, observations } of jars) {
    const status = starterStatus(starter, feedings, observations, now), href = `starter-${starter.id}`
    if (status.overdue) found.push({ id: `feed:${starter.id}:${status.dueAt}`, kind: 'starters', title: `${starter.name} is due for a feeding.`, text: starter.fridgeSince ? 'It is in the fridge.' : '', href, at: status.dueAt! })
    else if (status.phase === 'peak' && status.peakedAt === null && status.from !== null) found.push({ id: `peak:${status.feed!.id}`, kind: 'starters', title: `${starter.name} may be close to its peak.`, text: 'Estimated. Have a look and mark the peak when you see it.', href, at: status.from })
  }
  for (const plan of plans) {
    const doughAt = Date.parse(plan.doughAt), href = `plan-${plan.id}`
    if (plan.doneAt || doughAt < now - 12 * HOUR) continue
    if (now >= doughAt - lead) { found.push({ id: `dough:${plan.id}:${doughAt}`, kind: 'planner', title: `Start the dough for ${plan.title}.`, text: `Planned for ${when(doughAt)}.`, href, at: doughAt }); continue }
    const facts = jars.find(item => item.starter.id === plan.starterId)
    if (!facts) continue
    const next = planStarter(facts, targetOf(plan), now), feed = next.feeds[0]
    if (next.takeOutAt !== null && now >= next.takeOutAt - lead) found.push({ id: `out:${plan.id}:${doughAt}`, kind: 'planner', title: `Take ${facts.starter.name} out of the fridge.`, text: `For ${plan.title}, at ${when(next.takeOutAt)}.`, href, at: next.takeOutAt })
    else if (next.takeOutAt === null && feed && now >= feed.at - lead) found.push({ id: `mix:${plan.id}:${doughAt}:${next.feeds.length}`, kind: 'planner', title: `Feed ${facts.starter.name} for ${plan.title}.`, text: `Planned for ${when(feed.at)}.`, href, at: feed.at })
  }
  for (const bake of bakes) {
    const href = `bake-${bake.id}`
    if (bake.status === 'active') {
      const step = bake.steps[bake.current]!
      if (!step.startedAt || step.minutes === null) continue
      const end = Date.parse(step.startedAt) + step.minutes * MINUTE, rising = isRising(step.text)
      if (now >= end + (rising ? 0 : 5 * MINUTE)) found.push({ id: `step:${bake.id}:${step.id}:${step.minutes}`, kind: rising ? 'fermentation' : 'cooking', title: rising ? `Check the dough of ${bake.content.title}.` : `Step ${bake.current + 1} of ${bake.content.title} is past its time.`, text: `The estimate ended ${when(end)}.`, href, at: end })
    } else if (bake.status === 'finished' && bake.rating === null && bake.finishedAt) {
      const end = Date.parse(bake.finishedAt)
      if (now > end + 3 * HOUR && now < end + 7 * 24 * HOUR) found.push({ id: `rate:${bake.id}`, kind: 'insights', title: `How was ${bake.content.title}?`, text: 'A rating helps Crumbs find what works for you.', href, at: end })
    }
  }
  const strong = patterns.find(item => item.certainty === 'suggested')
  if (strong) found.push({ id: `pattern:${strong.title}`.slice(0, 200), kind: 'insights', title: strong.title, text: 'A pattern in your bakes.', href: 'profile', at: now })
  const rank = { high: 0, normal: 1, low: 2 }
  return found.sort((a, b) => rank[DEFAULT_NOTICES.kinds[a.kind].priority] - rank[DEFAULT_NOTICES.kinds[b.kind].priority] || a.at - b.at)
}

export function visible(notices: readonly Notice[], states: readonly NoticeState[], settings: NoticeSettings, now: number) {
  const known = new Map(states.map(state => [state.id, state])), rank = { high: 0, normal: 1, low: 2 }
  return notices.filter(notice => {
    const kind = settings.kinds[notice.kind], state = known.get(notice.id)
    if (!kind.on) return false
    if (state?.snoozedUntil && state.snoozedUntil > now) return false
    return !state?.dismissedAt || (kind.repeatHours > 0 && now >= state.dismissedAt + kind.repeatHours * HOUR)
  }).sort((a, b) => rank[settings.kinds[a.kind].priority] - rank[settings.kinds[b.kind].priority] || a.at - b.at)
}
export function isQuiet({ quiet }: NoticeSettings, now: number) {
  if (!quiet.on || quiet.from === quiet.to) return false
  const date = new Date(now), clock = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  return quiet.from < quiet.to ? clock >= quiet.from && clock < quiet.to : clock >= quiet.from || clock < quiet.to
}
/** Low priority stays in the list. High priority also comes through in quiet hours. */
export function toAnnounce(shown: readonly Notice[], states: readonly NoticeState[], settings: NoticeSettings, now: number) {
  if (!settings.system) return []
  const known = new Map(states.map(state => [state.id, state]))
  return shown.filter(notice => {
    const kind = settings.kinds[notice.kind], state = known.get(notice.id)
    if (kind.priority === 'low' || (kind.priority !== 'high' && isQuiet(settings, now))) return false
    if (!state?.notifiedAt) return true
    // Again only after a snooze ended or a dismissed one came back, never on a loop.
    return (state.snoozedUntil !== null && state.notifiedAt < state.snoozedUntil) || (state.dismissedAt !== null && state.notifiedAt < state.dismissedAt)
  })
}
