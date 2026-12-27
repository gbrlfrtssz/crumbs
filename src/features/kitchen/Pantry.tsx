import { useState, type FormEvent } from 'react'
import { parseNumber } from '../../domain/format'
import { comparePantry, describePantry, substitutionsFor, usesOf } from '../../domain/kitchen'
import { FLOUR_TYPES, MILLINGS, YEAST_TYPES, type PantryDetails, type PantryItem } from '../../models/kitchen'
import { INGREDIENT_KINDS, type IngredientKind } from '../../models/recipe'
import { bakes, pantry } from '../../storage'
import { attempt, notify } from '../../ui/feedback'
import { Findings } from '../../ui/Findings'
import { go, useLive } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { formatWhen, useNow } from '../../ui/time'

export function Pantry() {
  const items = useLive(() => pantry.list(), [])
  const deleted = useLive(() => pantry.list({ deleted: true }), [])
  const [query, setQuery] = useState('')
  const [pair, setPair] = useState<[string, string]>(['', ''])
  const [swapKind, setSwapKind] = useState<IngredientKind>('yeast')
  const [amount, setAmount] = useState('10')
  if (!items || !deleted) return <p className="soft" role="status">Loading…</p>
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = items.filter(item => { const text = `${item.name} ${INGREDIENT_KINDS[item.kind]} ${describePantry(item)} ${item.notes}`.toLowerCase(); return words.every(word => text.includes(word)) })
  const [a, b] = pair.map(id => items.find(item => item.id === id))
  const picker = (index: 0 | 1, label: string) => <label>{label}<select value={pair[index]} onChange={event => setPair(index ? [pair[0], event.target.value] : [event.target.value, pair[1]])}>
    <option value="">Choose</option>{items.map(item => <option key={item.id} value={item.id}>{item.name}{item.brand && `, ${item.brand}`}</option>)}</select></label>
  const grams = parseNumber(amount) ?? 0
  return <>
    <a className="btn" href="#recipes"><Icon name="back" />Recipes</a>
    <div className="row between" style={{ marginTop: 16 }}><h1>Ingredients</h1><a className="btn main" href="#new-ingredient"><Icon name="plus" />Add ingredient</a></div>
    <p className="soft" style={{ marginTop: 8 }}>The products you use, with the numbers that matter for baking.</p>
    {items.length > 0 && <div style={{ marginTop: 18 }}><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name, brand or type" aria-label="Search ingredients" /></div>}
    {shown.length ? <div className="vers">{shown.map(item => <div key={item.id}><span><strong>{item.name}</strong> <span className="tag">{INGREDIENT_KINDS[item.kind]}</span><br /><span className="small soft">{describePantry(item)}</span></span>
      <a className="btn" href={`#ingredient-${item.id}`} aria-label={`Open ${item.name}`}>Open</a></div>)}</div> : <div className="empty"><h2>{items.length ? 'Nothing matches' : 'No ingredients yet'}</h2>{!items.length && <p className="soft">Start with the flour you use most.</p>}</div>}
    <div className="two" style={{ marginTop: 30 }}>
      {items.length > 1 && <section><h2>Compare two</h2><div className="cols" style={{ margin: '12px 0' }}>{picker(0, 'First')}{picker(1, 'Second')}</div>
        {a && b && a.id !== b.id && <><table><thead><tr><th /><th>{a.name}</th><th>{b.name}</th></tr></thead><tbody>{ROWS.filter(([, read]) => read(a) || read(b)).map(([label, read]) => <tr key={label}><td>{label}</td><td>{read(a) || 'Not set'}</td><td>{read(b) || 'Not set'}</td></tr>)}</tbody></table>
          <div style={{ marginTop: 14 }}><Findings items={comparePantry(a, b)} /></div></>}</section>}
      <section><h2>Swap one for another</h2><div className="cols" style={{ margin: '12px 0' }}><label>Kind<select value={swapKind} onChange={event => setSwapKind(event.target.value as IngredientKind)}>
        {(['yeast', 'flour', 'fat', 'sugar', 'milk'] as const).map(kind => <option key={kind} value={kind}>{INGREDIENT_KINDS[kind]}</option>)}</select></label>
        <label>Amount, g<input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} /></label></div>
        <Findings items={substitutionsFor(swapKind).map(swap => ({ title: `${amount || 0} g of ${swap.from}`, detail: `About ${(grams * swap.factor).toFixed(grams * swap.factor < 10 ? 1 : 0)} g of ${swap.to}. ${swap.note}`, certainty: 'suggested' as const }))} /></section>
    </div>
    {deleted.length > 0 && <details className="panel" style={{ marginTop: 26 }}><summary>Deleted ingredients ({deleted.length})</summary><div className="vers">{deleted.map(item => <div key={item.id}><strong>{item.name}</strong>
      <button className="btn" aria-label={`Restore ${item.name}`} onClick={() => attempt(async () => { await pantry.setDeleted(item.id, false); notify('Ingredient restored.') })}>Restore</button></div>)}</div></details>}
  </>
}
const ROWS: [string, (item: PantryItem) => string][] = [
  ['Brand', item => item.brand], ['Type', item => item.flourType ?? item.yeastType ?? ''], ['Protein', item => item.protein === null ? '' : `${item.protein}%`],
  ['Milling', item => item.milling ?? ''], ['Absorption', item => item.absorption === null ? '' : `${item.absorption}%`], ['Fat', item => item.fatPercent === null ? '' : `${item.fatPercent}%`],
]

