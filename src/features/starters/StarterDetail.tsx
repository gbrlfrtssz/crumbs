import { useState } from 'react'
import { parseNumber } from '../../domain/format'
import { currentFeedings, feedFor, growth, hydrationOf, PEAKS_TO_LEARN, starterStatus } from '../../domain/starters'
import { addToCalendar } from '../../integrations/calendar'
import { nowIso } from '../../models/recipe'
import { AROMAS, BUBBLES, CONSISTENCIES, type ObservationDetails } from '../../models/starter'
import { starters } from '../../storage'
import { attempt, notify } from '../../ui/feedback'
import { go, useLive } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { Jar } from '../../ui/Jar'
import { formatSpan, formatWhen, useNow } from '../../ui/time'
import { EditTimes } from './EditTimes'
import { ratioText, StarterStatusLine } from './StarterStatusLine'
import { Wait } from '../../ui/Wait'

const EMPTY = { heightMm: '', tempC: '', bubbles: '', consistency: '', aroma: '', note: '' }
const EVENTS = { check: 'Check', peak: 'Peak', falling: 'Started to fall', 'fridge-in': 'Went into the fridge', 'fridge-out': 'Came out of the fridge', dough: 'Dough' } as const

export function StarterDetail({ id }: { id: string }) {
  const file = useLive(() => starters.get(id), [id])
  const now = useNow()
  const [checking, setChecking] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [need, setNeed] = useState('')
  if (file === undefined) return <Wait text="Loading starter…" />
  if (!file || file.starter.deletedAt) return <div className="empty"><h1>Starter not found</h1><p className="soft">{file && 'It is in Deleted starters, where you can restore it.'}</p><a className="btn" href="#starters">Go to starters</a></div>

  const { starter, feedings, observations } = file
  const status = starterStatus(starter, feedings, observations, now)
  const feeds = currentFeedings(feedings)
  const rises = status.feed ? growth(status.feed, observations) : []
  const learned = status.model.learnedFrom >= PEAKS_TO_LEARN
  const cold = Boolean(starter.fridgeSince)
  const wanted = parseNumber(need) ?? 0
  const amounts = wanted > 0 ? feedFor(wanted, starter.ratio) : null

  const record = (kind: ObservationDetails['kind'], message: string, details: Partial<ObservationDetails> = {}) => attempt(async () => {
    await starters.observe(id, { at: nowIso(), kind, heightMm: null, tempC: null, bubbles: null, consistency: null, aroma: null, note: '', ...details })
    notify(message)
    return true
  })
  const saveCheck = async () => {
    const number = (text: string) => text.trim() ? parseNumber(text) ?? NaN : null
    const heightMm = number(form.heightMm), tempC = number(form.tempC)
    if (Number.isNaN(heightMm) || heightMm === 0 || (heightMm ?? 0) > 1000) return setError('Check the height, in mm.')
    if (Number.isNaN(tempC) || (tempC ?? 0) > 60) return setError('Check the temperature, in °C.')
    if (!Object.values(form).some(value => value.trim())) return setError('Fill in at least one thing you saw.')
    setError('')
    const saved = await record('check', 'Check saved.', { heightMm, tempC, note: form.note.trim(),
      bubbles: (form.bubbles || null) as ObservationDetails['bubbles'], consistency: (form.consistency || null) as ObservationDetails['consistency'], aroma: (form.aroma || null) as ObservationDetails['aroma'] })
    if (saved) { setForm(EMPTY); setChecking(false) }
  }
  const remind = (title: string, start: number, note: string) => attempt(async () => {
    if (await addToCalendar({ title, start, note }) === 'saved') notify('Calendar event created. Open it to add the alarm.')
  })
  const choice = (key: 'bubbles' | 'consistency' | 'aroma', label: string, options: readonly string[]) => <label>{label}<select value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })}>
    <option value="">Not noted</option>{options.map(option => <option key={option}>{option}</option>)}</select></label>
  const box = (key: 'heightMm' | 'tempC', label: string) => <label>{label}<input inputMode="decimal" value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })} /></label>
  const fedSinceFridge = starter.reactivatingSince !== null && feeds[0] !== undefined && feeds[0].at > starter.reactivatingSince
  const edited = feeds.find(feed => feed.id === editing)
  const feedOf = (at: string) => feeds.find(feed => feed.at <= at)?.id ?? null
  const history = [
    ...feeds.map(feed => ({ id: feed.id, at: feed.at, title: `Fed ${feed.starterGrams} g with ${feed.flourGrams} g flour and ${feed.waterGrams} g water`, edit: true, times: null as string | null,
      text: [feed.flour, feed.tempC !== null && `${feed.tempC}°C`, feed.startHeightMm && `${feed.startHeightMm} mm high`, feed.note].filter(Boolean).join(', ') })),
    ...observations.map(item => ({ id: item.id, at: item.at, title: EVENTS[item.kind], edit: false, times: item.kind === 'peak' || item.kind === 'falling' ? feedOf(item.at) : null,
      text: [item.heightMm && `${item.heightMm} mm`, item.tempC !== null && `${item.tempC}°C`, item.bubbles && `Bubbles: ${item.bubbles.toLowerCase()}`, item.consistency, item.aroma && `Smell: ${item.aroma.toLowerCase()}`, item.note].filter(Boolean).join(', ') })),
  ].sort((a, b) => b.at.localeCompare(a.at))

  return <>
    <a className="btn" href="#starters"><Icon name="back" />Starters</a>
    <section className="top"><div className="pic"><Jar percent={rises.at(-1)?.percent ?? null} cold={cold} /></div>
      <div style={{ display: 'grid', gap: 12 }}><h1>{starter.name}</h1><StarterStatusLine status={status} now={now} />
        <div className="row"><a className="btn main" href={`#feed-${id}`}>Feed</a><button className="btn" aria-expanded={checking} onClick={() => setChecking(!checking)}>Check on it</button>
          <button className="btn" aria-pressed={cold} onClick={() => attempt(async () => { await starters.moveFridge(id, !cold); notify(cold ? 'Out of the fridge. Follow the steps to wake it up.' : `In the fridge. Next feeding in ${starter.fridgeEveryDays} days.`) })}>{cold ? 'Take out of fridge' : 'Put in fridge'}</button></div>
        {status.feed && !cold && <div className="row"><button className="btn" disabled={status.peakedAt !== null} onClick={() => record('peak', 'Peak saved. It helps the next estimates.')}>{status.peakedAt === null ? 'It is at its peak now' : 'Peak marked'}</button>
          <button className="btn" disabled={status.fellAt !== null} onClick={() => record('falling', 'Saved. It started to fall.')}>{status.fellAt === null ? 'It started to fall' : 'Fall marked'}</button></div>}
        {status.feed && <div className="row"><button className="btn" aria-expanded={editing === status.feed.id} onClick={() => setEditing(editing === status.feed!.id ? null : status.feed!.id)}><Icon name="edit" />Edit times</button></div>}
        <div className="row">{status.from !== null && status.peakedAt === null && now < status.from && <button className="btn" onClick={() => remind(`${starter.name} is close to its peak`, status.from!, 'Estimated by Crumbs. Check the starter before using it.')}>Peak to calendar</button>}
          {status.dueAt !== null && status.dueAt > now && <button className="btn" onClick={() => remind(`Feed ${starter.name}`, status.dueAt!, `Usual feeding ${ratioText(starter)}.`)}>Feeding to calendar</button>}</div>
      </div></section>
    {edited && <EditTimes key={edited.id} file={file} feed={edited} onClose={() => setEditing(null)} />}
    {checking && <section className="panel box" style={{ maxWidth: 'none', marginBottom: 26 }}><h2>What do you see?</h2>{error && <div className="err" role="alert">{error}</div>}
      <div className="cols">{box('heightMm', 'Height, mm')}{box('tempC', 'Temperature, °C')}{choice('bubbles', 'Bubbles', BUBBLES)}{choice('consistency', 'Consistency', CONSISTENCIES)}{choice('aroma', 'Smell', AROMAS)}</div>
      <label>Note<input value={form.note} maxLength={1000} onChange={event => setForm({ ...form, note: event.target.value })} /></label><div><button className="btn main" onClick={saveCheck}>Save check</button></div></section>}
    {starter.reactivatingSince && <section className="panel" style={{ marginBottom: 26 }}><h2>Waking it up</h2><p className="soft small" style={{ margin: '6px 0 4px' }}>Every starter wakes at its own speed. Go by what you see.</p>
      <ol className="steps"><li>Leave it at room temperature until it is no longer cold, usually one to two hours.</li>
        <li>{fedSinceFridge ? <strong>Fed {formatWhen(Date.parse(feeds[0]!.at), now)}.</strong> : <>Feed it. <a href={`#feed-${id}`} style={{ color: 'inherit' }}>Record the feeding</a></>}</li>
        <li>Wait for it to rise and mark its peak. If it barely rises, feed it again and repeat.</li></ol>
      <button className="btn" style={{ marginTop: 14 }} onClick={() => attempt(async () => { await starters.finishReactivation(id); notify('Marked as active again.') })}>It is active again</button></section>}
    <div className="two">
      <section><h2>Growth since the last feeding</h2>
        {rises.length ? <div className="rises">{rises.map(rise => <div key={rise.id}><span className="small">{formatWhen(Date.parse(rise.at), now)}</span>
          <span className="track"><i style={{ width: `${Math.max(2, Math.min(100, rise.percent / 2))}%` }} /></span><strong>{rise.percent >= 0 ? '+' : ''}{Math.round(rise.percent)}%</strong></div>)}<p className="small soft">Measured by you. A full bar is +200%.</p></div>
          : <p className="soft" style={{ marginTop: 8 }}>{status.feed?.startHeightMm ? 'Use "Check on it" and add the height to see the growth.' : 'Add the height when you feed it, then again when you check on it.'}</p>}
        <h2 style={{ marginTop: 28 }}>How the estimate works</h2>
        <p style={{ marginTop: 8 }}>{learned ? `Learned from the last ${status.model.learnedFrom} peaks you marked for ${starter.name}, adjusted for temperature and feed size.`
          : `A general rule for now, adjusted for temperature and feed size. You marked ${status.model.learnedFrom} of the ${PEAKS_TO_LEARN} peaks Crumbs needs to learn how ${starter.name} behaves.`}</p></section>
      <section><h2>Need some for a dough?</h2><div className="box" style={{ marginTop: 10 }}>
        <label style={{ maxWidth: 260 }}>Starter in total, g<input inputMode="decimal" value={need} onChange={event => setNeed(event.target.value)} placeholder="120" /></label><p className="small soft">Include a little extra to keep in the jar.</p>
        {amounts && <><p>Mix <strong>{amounts.starterGrams} g starter</strong>, <strong>{amounts.flourGrams} g flour</strong> and <strong>{amounts.waterGrams} g water</strong>.</p>
          <div><button className="btn" onClick={() => { sessionStorage.setItem(`feed:${id}`, String(wanted)); go(`feed-${id}`) }}>Feed with these amounts</button></div></>}</div>
        <h2 style={{ marginTop: 28 }}>Details</h2><dl><dt>Usual feeding</dt><dd>{ratioText(starter)}</dd><dt>Hydration</dt><dd>{hydrationOf(starter.ratio).toFixed(0)}%</dd>{starter.flour && <><dt>Flour</dt><dd>{starter.flour}</dd></>}
          <dt>On the counter</dt><dd>Every {formatSpan(starter.feedEveryHours * 3_600_000)}</dd><dt>In the fridge</dt><dd>Every {starter.fridgeEveryDays} days</dd></dl>{starter.notes && <p style={{ marginTop: 12, whiteSpace: 'pre-wrap' }}>{starter.notes}</p>}
        <div className="row" style={{ marginTop: 16 }}><a className="btn" href={`#edit-starter-${id}`}><Icon name="edit" />Edit starter</a>
          <button className="btn bad" onClick={() => attempt(async () => { await starters.setDeleted(id, true); go('starters'); notify('Starter deleted.', { label: 'Undo', run: async () => { await starters.setDeleted(id, false); go(`starter-${id}`) } }) })}>Delete</button></div></section>
    </div>
    <section className="panel" style={{ marginTop: 34 }}><h2>History</h2>{history.length ? <div className="vers">{history.slice(0, 60).map(entry => <div key={entry.id}><span><strong>{entry.title}</strong><br /><span className="small soft">{formatWhen(Date.parse(entry.at), now)}{entry.text && `, ${entry.text}`}</span></span>
      {entry.edit && <a className="btn" href={`#feed-${id}-${entry.id}`} aria-label={`Correct feeding of ${formatWhen(Date.parse(entry.at), now)}`}>Correct</a>}
      {entry.times && <button className="btn" aria-label={`Correct ${entry.title.toLowerCase()} of ${formatWhen(Date.parse(entry.at), now)}`} onClick={() => setEditing(entry.times)}>Correct</button>}</div>)}</div> : <p className="soft" style={{ marginTop: 8 }}>Feedings and checks appear here.</p>}
      {history.length > 60 && <p className="small soft">Showing the latest 60 of {history.length}.</p>}</section>
  </>
}
