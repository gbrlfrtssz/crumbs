import { useState, type FormEvent } from 'react'
import { parseNumber } from '../../domain/format'
import { currentFeedings, feedFor } from '../../domain/starters'
import type { Feeding } from '../../models/starter'
import { starters } from '../../storage'
import type { StarterFile } from '../../storage/starters'
import { attempt, notify } from '../../ui/feedback'
import { go, useLive } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { toLocalInput } from '../../ui/time'

export function FeedForm({ id, correcting }: { id: string; correcting: string | null }) {
  const file = useLive(() => starters.get(id), [id])
  if (file === undefined) return <p className="soft" role="status">Loading…</p>
  const old = correcting && file ? currentFeedings(file.feedings).find(item => item.id === correcting) : undefined
  if (!file || (correcting && !old)) return <div className="empty"><h1>{file ? 'Feeding not found' : 'Starter not found'}</h1><a className="btn" href="#starters">Go to starters</a></div>
  return <Form file={file} old={old ?? null} />
}

function Form({ file: { starter, feedings }, old }: { file: StarterFile; old: Feeding | null }) {
  const last = currentFeedings(feedings)[0]
  // Amounts asked for on the starter page win over the last feeding.
  const [asked] = useState(() => { try { return JSON.parse(sessionStorage.getItem(`feed:${starter.id}`) ?? 'null') as number | ReturnType<typeof feedFor> | null } catch { return null } })
  const start = old ?? (typeof asked === 'number' && asked > 0 ? feedFor(asked, starter.ratio) : asked && typeof asked === 'object' ? asked : last ?? feedFor(100, starter.ratio))
  const [form, setForm] = useState({
    s: String(start.starterGrams), f: String(start.flourGrams), w: String(start.waterGrams), flour: old?.flour ?? last?.flour ?? starter.flour,
    temp: old ? String(old.tempC ?? '') : String(starter.roomC), height: String(old?.startHeightMm ?? ''), note: old?.note ?? '',
  })
  // Empty means "when I save", so a form left open does not keep an old time.
  const [when, setWhen] = useState(old ? toLocalInput(Date.parse(old.at)) : '')
  const [error, setError] = useState('')
  const text = (key: keyof typeof form, label: string, extra: Record<string, unknown> = {}) =>
    <label>{label}<input value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })} {...extra} /></label>
  const flour = parseNumber(form.f) ?? 0, water = parseNumber(form.w) ?? 0

  const save = async (event: FormEvent) => {
    event.preventDefault()
    const kept = form.s.trim() ? parseNumber(form.s) : 0, optional = (value: string) => value.trim() ? parseNumber(value) ?? NaN : null
    const tempC = optional(form.temp), startHeightMm = optional(form.height)
    const at = when ? new Date(when).getTime() : Date.now()
    if (kept === null || !(flour > 0) || !(water > 0)) return setError('Add the grams of starter, flour and water.')
    if (Math.max(kept, flour, water) > 100_000) return setError('One of the amounts is too high.')
    if (Number.isNaN(tempC) || (tempC !== null && tempC > 60)) return setError('Check the temperature, in °C.')
    if (Number.isNaN(startHeightMm) || startHeightMm === 0 || (startHeightMm ?? 0) > 1000) return setError('Check the height, in mm.')
    if (Number.isNaN(at)) return setError('Check the date and time.')
    if (at > Date.now() + 60_000) return setError('The feeding time is in the future.')
    setError('')
    const saved = await attempt(() => starters.feed(starter.id, {
      at: new Date(at).toISOString(), starterGrams: kept, flourGrams: flour, waterGrams: water, flour: form.flour.trim(), tempC, startHeightMm, note: form.note.trim(),
    }, old?.id ?? null))
    if (saved) { sessionStorage.removeItem(`feed:${starter.id}`); notify(old ? 'Feeding corrected. The old record is kept.' : 'Feeding saved.'); go(`starter-${starter.id}`) }
  }
  return <>
    <a className="btn" href={`#starter-${starter.id}`}><Icon name="back" />{starter.name}</a><h1 style={{ margin: '16px 0 22px' }}>{old ? 'Correct feeding' : `Feed ${starter.name}`}</h1>
    <form onSubmit={save} noValidate>{error && <div className="err" role="alert">{error}</div>}
      <label style={{ maxWidth: 320 }}>When<input type="datetime-local" value={when} onChange={event => setWhen(event.target.value)} /></label>
      {!old && <p className="small soft" style={{ marginTop: -16 }}>Fed it earlier? Set the time here. Leave it empty to use the time you save.</p>}
      <fieldset><legend>What went in, in grams</legend><div className="three">{text('s', 'Starter kept', { inputMode: 'decimal' })}{text('f', 'Flour', { inputMode: 'decimal' })}{text('w', 'Water', { inputMode: 'decimal' })}</div>
        {flour > 0 && water > 0 && <p className="small">Total: <strong>{Math.round((parseNumber(form.s) ?? 0) + flour + water)} g</strong>. Hydration of this feed: <strong>{(water / flour * 100).toFixed(0)}%</strong></p>}</fieldset>
      <fieldset><legend>Details, all optional</legend><div className="cols">{text('flour', 'Flour', { maxLength: 200 })}{text('temp', 'Temperature, °C', { inputMode: 'decimal' })}{text('height', 'Height after feeding, mm', { inputMode: 'numeric' })}</div>
        <p className="small soft">The height lets Crumbs work out the growth.</p>
        <label>Note<textarea value={form.note} maxLength={1000} onChange={event => setForm({ ...form, note: event.target.value })} /></label></fieldset>
      <div className="bar row"><button className="btn main">{old ? 'Save correction' : 'Save feeding'}</button>
        {old && <button type="button" className="btn bad" onClick={() => attempt(async () => { await starters.cancelFeeding(old); notify('Feeding removed. The record is kept in backups.'); go(`starter-${starter.id}`) })}>Remove feeding</button>}</div></form>
  </>
}
