import { useState } from 'react'
import { CERTAINTY } from '../../domain/certainty'
import { ASPECTS } from '../../domain/history'
import { LEAST, patterns, profileOf } from '../../domain/profile'
import { peakModel, PEAKS_TO_LEARN } from '../../domain/starters'
import { db, starters } from '../../storage'
import { readFacts } from '../../storage/insight'
import { attempt } from '../../ui/feedback'
import { Findings } from '../../ui/Findings'
import { useLive } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { LiveCheck } from '../../ui/LiveCheck'
import { formatSpan } from '../../ui/time'

export function ProfilePage() {
  const all = useLive(() => readFacts(db), [])
  const jars = useLive(() => starters.list(), [])
  const learn = useLive(async () => (await db.settings.get('local'))?.learn !== false, [])
  const [recipe, setRecipe] = useState('')
  if (!all || !jars) return <p className="soft" role="status">Loading…</p>
  const names = new Map(all.filter(item => item.bake.status === 'finished').map(item => [item.bake.recipeId, item.bake.content.title]))
  const facts = recipe ? all.filter(item => item.bake.recipeId === recipe) : all
  const me = profileOf(facts), found = patterns(facts)
  const list = (rows: [string, number][]) => rows.slice(0, 6).map(([name, count]) => `${name} (${count})`).join(', ')
  return <>
    <a className="btn" href="#activity"><Icon name="back" />Activity</a><h1 style={{ margin: '16px 0 8px' }}>Baking profile</h1>
    <p className="soft">Built only from bakes you finished here.</p>
    {names.size > 1 && <label style={{ maxWidth: 340, marginTop: 14 }}>Show<select value={recipe} onChange={event => setRecipe(event.target.value)}><option value="">All recipes</option>{[...names].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
    {me.finished === 0 ? <div className="empty"><h2>No finished bakes yet</h2><p className="soft">Finish and rate a bake to start your profile.</p><a className="btn main" href="#recipes">Go to recipes</a></div> : <>
      <section className="facts" aria-label="Summary" style={{ marginTop: 20 }}>{([[String(me.finished), me.finished === 1 ? 'Finished bake' : 'Finished bakes'], [String(me.recipes), me.recipes === 1 ? 'Recipe' : 'Recipes'], [me.average === null ? 'None' : me.average.toFixed(1), 'Average rating'],
        ...(me.hydration ? [[me.hydration[0].toFixed(0) === me.hydration[1].toFixed(0) ? `${me.hydration[0].toFixed(0)}%` : `${me.hydration[0].toFixed(0)} to ${me.hydration[1].toFixed(0)}%`, 'Hydration']] : []), ...(me.doughC === null ? [] : [[`${me.doughC.toFixed(1)}°C`, 'Average dough']]), ...(me.risePace === null ? [] : [[`${me.risePace.toFixed(0)}%`, 'Rising, of recipe time']])] as [string, string][]).map(([value, label]) => <div key={label}><b>{value}</b><small>{label}</small></div>)}</section>
      <div className="two">
        <section><h2>Your marks</h2>{me.aspects.length ? <div className="rises">{me.aspects.map(item => <div key={item.key}><span className="small">{ASPECTS[item.key]}</span><span className="track"><i style={{ width: `${item.average * 20}%` }} /></span><strong>{item.average.toFixed(1)}</strong></div>)}</div> : <p className="soft small" style={{ marginTop: 8 }}>Rate the details of a bake to see them here.</p>}
          {me.recent !== null && me.earlier !== null && <p style={{ marginTop: 14 }}>Your last three rated bakes average {me.recent.toFixed(1)}. The ones before average {me.earlier.toFixed(1)}.</p>}
          {(me.flours.length > 0 || me.equipment.length > 0) && <dl>{me.flours.length > 0 && <><dt>Flours</dt><dd>{list(me.flours)}</dd></>}{me.equipment.length > 0 && <><dt>Equipment</dt><dd>{list(me.equipment)}</dd></>}</dl>}</section>
        <section><h2 style={{ marginBottom: 12 }}>Patterns</h2>{found.length ? <Findings items={found} /> : <p className="soft">No clear pattern yet. Crumbs needs at least {LEAST} rated bakes on each side of a comparison, and a real difference between them.</p>}
          {me.missing.length > 0 && <div style={{ marginTop: 18 }}><h3>What would help</h3><ul className="small" style={{ paddingLeft: 20 }}>{me.missing.map(item => <li key={item}>{item}</li>)}</ul></div>}</section>
      </div></>}
    <section className="panel" style={{ marginTop: 30 }}><h2>What Crumbs learns</h2>
      <p style={{ margin: '8px 0' }}>After three bakes of a recipe, its step times follow yours. After five rising steps in any recipe, new ones follow your pace. Only the estimates move, and each change says why.</p>
      <LiveCheck checked={learn ?? true} onSave={on => attempt(() => db.settings.update('local', { learn: on }))}>Use my bakes to estimate times</LiveCheck>
      {jars.map(({ starter, feedings, observations }) => { const model = peakModel(starter, feedings, observations)
        return <p className="small soft" key={starter.id} style={{ marginTop: 8 }}>{starter.name}: {model.learnedFrom >= PEAKS_TO_LEARN ? `peaks about ${formatSpan(model.hours * 3_600_000)} after a 1:1:1 feed at 22°C, from ${model.learnedFrom} peaks you marked.` : `${model.learnedFrom} of ${PEAKS_TO_LEARN} peaks marked. It uses a general rule until then.`}</p> })}</section>
    <details className="panel" style={{ marginTop: 18 }}><summary>What the labels mean</summary><dl style={{ gridTemplateColumns: 'auto 1fr' }}>{Object.values(CERTAINTY).map(item => <div key={item.label} style={{ display: 'contents' }}><dt>{item.label}</dt><dd style={{ textAlign: 'left' }}>{item.means}</dd></div>)}</dl></details>
  </>
}
