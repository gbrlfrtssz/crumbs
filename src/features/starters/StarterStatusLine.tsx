import type { StarterStatus } from '../../domain/starters'
import type { Starter } from '../../models/starter'
import { formatSpan, formatWhen } from '../../ui/time'

const PHASES = { 'no-feeding': 'Not fed yet', fridge: 'In the fridge', rising: 'Rising', peak: 'At its peak', falling: 'Past its peak' } as const

/** Says what was measured and what is only estimated. */
export function StarterStatusLine({ status, now }: { status: StarterStatus; now: number }) {
  const { phase, feed, from, to, peakedAt, fellAt, dueAt, overdue } = status
  const estimated = (phase === 'rising' || phase === 'peak' || phase === 'falling') && peakedAt === null && fellAt === null
  return <>
    <div className="row"><strong className="phase">{PHASES[phase]}</strong>{estimated && <span className="pill about">Estimated</span>}{overdue && <span className="pill need">Feeding due</span>}</div>
    {feed && <p className="small">Fed {formatSpan(now - Date.parse(feed.at))} ago, {formatWhen(Date.parse(feed.at), now)}.
      {peakedAt !== null ? ` You marked its peak ${formatWhen(peakedAt, now)}.`
        : phase === 'rising' && from !== null && to !== null ? ` Peak likely between ${formatWhen(from, now)} and ${formatWhen(to, now)}.`
        : phase === 'peak' && to !== null ? ` Likely to stay there until about ${formatWhen(to, now)}.` : ''}{fellAt !== null && ` It started to fall ${formatWhen(fellAt, now)}.`}</p>}
    {dueAt !== null && <p className="small soft">Next feeding: {formatWhen(dueAt, now)}</p>}
  </>
}
export const phaseTitle = (status: StarterStatus) => PHASES[status.phase]
export const ratioText = ({ ratio }: Pick<Starter, 'ratio'>) => `${ratio.starter}:${ratio.flour}:${ratio.water}`
