import { plans } from '../../storage'
import { attempt, notify } from '../../ui/feedback'
import { useLive } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { Illustration } from '../../ui/RecipeImage'
import { formatWhen, useNow } from '../../ui/time'
import { Wait } from '../../ui/Wait'

export function Planner() {
  const all = useLive(() => plans.list(), [])
  const now = useNow()
  if (!all) return <Wait title="Planner" />
  const open = all.filter(plan => !plan.doneAt).sort((a, b) => a.doughAt.localeCompare(b.doughAt))
  const done = all.filter(plan => plan.doneAt).sort((a, b) => b.doughAt.localeCompare(a.doughAt))
  return <>
    <div className="row between"><h1>Planner</h1><a className="btn main" href="#new-plan"><Icon name="plus" />New plan</a></div>
    {open.length ? <div className="vers">{open.map(plan => <div key={plan.id}><span><strong>{plan.title}</strong><br />
      <span className="small soft">Start the dough {formatWhen(Date.parse(plan.doughAt), now)}</span></span><a className="btn" href={`#plan-${plan.id}`} aria-label={`Open plan for ${plan.title}`}>Open</a></div>)}</div>
      : <div className="soon" style={{ marginTop: 22 }}><Illustration category="Pizza" /><p>Choose when you want to start the dough. Crumbs works back to the starter feedings.</p></div>}
    {done.length > 0 && <details className="panel" style={{ marginTop: 26 }}><summary>Finished plans ({done.length})</summary><div className="vers">{done.slice(0, 50).map(plan => <div key={plan.id}>
      <span><strong>{plan.title}</strong><br /><span className="small soft">{formatWhen(Date.parse(plan.doughAt), now)}</span></span>
      <button className="btn" aria-label={`Reopen plan for ${plan.title}`} onClick={() => attempt(async () => { await plans.update(plan.id, { doneAt: null }); notify('Plan reopened.') })}>Reopen</button></div>)}</div></details>}
  </>
}
