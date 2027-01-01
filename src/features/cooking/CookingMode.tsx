import { useState } from 'react'
import { countdown, findDurations, GUESS_MINUTES, isRinging, isRising, schedule, targetRise, timerLeft } from '../../domain/cooking'
import { parseNumber } from '../../domain/format'
import { formatWeight } from '../../domain/units'
import { allowSound, useScreenOn } from '../../integrations/bell'
import { addToCalendar } from '../../integrations/calendar'
import type { Bake, Timer } from '../../models/bake'
import type { Observation } from '../../models/starter'
import { bakes } from '../../storage'
import { ask, attempt, notify } from '../../ui/feedback'
import { useUnits } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { formatSpan, formatWhen, useNow } from '../../ui/time'
import { DoughNotes } from './DoughNotes'
import { EditStepTime } from './EditStepTime'
import { WhatYouUsed } from './WhatYouUsed'

const SIGNS = ['Dough still firm', 'Dough is more elastic', 'Folds completed', 'Dough feels airy'] as const

export function CookingMode({ bake, observations, timers }: { bake: Bake; observations: Observation[]; timers: Timer[] }) {
  useScreenOn()
  const now = useNow(timers.length ? 500 : 15_000)
  const units = useUnits()
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<{ id: string; list: boolean } | null>(null)
  const [own, setOwn] = useState('')
  const [form, setForm] = useState({ rise: '', temp: '', note: '' })
  const [wide] = useState(() => matchMedia('(min-width: 1000px)').matches)
  const step = bake.steps[bake.current]!
  const plan = schedule(bake, now), here = plan[bake.current]!
  const last = bake.current === bake.steps.length - 1
  const presets = findDurations(step.text)
  const rising = isRising(step.text), wanted = targetRise(step.text)
  const latest = bake.changes.filter(change => change.stepId === step.id).at(-1)
  const editor = (index: number) => <EditStepTime key={bake.steps[index]!.id} bake={bake} index={index} timers={timers} onClose={() => setEditing(null)} />
  const run = async (work: () => Promise<unknown>) => { setBusy(true); await attempt(work); setBusy(false) }

  const startTimer = (label: string, minutes: number) => { allowSound(); void run(() => bakes.addTimer(bake.id, step.id, label, minutes)) }
  const observe = (note: string, pace: 'faster' | 'slower' | null = null) => run(async () => {
    const rise = form.rise.trim() ? parseNumber(form.rise) : null, temp = form.temp.trim() ? parseNumber(form.temp) : null
    if ((form.rise.trim() && (rise === null || rise > 1000)) || (form.temp.trim() && (temp === null || temp > 60))) return notify('Check the rise and the temperature. They must be numbers.')
    if (!note && !form.note.trim() && rise === null && temp === null) return notify('Add something you saw first.')
    const reason = await bakes.observe(bake.id, { risePercent: rise, doughC: temp, pace }, [note, form.note.trim()].filter(Boolean).join('. '))
    setForm({ rise: '', temp: '', note: '' })
    notify(reason ? `Estimate updated. ${reason}` : 'Saved. The estimate stays the same.')
  })
  const next = async () => {
    const running = timers.some(timer => timer.stepId === step.id && !isRinging(timer, Date.now()))
    if (running && !await ask('Finish this step?', 'Its timer is still running and will be removed.', last ? 'Finish the bake' : 'Next step')) return
    setEditing(null)
    await run(() => bakes.completeStep(bake.id))
    scrollTo(0, 0)
  }
  const endOfStep = here.guessed ? null : here.end

  return <>
    <div className="row between"><a className="btn" href={`#recipe-${bake.recipeId}`}><Icon name="back" />Recipe</a><a className="btn" href={`#ask-${bake.recipeId}`}><Icon name="spark" />Ask</a>
      <button className="btn bad" onClick={async () => { if (await ask('Stop this bake?', 'It stays in your history and you can continue it later. Its timers are removed.', 'Stop bake')) await run(() => bakes.stop(bake.id)) }}>Stop bake</button></div>
    <p className="soft" style={{ marginTop: 18 }}>{bake.content.title}{bake.scaled && `, ${bake.content.yieldText}`}</p>
    <h1>Step {bake.current + 1} of {bake.steps.length}</h1>
    <div className="progress" role="img" aria-label={`${bake.current} of ${bake.steps.length} steps done`}>{bake.steps.map((item, index) => <i key={item.id} className={index < bake.current ? 'full' : index === bake.current ? 'half' : ''} />)}</div>
    <div className="cook">
      <section>
        <p className="now">{step.text}</p>
        <p className="small soft">Started {formatWhen(here.start, now)}{endOfStep !== null && (now < here.start + step.minutes! * 60_000 ? `. Likely done about ${formatWhen(endOfStep, now)}, estimated.` : `. It has gone past the estimated ${formatSpan(step.minutes! * 60_000)}. Go by the dough.`)}</p>
        {editing?.id === step.id && !editing.list ? editor(bake.current) : <button className="btn small" style={{ marginTop: 10 }} onClick={() => setEditing({ id: step.id, list: false })}>Edit time</button>}
        {latest && <p className="small" style={{ marginTop: 6 }}>Estimate changed from {latest.from === null ? 'none' : formatSpan(latest.from * 60_000)} to {formatSpan((latest.to ?? 0) * 60_000)}. {latest.reason}</p>}

        {timers.filter(timer => !isRinging(timer, now)).map(timer => <div className="timer" key={timer.id}><span><span className="small">{timer.label}</span><b className="num">{countdown(timerLeft(timer, now))}</b></span>
          <span className="row">{timer.leftMs === null ? <button className="btn" onClick={() => attempt(() => bakes.pauseTimer(timer))}>Pause</button> : <button className="btn" onClick={() => { allowSound(); void attempt(() => bakes.resumeTimer(timer)) }}>Continue</button>}
            <button className="btn" aria-label={`Remove timer ${timer.label}`} onClick={() => attempt(() => bakes.removeTimer(timer.id))}>Remove</button></span></div>)}
        <div className="row" style={{ marginTop: 18 }}>
          {presets.map((preset, index) => <button className="btn" key={index} disabled={busy} onClick={() => startTimer(preset.label, preset.from)}>Timer: {preset.label}</button>)}
          <span className="own"><input value={own} onChange={event => setOwn(event.target.value)} inputMode="decimal" placeholder="Min" aria-label="Timer minutes" />
            <button className="btn" disabled={busy || !((parseNumber(own) ?? 0) > 0)} onClick={() => { startTimer(`${own} min`, Math.min(5000, parseNumber(own)!)); setOwn('') }}>Start timer</button></span>
        </div>
        {presets.some(preset => preset.from !== preset.to) && <p className="small soft" style={{ marginTop: 8 }}>For a range, the timer rings at the shorter time so you can check.</p>}
        <p className="small soft" style={{ marginTop: 8 }}>Timers ring while Crumbs is open. With the app closed or the phone locked, use the calendar.</p>
        {endOfStep !== null && endOfStep > now + 60_000 && <button className="btn small" style={{ marginTop: 8 }} onClick={() => attempt(async () => {
          if (await addToCalendar({ title: `${bake.content.title}: check step ${bake.current + 1}`, start: endOfStep, note: step.text }) === 'saved') notify('Calendar event created. Open it to add the alarm.')
        })}>Add {formatWhen(endOfStep, now)} to calendar</button>}

        <div className="bar row"><button className="btn main big" disabled={busy} onClick={next}>{last ? 'Done, finish the bake' : 'Done, next step'}</button>
          {bake.current > 0 && <button className="btn" disabled={busy} onClick={() => { setEditing(null); void run(() => bakes.previousStep(bake.id)); scrollTo(0, 0) }}>Go back a step</button>}</div>

        <section className="panel" style={{ marginTop: 22 }}><h2>How is the dough?</h2>
          <p className="small soft" style={{ margin: '6px 0 14px' }}>{rising ? 'What you note can move the estimate for this step. The recipe never changes.' : 'Notes are kept with this bake.'}</p>
          <div className="row">{SIGNS.map(sign => <button className="btn small" key={sign} disabled={busy} onClick={() => observe(sign)}>{sign}</button>)}
            {rising && <><button className="btn small" disabled={busy} onClick={() => observe('Faster than expected', 'faster')}>Faster than expected</button><button className="btn small" disabled={busy} onClick={() => observe('Slower than expected', 'slower')}>Slower than expected</button></>}</div>
          <div className="cols" style={{ marginTop: 14 }}><label>Rise so far, %<input inputMode="numeric" value={form.rise} placeholder={wanted ? `${wanted} wanted` : ''} onChange={event => setForm({ ...form, rise: event.target.value })} /></label>
            <label>Dough temperature, °C<input inputMode="decimal" value={form.temp} onChange={event => setForm({ ...form, temp: event.target.value })} /></label></div>
          <label style={{ marginTop: 12 }}>Note<input value={form.note} maxLength={800} onChange={event => setForm({ ...form, note: event.target.value })} /></label>
          <button className="btn" style={{ marginTop: 12 }} disabled={busy} onClick={() => observe('')}>Save note</button></section>
      </section>
      <aside>
        <details className="panel" open={wide}><summary>Ingredients</summary><table><tbody>{bake.content.ingredients.map((item, index) => <tr key={item.id}><td>{item.part && item.part !== bake.content.ingredients[index - 1]?.part && <strong>{item.part}<br /></strong>}{item.name}</td>
          <td>{item.grams === null ? 'As needed' : `${item.conversion === 'approximate' ? '~' : ''}${formatWeight(item.grams, units)}`}</td></tr>)}</tbody></table></details>
        <details className="panel" open><summary>Timeline</summary><p className="small soft" style={{ margin: '8px 0' }}>Finished steps show real times. Forgot to tap next? Edit when a step started. The rest is estimated. Change the minutes if you know better.</p>
          <ol className="plan">{plan.map(row => <li key={row.step.id} className={row.state}><span className="small"><strong>{formatWhen(row.start, now)}</strong>{row.state === 'done' ? `, took ${formatSpan(row.end - row.start)}` : row.guessed ? `, no time given, ${GUESS_MINUTES} min assumed` : ''}<br /><span className="clip">{row.step.text}</span></span>
            <span className="row">{row.step.startedAt && row.state !== 'next' && <button className="btn small" aria-label={`Edit when step ${row.index + 1} started`} onClick={() => setEditing({ id: row.step.id, list: true })}>Edit</button>}
            {row.state !== 'done' && <MinutesBox key={row.step.minutes} value={row.step.minutes} label={`Minutes for step ${row.index + 1}`} onSave={minutes => run(() => bakes.setMinutes(bake.id, row.step.id, minutes))} />}</span>
            {editing?.id === row.step.id && editing.list && editor(row.index)}</li>)}</ol>
          <p style={{ marginTop: 12 }}>Likely finished about <strong>{formatWhen(plan.at(-1)!.end, now)}</strong>.</p></details>
        <WhatYouUsed bake={bake} />
        {observations.length > 0 && <details className="panel"><summary>Notes so far ({observations.length})</summary><DoughNotes observations={observations} bake={bake} now={now} /></details>}
      </aside>
    </div>
  </>
}

function MinutesBox({ value, label, onSave }: { value: number | null; label: string; onSave: (minutes: number) => void }) {
  const [text, setText] = useState(value === null ? '' : String(value))
  const save = () => {
    const minutes = parseNumber(text)
    if (minutes !== null && minutes > 0 && minutes <= 20_000) { if (Math.round(minutes) !== value) onSave(Math.max(1, Math.round(minutes))) } else setText(value === null ? '' : String(value))
  }
  return <input className="mins" inputMode="numeric" value={text} placeholder="min" aria-label={label} onChange={event => setText(event.target.value)} onBlur={save} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
}
