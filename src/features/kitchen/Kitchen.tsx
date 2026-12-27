import { useState, type FormEvent } from 'react'
import { parseNumber } from '../../domain/format'
import { EQUIPMENT, isOven, type Equipment, type EquipmentDetails, type EquipmentType } from '../../models/kitchen'
import { bakes, equipment } from '../../storage'
import { attempt, notify } from '../../ui/feedback'
import { go, useLive } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'

const describe = (item: Equipment) => [EQUIPMENT[item.type], item.maxC !== null && `up to ${item.maxC}°C`, item.offsetC !== null && `measured ${Math.abs(item.offsetC)}°C ${item.offsetC >= 0 ? 'hotter' : 'cooler'} than the dial`,
  item.precisionG !== null && `steps of ${item.precisionG} g`, item.capacityG !== null && `takes ${item.capacityG} g`].filter(Boolean).join(', ')

export function Kitchen() {
  const items = useLive(() => equipment.list(), [])
  const deleted = useLive(() => equipment.list({ deleted: true }), [])
  const history = useLive(() => bakes.list(), [])
  if (!items || !deleted || !history) return <p className="soft" role="status">Loading…</p>
  return <>
    <a className="btn" href="#recipes"><Icon name="back" />Recipes</a>
    <div className="row between" style={{ marginTop: 16 }}><h1>Kitchen</h1><a className="btn main" href="#new-equipment"><Icon name="plus" />Add equipment</a></div>
    <p className="soft" style={{ marginTop: 8 }}>Crumbs uses this to add notes to your recipes. Two ovens of the same model can still bake differently, so what you measure counts most.</p>
    {items.length ? <div className="vers">{items.map(item => { const uses = history.filter(bake => bake.equipment?.includes(item.id)).length
      return <div key={item.id}><span><strong>{item.name}</strong><br /><span className="small soft">{describe(item)}{uses > 0 && `, used in ${uses} ${uses === 1 ? 'bake' : 'bakes'}`}</span></span><a className="btn" href={`#equipment-${item.id}`} aria-label={`Open ${item.name}`}>Open</a></div> })}</div>
      : <div className="empty"><h2>No equipment yet</h2><p className="soft">Start with your oven.</p></div>}
    {deleted.length > 0 && <details className="panel" style={{ marginTop: 26 }}><summary>Deleted equipment ({deleted.length})</summary><div className="vers">{deleted.map(item => <div key={item.id}><strong>{item.name}</strong>
      <button className="btn" aria-label={`Restore ${item.name}`} onClick={() => attempt(async () => { await equipment.setDeleted(item.id, false); notify('Equipment restored.') })}>Restore</button></div>)}</div></details>}
  </>
}
export function EquipmentForm({ id }: { id: string | null }) {
  const item = useLive(async () => id ? await equipment.get(id) : null, [id])
  if (item === undefined) return <p className="soft" role="status">Loading…</p>
  if (id && !item) return <div className="empty"><h1>Equipment not found</h1><a className="btn" href="#kitchen">Go to kitchen</a></div>
  return <Form key={item?.id} item={item} />
}
function Form({ item }: { item: Equipment | null }) {
  const n = (value: number | null | undefined) => value == null ? '' : String(value)
  const [form, setForm] = useState({ type: item?.type ?? 'oven' as EquipmentType, name: item?.name ?? '', notes: item?.notes ?? '', maxC: n(item?.maxC), dial: item?.offsetC != null ? '200' : '', real: item?.offsetC != null ? String(200 + item.offsetC) : '', precisionG: n(item?.precisionG), capacityG: n(item?.capacityG) })
  const [error, setError] = useState('')
  const text = (key: keyof typeof form, label: string, extra: Record<string, unknown> = {}) => <label>{label}<input value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })} {...extra} /></label>
  const oven = isOven(form.type), holds = ['banneton', 'tray', 'mixer', 'dutch'].includes(form.type)
  const save = async (event: FormEvent) => {
    event.preventDefault()
    const number = (value: string, use: boolean) => use && value.trim() ? parseNumber(value) ?? NaN : null
    const dial = number(form.dial, oven), real = number(form.real, oven)
    const details: EquipmentDetails = { type: form.type, name: form.name.trim() || EQUIPMENT[form.type], notes: form.notes.trim(), maxC: number(form.maxC, oven), offsetC: dial !== null && real !== null ? real - dial : null, precisionG: number(form.precisionG, form.type === 'scale'), capacityG: number(form.capacityG, holds) }
    if ((dial === null) !== (real === null)) return setError('Add both the dial and the measured temperature, or neither.')
    if ([details.maxC, details.offsetC, details.precisionG, details.capacityG].some(value => Number.isNaN(value))) return setError('Check the numbers.')
    if (details.maxC !== null && !(details.maxC >= 50 && details.maxC <= 1000)) return setError('Check the highest temperature, in °C.')
    if (Math.abs(details.offsetC ?? 0) > 100) return setError('The two temperatures are more than 100°C apart. Check them.')
    if (details.precisionG !== null && !(details.precisionG >= 0.001 && details.precisionG <= 100)) return setError('Check the smallest step of the scale.')
    if (details.capacityG !== null && !(details.capacityG >= 1)) return setError('Check how much dough it takes.')
    if (await attempt(async () => { if (item) await equipment.update(item.id, details); else await equipment.create(details, details.name); return true })) { notify('Equipment saved.'); go('kitchen') }
  }
  return <>
    <a className="btn" href="#kitchen"><Icon name="back" />Kitchen</a><h1 style={{ margin: '16px 0 22px' }}>{item ? item.name : 'New equipment'}</h1>
    <form onSubmit={save} noValidate>{error && <div className="err" role="alert">{error}</div>}
      <div className="cols"><label>Type<select value={form.type} onChange={event => setForm({ ...form, type: event.target.value as EquipmentType })}>{Object.entries(EQUIPMENT).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>{text('name', 'Name', { maxLength: 120, placeholder: EQUIPMENT[form.type] })}</div>
      {oven && <fieldset><legend>Oven, all optional</legend><div className="cols">{text('maxC', 'Highest temperature, °C', { inputMode: 'numeric' })}{text('dial', 'Dial set to, °C', { inputMode: 'numeric' })}{text('real', 'Oven thermometer reads, °C', { inputMode: 'numeric' })}</div>
        <p className="small soft">Measure once after a full preheat. Crumbs then tells you where to set the dial.</p></fieldset>}
      {form.type === 'scale' && <div className="cols">{text('precisionG', 'Smallest step, g', { inputMode: 'decimal', placeholder: '1' })}</div>}
      {holds && <div className="cols">{text('capacityG', 'Dough it takes, g (optional)', { inputMode: 'numeric' })}</div>}
      <label>Notes<textarea value={form.notes} maxLength={2000} onChange={event => setForm({ ...form, notes: event.target.value })} /></label>
      <div className="bar row"><button className="btn main">Save equipment</button>
        {item && <button type="button" className="btn bad" onClick={() => attempt(async () => { await equipment.setDeleted(item.id, true); go('kitchen'); notify('Equipment deleted.', { label: 'Undo', run: () => equipment.setDeleted(item.id, false) }) })}>Delete</button>}</div></form>
  </>
}
