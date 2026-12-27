import { useState, type FormEvent } from 'react'
import { parseNumber } from '../../domain/format'
import { hydrationOf } from '../../domain/starters'
import type { Starter } from '../../models/starter'
import { starters } from '../../storage'
import { attempt, notify } from '../../ui/feedback'
import { go, useLive } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'

export function StarterForm({ id }: { id: string | null }) {
  const file = useLive(async () => id ? await starters.get(id) : null, [id])
  if (file === undefined) return <p className="soft" role="status">Loading…</p>
  if (id && !file) return <div className="empty"><h1>Starter not found</h1><a className="btn" href="#starters">Go to starters</a></div>
  return <Form starter={file?.starter ?? null} />
}

function Form({ starter }: { starter: Starter | null }) {
  const [form, setForm] = useState({
    name: starter?.name ?? '', flour: starter?.flour ?? '', notes: starter?.notes ?? '',
    s: String(starter?.ratio.starter ?? 1), f: String(starter?.ratio.flour ?? 1), w: String(starter?.ratio.water ?? 1),
    room: String(starter?.roomC ?? 24), every: String(starter?.feedEveryHours ?? 24), fridge: String(starter?.fridgeEveryDays ?? 5),
  })
  const [error, setError] = useState('')
  const back = starter ? `starter-${starter.id}` : 'starters'
  const text = (key: keyof typeof form, label: string, extra: Record<string, unknown> = {}) =>
    <label>{label}<input value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })} {...extra} /></label>
  const n = (key: keyof typeof form) => parseNumber(form[key]) ?? 0
  const ratio = { starter: n('s'), flour: n('f'), water: n('w') }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    const every = n('every'), fridge = Math.round(n('fridge')), room = parseNumber(form.room)
    if (!form.name.trim()) return setError('Give your starter a name.')
    if (!(ratio.starter > 0 && ratio.flour > 0 && ratio.water > 0)) return setError('The feeding ratio needs three numbers above 0.')
    if (Math.max(ratio.starter, ratio.flour) > 100 || ratio.water > 200) return setError('Use smaller numbers for the ratio, such as 1, 5 and 5.')
    if (room === null || room > 45) return setError('Check the room temperature, in °C.')
    if (every < 1 || every > 1440) return setError('Feed every 1 to 1,440 hours.')
    if (fridge < 1 || fridge > 90) return setError('In the fridge, feed every 1 to 90 days.')
    setError('')
    const details = { name: form.name.trim(), flour: form.flour.trim(), ratio, roomC: room, feedEveryHours: every, fridgeEveryDays: fridge, notes: form.notes.trim() }
    const id = await attempt(async () => { if (!starter) return starters.create(details); await starters.update(starter.id, details); return starter.id })
    if (id) { notify('Starter saved.'); go(`starter-${id}`) }
  }
  return <>
    <a className="btn" href={`#${back}`}><Icon name="back" />Back</a><h1 style={{ margin: '16px 0 22px' }}>{starter ? 'Edit starter' : 'New starter'}</h1>
    <form onSubmit={save} noValidate>{error && <div className="err" role="alert">{error}</div>}
      <fieldset>{text('name', 'Name', { maxLength: 80 })}{text('flour', 'Flour it eats (optional)', { maxLength: 200, placeholder: '80% bread flour, 20% rye' })}</fieldset>
      <fieldset><legend>Usual feeding</legend><p className="small soft">In parts. 1, 5, 5 means 10 g of starter with 50 g of flour and 50 g of water.</p>
        <div className="three">{text('s', 'Starter', { inputMode: 'decimal' })}{text('f', 'Flour', { inputMode: 'decimal' })}{text('w', 'Water', { inputMode: 'decimal' })}</div>
        {ratio.flour > 0 && ratio.water > 0 && <p className="small">Hydration: <strong>{hydrationOf(ratio).toFixed(0)}%</strong></p>}</fieldset>
      <fieldset><legend>Reminders</legend><div className="cols">{text('every', 'On the counter, feed every (hours)', { inputMode: 'numeric' })}{text('fridge', 'In the fridge, feed every (days)', { inputMode: 'numeric' })}{text('room', 'Usual room temperature, °C', { inputMode: 'decimal' })}</div></fieldset>
      <label>Notes (optional)<textarea value={form.notes} maxLength={2000} onChange={event => setForm({ ...form, notes: event.target.value })} /></label>
      <div className="bar row"><button className="btn main">Save starter</button><a className="btn" href={`#${back}`}>Cancel</a></div></form>
  </>
}