export function PantryForm({ id }: { id: string | null }) {
  const item = useLive(async () => id ? await pantry.get(id) : null, [id])
  if (item === undefined) return <p className="soft" role="status">Loading…</p>
  if (id && !item) return <div className="empty"><h1>Ingredient not found</h1><a className="btn" href="#ingredients">Go to ingredients</a></div>
  return <Form key={item?.id} item={item} />
}
function Form({ item }: { item: PantryItem | null }) {
  const n = (value: number | null | undefined) => value == null ? '' : String(value)
  const [form, setForm] = useState({ kind: item?.kind ?? 'flour' as IngredientKind, name: item?.name ?? '', brand: item?.brand ?? '', product: item?.product ?? '', notes: item?.notes ?? '', protein: n(item?.protein), flourType: item?.flourType ?? '', milling: item?.milling ?? '', absorption: n(item?.absorption), yeastType: item?.yeastType ?? '', fatPercent: n(item?.fatPercent) })
  const [error, setError] = useState('')
  const uses = useLive(async () => item ? usesOf(item.id, await bakes.list()) : [], [item?.id])
  const now = useNow()
  const text = (key: keyof typeof form, label: string, extra: Record<string, unknown> = {}) => <label>{label}<input value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })} {...extra} /></label>
  const pick = (key: 'flourType' | 'milling' | 'yeastType', label: string, options: readonly string[]) => <label>{label}<select value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })}><option value="">Not set</option>{options.map(option => <option key={option}>{option}</option>)}</select></label>
  const save = async (event: FormEvent) => {
    event.preventDefault()
    const number = (value: string, use: boolean) => use && value.trim() ? parseNumber(value) ?? NaN : null
    const flour = form.kind === 'flour'
    const details: PantryDetails = {
      kind: form.kind, name: form.name.trim(), brand: form.brand.trim(), product: form.product.trim(), notes: form.notes.trim(),
      protein: number(form.protein, flour), absorption: number(form.absorption, flour), fatPercent: number(form.fatPercent, form.kind === 'fat' || form.kind === 'milk'),
      flourType: (flour && form.flourType || null) as PantryDetails['flourType'], milling: (flour && form.milling || null) as PantryDetails['milling'], yeastType: (form.kind === 'yeast' && form.yeastType || null) as PantryDetails['yeastType'],
    }
    if (!details.name) return setError('Add a name.')
    if ([details.protein, details.fatPercent].some(value => value !== null && !(value <= 100))) return setError('Percentages must be numbers up to 100.')
    if (details.absorption !== null && !(details.absorption >= 30 && details.absorption <= 150)) return setError('Absorption is usually between 50 and 90%. Use a number from 30 to 150.')
    if (await attempt(async () => { if (item) await pantry.update(item.id, details); else await pantry.create(details, details.name); return true })) { notify('Ingredient saved.'); go('ingredients') }
  }
  return <>
    <a className="btn" href="#ingredients"><Icon name="back" />Ingredients</a><h1 style={{ margin: '16px 0 22px' }}>{item ? item.name : 'New ingredient'}</h1>
    <form onSubmit={save} noValidate>{error && <div className="err" role="alert">{error}</div>}
      <fieldset><legend>Basics</legend><div className="cols">{text('name', 'Name', { maxLength: 120, placeholder: 'Bread flour' })}<label>Kind<select value={form.kind} onChange={event => setForm({ ...form, kind: event.target.value as IngredientKind })}>{Object.entries(INGREDIENT_KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {text('brand', 'Brand (optional)', { maxLength: 80 })}{text('product', 'Product (optional)', { maxLength: 120 })}</div></fieldset>
      {form.kind === 'flour' && <fieldset><legend>Flour, all optional</legend><div className="cols">{pick('flourType', 'Type of flour', FLOUR_TYPES)}{text('protein', 'Protein, %', { inputMode: 'decimal' })}{pick('milling', 'Milling', MILLINGS)}{text('absorption', 'Water it takes, %', { inputMode: 'decimal' })}</div>
        <p className="small soft">Protein is on the nutrition panel, per 100 g. For water, use the hydration that felt right with this flour.</p></fieldset>}
      {form.kind === 'yeast' && <div className="cols">{pick('yeastType', 'Type of yeast', YEAST_TYPES)}</div>}
      {(form.kind === 'fat' || form.kind === 'milk') && <div className="cols">{text('fatPercent', 'Fat, % (optional)', { inputMode: 'decimal' })}</div>}
      <label>Notes<textarea value={form.notes} maxLength={2000} onChange={event => setForm({ ...form, notes: event.target.value })} /></label>
      <div className="bar row"><button className="btn main">Save ingredient</button>
        {item && <button type="button" className="btn bad" onClick={() => attempt(async () => { await pantry.setDeleted(item.id, true); go('ingredients'); notify('Ingredient deleted.', { label: 'Undo', run: () => pantry.setDeleted(item.id, false) }) })}>Delete</button>}</div></form>
    {item && <section className="panel" style={{ marginTop: 26, maxWidth: 860 }}><h2>Used in</h2>{uses?.length ? <div className="vers">{uses.slice(0, 30).map(bake => <div key={bake.id}><span><strong>{bake.content.title}</strong><br /><span className="small soft">{[formatWhen(Date.parse(bake.startedAt), now), bake.rating && `${bake.rating} of 5`].filter(Boolean).join(', ')}</span></span><a className="btn" href={`#bake-${bake.id}`}>Open</a></div>)}</div>
      : <p className="soft small" style={{ marginTop: 8 }}>Not used yet. Choose it under "What you used" in a bake.</p>}</section>}
  </>
}
