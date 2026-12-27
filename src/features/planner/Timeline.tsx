import type { ReactNode } from 'react'
import { afterDough, type PlanResult } from '../../domain/planner'
import { formatWeight, type Units } from '../../domain/units'
import type { RecipeContent } from '../../models/recipe'
import { formatWhen } from '../../ui/time'

/** The whole plan, from the fridge to the last step. */
export function Timeline({ plan, content, doughAt, now, starterName, units, minutes, action }: {
  plan: PlanResult | null; content: RecipeContent; doughAt: number; now: number; starterName: string; units: Units
  minutes?: (text: string) => number | null; action?: (title: string, at: number, note: string) => ReactNode
}) {
  const steps = afterDough(content, doughAt, minutes), w = (grams: number) => formatWeight(grams, units)
  const row = (key: string, at: number, title: string, detail: ReactNode, state = '', note = '') => <li key={key} className={state}>
    <span><strong>{formatWhen(at, now)}</strong><br />{title}<br /><span className="small soft">{detail}</span></span>{at > now && action?.(title, at, note)}</li>
  return <ol className="plan">
    {plan?.takeOutAt && row('out', plan.takeOutAt, `Take ${starterName} out of the fridge`, 'About an hour to lose the cold.')}
    {plan?.feeds.map((feed, index) => {
      const mix = `${w(feed.amounts.starterGrams)} starter, ${w(feed.amounts.flourGrams)} flour, ${w(feed.amounts.waterGrams)} water`
      return row(`feed-${index}`, feed.at, feed.kind === 'build' ? `Feed ${starterName} for the dough` : `Wake-up feeding for ${starterName}`,
        <>{mix}.<br />{feed.why} Likely ready between {formatWhen(feed.readyFrom, now)} and {formatWhen(feed.readyTo, now)}, estimated.</>, '', mix)
    })}
    {plan?.built && row('built', Date.parse(plan.built.feed.at), `${starterName} was fed`, plan.built.peakedAt ? <>You marked the peak {formatWhen(plan.built.peakedAt, now)}.</>
      : <>Likely ready between {formatWhen(plan.built.from, now)} and {formatWhen(plan.built.to, now)}, estimated.</>, 'done')}
    {row('dough', doughAt, 'Start the dough', plan ? 'Your target. Use the starter when it is near its peak.' : 'Your target.', 'now')}
    <li><details><summary className="small">The recipe after that, likely finished {formatWhen(steps.at(-1)!.end, now)}</summary>
      <ol className="plan" style={{ marginTop: 10 }}>{steps.map(step => <li key={step.id}><span className="small"><strong>{formatWhen(step.start, now)}</strong>{step.guessed && ', no time given'}<br /><span className="clip">{step.text}</span></span></li>)}</ol></details></li>
  </ol>
}
