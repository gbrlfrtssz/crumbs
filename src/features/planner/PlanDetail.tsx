import { stepMinutes } from '../../domain/cooking'
import { learnStep } from '../../domain/learning'
import { planStarter } from '../../domain/planner'
import { addToCalendar } from '../../integrations/calendar'
import { bakes, db, plans, recipes, starters } from '../../storage'
import { targetOf } from '../../storage/plans'
import { ask, attempt, notify } from '../../ui/feedback'
import { go, useLive, useUnits } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { formatSpan, formatWhen, useNow } from '../../ui/time'
import { Timeline } from './Timeline'

export function PlanDetail({ id }: { id: string }) {
  const found = useLive(async () => {
    const plan = await plans.get(id)
    if (!plan || plan.deletedAt) return null
    const [recipe, file] = await Promise.all([recipes.get(plan.recipeId), plan.starterId ? starters.get(plan.starterId) : null])
    return { plan, recipe, file }
  }, [id])
  const past = useLive(async () => (await db.settings.get('local'))?.learn === false ? [] : bakes.list(), [])
  const now = useNow(), units = useUnits()
  if (found === undefined) return <p className="soft" role="status">Loading…</p>
  const content = found?.recipe?.versions.find(version => version.id === found.plan.versionId)?.content
  if (!found || !content) return <div className="empty"><h1>Plan not found</h1><a className="btn" href="#planner">Go to planner</a></div>
  const { plan, file } = found
  const doughAt = Date.parse(plan.doughAt)
  const result = file ? planStarter(file, targetOf(plan), now) : null
  const shift = result?.built ? result.built.readyAt - doughAt : 0
  const move = (at: number, reason: string) => attempt(async () => {
    await plans.update(id, { doughAt: new Date(at).toISOString(), changes: [...plan.changes, { at: new Date().toISOString(), from: plan.doughAt, to: new Date(at).toISOString(), reason, actor: 'user' }] })
    notify('Plan moved.', { label: 'Undo', run: () => plans.update(id, { doughAt: plan.doughAt, changes: plan.changes }) })
  })
  const calendar = (title: string, at: number, note: string) => <button className="btn small" aria-label={`Add to calendar: ${title}`} onClick={() => attempt(async () => {
    if (await addToCalendar({ title: `${title} (${plan.title})`, start: at, note }) === 'saved') notify('Calendar event created. Open it to add the alarm.')
  })}>Calendar</button>
  const next = result?.feeds[0]
  return <>
    <a className="btn" href="#planner"><Icon name="back" />Planner</a>
    <h1 style={{ margin: '16px 0 6px' }}>{plan.title}</h1>
    <p>Start the dough <strong>{formatWhen(doughAt, now)}</strong>{doughAt > now && `, in ${formatSpan(doughAt - now)}`}.</p>
    {plan.doneAt && <p className="tag" style={{ width: 'max-content', marginTop: 8 }}>Finished</p>}
    {result?.late && !plan.doneAt && <div className="err" role="alert" style={{ marginTop: 18 }}><p>A feeding time has passed. If you feed it now, the dough can start about <strong>{formatWhen(result.earliest, now)}</strong>.</p>
      <button className="btn" style={{ marginTop: 10 }} onClick={() => move(Math.ceil(result.earliest / 900_000) * 900_000, 'Moved because a feeding was late.')}>Move the plan</button></div>}
    {result?.built && Math.abs(shift) > 30 * 60_000 && !plan.doneAt && <div className="notice" style={{ marginTop: 18 }}><span>{file!.starter.name} is now likely to peak {formatWhen(result.built.readyAt, now)}, {formatSpan(Math.abs(shift))} {shift > 0 ? 'later' : 'earlier'} than the plan.</span>
      {result.built.readyAt > now && <button className="btn" onClick={() => move(result.built!.readyAt, 'Moved to the expected peak.')}>Move the dough there</button>}</div>}
    {result?.built && !result.built.enough && <div className="err" style={{ marginTop: 18 }}>The last feeding makes less starter than the recipe needs.</div>}
    <div className="two" style={{ marginTop: 22 }}>
      <section><h2 style={{ marginBottom: 12 }}>Timeline</h2><Timeline plan={result} content={content} doughAt={doughAt} now={now} starterName={file?.starter.name ?? ''} units={units} minutes={text => learnStep(text, plan.recipeId, past ?? [])?.minutes ?? stepMinutes(text)} action={calendar} /></section>
      <section className="box">
        <div className="row">{next && !plan.doneAt && <button className="btn main" onClick={() => { sessionStorage.setItem(`feed:${plan.starterId}`, JSON.stringify(next.amounts)); go(`feed-${plan.starterId}`) }}>Record the feeding</button>}
          <a className={next ? 'btn' : 'btn main'} href={`#recipe-${plan.recipeId}`}>Open recipe</a>
          {!plan.doneAt && <button className="btn" onClick={() => attempt(async () => { await plans.update(id, { doneAt: new Date().toISOString() }); go('planner'); notify('Plan finished.', { label: 'Undo', run: () => plans.update(id, { doneAt: null }) }) })}>Mark as finished</button>}
          <button className="btn bad" onClick={async () => { if (await ask('Delete this plan?', 'The recipe and the starter are not affected.', 'Delete plan')) await attempt(async () => { await plans.setDeleted(id, true); go('planner'); notify('Plan deleted.', { label: 'Undo', run: () => plans.setDeleted(id, false) }) }) }}>Delete</button></div>
        <h2>How sure is this?</h2>
        <p>Starter times are estimates. They move when you record a feeding or mark the peak. The dough start only moves when you say so.</p>
        {result?.notes.map(note => <p className="small soft" key={note}>{note}</p>)}
        {plan.changes.length > 0 && <details className="panel"><summary>Changes to this plan ({plan.changes.length})</summary><div className="vers">{[...plan.changes].reverse().map((change, index) => <div key={index}><span className="small">
          <strong>{change.actor === 'system' ? 'Expected peak' : 'Dough start'}: {change.from ? formatWhen(Date.parse(change.from), now) : 'not set'} to {change.to ? formatWhen(Date.parse(change.to), now) : 'not set'}</strong><br />{change.reason} {change.actor === 'system' ? 'Updated by Crumbs' : 'Changed by you'}, {formatWhen(Date.parse(change.at), now)}</span></div>)}</div></details>}
      </section>
    </div>
  </>
}
