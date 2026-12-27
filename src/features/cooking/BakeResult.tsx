import { useRef, useState } from 'react'
import { schedule } from '../../domain/cooking'
import { preparePhoto } from '../../integrations/photo'
import type { Bake } from '../../models/bake'
import type { Observation } from '../../models/starter'
import { bakes, recipes } from '../../storage'
import { attempt, notify } from '../../ui/feedback'
import { useLive } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { RecipeImage } from '../../ui/RecipeImage'
import { formatSpan, formatWhen, useNow } from '../../ui/time'
import { DoughNotes } from './DoughNotes'
import { WhatYouUsed } from './WhatYouUsed'

export function BakeResult({ bake, observations }: { bake: Bake; observations: Observation[] }) {
  const now = useNow()
  const recipe = useLive(async () => (await recipes.get(bake.recipeId))?.recipe ?? null, [bake.recipeId])
  const [rating, setRating] = useState(bake.rating)
  const [result, setResult] = useState(bake.result)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const stopped = bake.status === 'stopped'
  const run = async (work: () => Promise<unknown>) => { setBusy(true); await attempt(work); setBusy(false) }
  return <>
    <a className="btn" href="#activity"><Icon name="back" />Activity</a>
    <section className="top"><div className="pic"><RecipeImage category={bake.category} photoId={bake.photoId} title={bake.content.title} badge="always" /></div>
      <div style={{ display: 'grid', gap: 12 }}><p className="soft">{stopped ? 'Stopped bake' : 'Finished bake'}</p><h1>{bake.content.title}</h1>
        <p>{formatWhen(Date.parse(bake.startedAt), now)}{bake.finishedAt && `, ${formatSpan(Date.parse(bake.finishedAt) - Date.parse(bake.startedAt))} in total`}{bake.scaled && `, ${bake.content.yieldText}`}.</p>
        <div className="row">{stopped && <button className="btn main" disabled={busy} onClick={() => run(() => bakes.resume(bake.id))}>Continue this bake</button>}
          {recipe && !recipe.deletedAt && <a className="btn" href={`#recipe-${bake.recipeId}`}>Open recipe</a>}</div></div></section>
    <div className="two">
      <section className="box"><h2>How did it go?</h2><p className="small soft">All optional. You can come back and add it later.</p>
        <fieldset className="stars"><legend className="small">Rating</legend>{[1, 2, 3, 4, 5].map(star => <label key={star}><input type="radio" name="rating" className="file" checked={rating === star} onChange={() => setRating(star)} />
          <span aria-hidden="true" className={rating !== null && star <= rating ? 'lit' : ''}><Icon name="star" /></span><span className="sr">{star} {star === 1 ? 'star' : 'stars'}</span></label>)}</fieldset>
        <label>Notes for next time<textarea value={result} maxLength={4000} onChange={event => setResult(event.target.value)} /></label>
        <div className="row"><button className="btn main" disabled={busy} onClick={() => run(async () => { await bakes.saveResult(bake.id, { rating, result: result.trim() }); notify('Result saved.') })}>Save result</button>
          <input className="file" ref={input} id="bake-photo" type="file" accept="image/*" disabled={busy} onChange={event => { const file = event.target.files?.[0]; if (file) void run(async () => { await bakes.setPhoto(bake.id, await preparePhoto(file)); notify('Photo added.'); if (input.current) input.current.value = '' }) }} />
          <label className="btn" style={{ display: 'inline-flex' }} htmlFor="bake-photo">{bake.photoId ? 'Replace photo' : 'Add photo'}</label>
          {bake.photoId && <button className="btn" onClick={() => { const old = bake.photoId; void run(async () => { await bakes.setPhoto(bake.id, null); notify('Photo removed.', { label: 'Undo', run: () => bakes.setPhoto(bake.id, old) }) }) }}>Remove photo</button>}</div>
        <WhatYouUsed bake={bake} /></section>
      <section><h2>What happened</h2><ol className="plan" style={{ marginTop: 12 }}>{schedule(bake, now).map(row => <li key={row.step.id} className={row.state}><span className="small"><strong>{row.state === 'done' ? `${formatWhen(row.start, now)}, took ${formatSpan(row.end - row.start)}` : 'Not done'}</strong>
        {row.state === 'done' && row.step.recipeMinutes !== null && `, recipe says ${formatSpan(row.step.recipeMinutes * 60_000)}`}<br />{row.step.text}</span></li>)}</ol>
        {observations.length > 0 && <><h2 style={{ marginTop: 26 }}>Notes</h2><DoughNotes observations={observations} bake={bake} now={now} /></>}
        {bake.changes.length > 0 && <details className="panel" style={{ marginTop: 20 }}><summary>Changes to the estimates ({bake.changes.length})</summary><div className="vers">{bake.changes.map((change, index) => <div key={index}><span className="small"><strong>Step {bake.steps.findIndex(step => step.id === change.stepId) + 1}: {change.from === null ? 'no time' : formatSpan(change.from * 60_000)} to {formatSpan((change.to ?? 0) * 60_000)}</strong><br />{change.reason} {formatWhen(Date.parse(change.at), now)}</span></div>)}</div></details>}</section>
    </div>
  </>
}
