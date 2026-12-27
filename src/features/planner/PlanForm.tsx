import { useState } from 'react'
import { stepMinutes } from '../../domain/cooking'
import { parseNumber } from '../../domain/format'
import { bestParts, isNight, partsOptions, planStarter, starterNeed } from '../../domain/planner'
import { learnStep } from '../../domain/learning'
import { scaledContent } from '../../domain/scaling'
import { bakes, db, plans, recipes, starters } from '../../storage'
import { attempt, notify } from '../../ui/feedback'
import { go, useLive, useUnits } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { formatSpan, formatWhen, toLocalInput, useNow } from '../../ui/time'
import { Timeline } from './Timeline'

const tomorrow = () => { const day = new Date(); day.setDate(day.getDate() + 1); day.setHours(9, 0, 0, 0); return toLocalInput(day.getTime()) }

export function PlanForm({ recipeId }: { recipeId: string | null }) {
  const library = useLive(() => recipes.list(), [])
  const jars = useLive(() => starters.list(), [])
  const [chosen, setChosen] = useState(recipeId ?? '')
  const [jar, setJar] = useState('')
  const [when, setWhen] = useState(tomorrow)
  const [room, setRoom] = useState<string | null>(null)
  const [extra, setExtra] = useState('20')
  const [parts, setParts] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const item = library?.find(entry => entry.recipe.id === chosen)
  const versionId = item?.version.id
  const scale = useLive(async () => chosen && versionId ? recipes.getScale(chosen, versionId) : null, [chosen, versionId])
  const past = useLive(async () => (await db.settings.get('local'))?.learn === false ? [] : bakes.list(), [])
  const units = useUnits(), now = useNow()
  if (!library || !jars) return <p className="soft" role="status">Loading…</p>

  const content = item && (scale ? scaledContent(item.version.content, scale) : item.version.content)
  const need = content ? starterNeed(content) : null
  const file = jars.find(entry => entry.starter.id === jar) ?? jars[0]
  const doughAt = new Date(when).getTime()
  const roomText = room ?? (file ? String(file.starter.roomC) : '22')
  const roomC = parseNumber(roomText), extraGrams = extra.trim() ? parseNumber(extra) : 0
  const problem = !item ? 'Choose a recipe.' : Number.isNaN(doughAt) ? 'Choose a day and time.' : doughAt < now ? 'Choose a time in the future.'
    : roomC === null || roomC > 45 || roomC < 5 ? 'Check the kitchen temperature.' : extraGrams === null || extraGrams > 10_000 ? 'Check the amount to keep in the jar.' : ''
  const usesStarter = Boolean(need && need.grams > 0 && file)
  const target = !problem && usesStarter ? { doughAt, needGrams: need!.grams, extraGrams: extraGrams!, starterHydration: need!.hydration, roomC: roomC! } : null
  const options = target ? partsOptions(file!, target, now) : []
  const used = parts ?? (options.length ? bestParts(options) : 1)
  const result = target ? planStarter(file!, { ...target, parts: used, createdAt: Infinity }, now) : null

  const save = async () => {
    setBusy(true)
    const id = await attempt(() => plans.create({
      recipeId: item!.recipe.id, versionId: item!.version.id, title: content!.title, starterId: usesStarter ? file!.starter.id : null, doughAt: new Date(doughAt).toISOString(),
      needGrams: need!.grams, extraGrams: extraGrams!, starterHydration: need!.hydration, roomC: roomC!, parts: used, expectedAt: usesStarter ? new Date(doughAt).toISOString() : null, changes: [], doneAt: null,
    }, content!.title))
    setBusy(false)
    if (id) { notify('Plan saved.'); go(`plan-${id}`) }
  }
  return <>
    <a className="btn" href={recipeId ? `#recipe-${recipeId}` : '#planner'}><Icon name="back" />Back</a>
    <h1 style={{ margin: '16px 0 8px' }}>New plan</h1>
    <p className="soft">The target is the start of the dough, not the oven.</p>
    <div className="sc">
      <section className="ctl">
        <label>Recipe<select value={chosen} onChange={event => { setChosen(event.target.value); setParts(null) }}><option value="">Choose a recipe</option>{library.map(entry => <option key={entry.recipe.id} value={entry.recipe.id}>{entry.version.content.title}</option>)}</select></label>
        <label>Start the dough at<input type="datetime-local" value={when} onChange={event => { setWhen(event.target.value); setParts(null) }} /></label>
        {need && need.grams > 0 && jars.length > 1 && <label>Starter<select value={file?.starter.id} onChange={event => { setJar(event.target.value); setRoom(null); setParts(null) }}>{jars.map(entry => <option key={entry.starter.id} value={entry.starter.id}>{entry.starter.name}</option>)}</select></label>}
        {usesStarter && <div className="trio"><label>Kitchen, °C<input inputMode="decimal" value={roomText} onChange={event => { setRoom(event.target.value); setParts(null) }} /></label>
          <label>Keep in the jar, g<input inputMode="decimal" value={extra} onChange={event => setExtra(event.target.value)} /></label></div>}
        {need && need.grams > 0 && !file && <div className="notice"><span>This recipe uses a starter. Add yours to plan its feedings.</span><a className="btn" href="#new-starter">Add starter</a></div>}
        {need && need.grams === 0 && <p className="small soft">This recipe has no starter, so the plan covers the recipe only.</p>}
        {scale && <p className="small soft">Uses the scaled amounts you chose for this recipe.</p>}
      </section>
      <section>
        {problem ? <p className="soft" role="status">{problem}</p> : <>
          {result?.built && <p className="notice">The last feeding of {file!.starter.name} already fits this time.</p>}
          {options.length > 0 && !result?.built && <><h2>Last feeding</h2><p className="small soft" style={{ margin: '4px 0 10px' }}>A bigger feed takes longer, so you can move it out of the night.</p>
            <div className="ways" style={{ marginTop: 0 }}>{options.map(option => <button key={option.parts} className="way" style={{ minHeight: 0, gridTemplateColumns: 'none' }} aria-pressed={used === option.parts} disabled={option.late} onClick={() => setParts(option.parts)}>
              <strong>1 part to {option.parts}</strong><span className="small">{option.late ? 'No longer possible' : `${formatWhen(option.at, now)}, about ${formatSpan(option.hours * 3_600_000)}`}{!option.late && option.night && ', at night'}</span></button>)}</div></>}
          {result?.late && <div className="err" role="alert" style={{ marginTop: 16 }}><p>There is not enough time for the feedings. The earliest start is about <strong>{formatWhen(result.earliest, now)}</strong>.</p>
            <button className="btn" style={{ marginTop: 10 }} onClick={() => { setWhen(toLocalInput(Math.ceil((result.earliest + 600_000) / 900_000) * 900_000)); setParts(used) }}>Use that time</button></div>}
          <h2 style={{ marginTop: 24 }}>Timeline</h2>
          <Timeline plan={result} content={content!} doughAt={doughAt} now={now} starterName={file?.starter.name ?? ''} units={units} minutes={text => learnStep(text, chosen, past ?? [])?.minutes ?? stepMinutes(text)} />
          {result && result.notes.length > 0 && <div className="panel warns" style={{ marginTop: 18 }}>{result.notes.map(note => <div key={note} className="small">{note}</div>)}</div>}
          {result?.feeds.some(feed => isNight(feed.at)) && <p className="small soft" style={{ marginTop: 12 }}>One feeding falls at night. Try another feed size or start time.</p>}
          <div className="bar row" style={{ marginTop: 18 }}><button className="btn main" disabled={busy || result?.late} onClick={save}>Save plan</button></div></>}
      </section>
    </div>
  </>
}
