import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  changeCups, readReview, reviewWarnings, rowState, splitLines, summariseReview, type ImportDraft, type ReviewRow,
} from '../../domain/importReview'
import { usesCups, type Cups } from '../../domain/importText'
import { askProtection } from '../../integrations/files'
import { CATEGORIES, IMPORT_ORIGINS, INGREDIENT_KINDS, newId, nowIso, type Category, type IngredientKind } from '../../models/recipe'
import { recipes } from '../../storage'
import { DoughLine } from '../../ui/DoughLine'
import { ask, attempt, messageOf, notify } from '../../ui/feedback'
import { go } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { TimeFields } from '../../ui/TimeFields'

const LABELS = {
  exact: ['ok', 'Exact'], set: ['ok', 'Set by you'], needed: ['ok', 'As needed'], approximate: ['about', 'Approximate'], missing: ['need', 'Needs a weight'],
} as const

export function ImportReview() {
  const [draft, setDraft] = useState<ImportDraft | null | undefined>()
  useEffect(() => { void attempt(async () => setDraft((await recipes.getImport()) ?? null)) }, [])
  if (draft === undefined) return <p className="soft" role="status">Loading…</p>
  if (!draft) return <div className="empty"><h1>Nothing to review</h1><a className="btn" href="#add-recipe">Add a recipe</a></div>
  return <ReviewForm start={draft} />
}

type TextField = 'title' | 'tags' | 'yieldText' | 'oven'

function ReviewForm({ start }: { start: ImportDraft }) {
  const [draft, setDraft] = useState(start)
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [line, setLine] = useState<number | null>(null)
  const [wide] = useState(() => matchMedia('(min-width: 1100px)').matches)
  const errorBox = useRef<HTMLDivElement>(null)
  const source = useRef<HTMLDetailsElement>(null)
  const lines = useMemo(() => splitLines(draft.text), [draft.text])
  const warnings = useMemo(() => reviewWarnings(draft), [draft])
  const unused = new Set(draft.unused.map(item => item.line))

  useEffect(() => { if (errors.length) errorBox.current?.focus() }, [errors])
  useEffect(() => {
    const box = source.current, target = box?.querySelector<HTMLElement>('.ln.on')
    if (box?.open && target) box.scrollTop = target.offsetTop - box.clientHeight / 2
  }, [line])

  const keep = (next: ImportDraft) => {
    setDraft(next)
    void recipes.putImport({ ...next, updatedAt: nowIso() }).catch(error => notify(`This review is not being kept. ${messageOf(error)}`))
  }
  const update = (part: Partial<ImportDraft>) => keep({ ...draft, ...part })
  const updateRow = (id: string, part: Partial<ReviewRow>) => update({ rows: draft.rows.map(row => row.id === id ? { ...row, ...part } : row) })
  const text = (key: TextField, label: string, extra: Record<string, unknown> = {}) =>
    <label>{label}<input value={draft[key]} onChange={event => update({ [key]: event.target.value })} {...extra} /></label>

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    const result = readReview(draft)
    if (!result.ok) return setErrors(result.errors)
    setErrors([])
    setSaving(true)
    const id = await attempt(() => recipes.create(result.content, result.meta, { origin: draft.origin, text: draft.text, cups: draft.cups, warnings }))
    setSaving(false)
    if (id) { void askProtection(); notify('Recipe saved, with its original text.'); go(`recipe-${id}`) }
  }
  const discard = async () => {
    if (await ask('Discard this import?', 'The recipe has not been saved.', 'Discard')) {
      await attempt(async () => { await recipes.deleteDraft(draft.id); go('add-recipe') })
    }
  }

  return <>
    <div className="row between"><a className="btn" href="#add-recipe"><Icon name="back" />Back</a>
      <span className={`pill ${draft.origin === 'ai' ? 'need' : 'ok'}`}>{IMPORT_ORIGINS[draft.origin]}</span></div>
    <h1 style={{ margin: '16px 0 8px' }}>Check the recipe</h1>
    <p className="soft">Compare it with the original. Change anything that is wrong, then save. This review is kept if you leave.</p>
    {errors.length > 0 && <div className="err" role="alert" tabIndex={-1} ref={errorBox} style={{ marginTop: 16 }}>
      <strong>Before saving</strong><ul>{errors.map(error => <li key={error}>{error}</li>)}</ul></div>}
    <div className="review">
      <details className="panel src" open={wide} ref={source}><summary>Original, kept as it is</summary>
        <div style={{ marginTop: 10 }}>{lines.map((item, index) => item
          ? <div key={index} className={`ln${unused.has(index) ? ' lost' : ''}${line === index ? ' on' : ''}`}>{item}</div> : <br key={index} />)}</div></details>
      <form onSubmit={save} noValidate>
        <section><h2>Worth checking</h2><p className="small soft" style={{ margin: '6px 0 10px' }}>These are notes about the source. They do not change the recipe.</p>
          <div className="panel warns">{warnings.length ? warnings.map(item => <div key={item.title}><b>{item.title}</b><span className="small">{item.detail}</span></div>)
            : <div>Nothing stood out. Still compare the amounts.</div>}</div></section>
        <fieldset><legend>Basics</legend>
          {text('title', 'Recipe name', { maxLength: 120 })}
          <label>Short description<textarea value={draft.description} maxLength={300} onChange={event => update({ description: event.target.value })} /></label>
          <div className="cols"><label>Category<select value={draft.category} onChange={event => update({ category: event.target.value as Category })}>
            {CATEGORIES.map(value => <option key={value}>{value}</option>)}</select></label>
            {text('yieldText', 'Makes', { maxLength: 60 })}{text('tags', 'Tags, separated by commas')}</div>
          <div className="cols">{text('oven', 'Oven, °C (optional)', { inputMode: 'numeric' })}</div>
          <TimeFields hours={draft.hours} minutes={draft.minutes} onChange={update} />
        </fieldset>
        <fieldset><legend>Ingredients</legend>
          {usesCups(draft.text) && <label style={{ maxWidth: 380 }}>Cups and spoons in this recipe
            <select value={draft.cups} onChange={event => { keep(changeCups(draft, event.target.value as Cups)); notify('Weights updated. The ones you typed stay.') }}>
              <option value="au">Australian: 250 ml cup, 20 ml spoon</option><option value="us">US: 237 ml cup, 15 ml spoon</option></select></label>}
          {draft.rows.map((row, index) => {
            const state = rowState(row), [tone, label] = LABELS[state], name = row.name || `ingredient ${index + 1}`
            return <Fragment key={row.id}>
              {row.part && row.part !== draft.rows[index - 1]?.part && <h3 style={{ marginTop: 8 }}>{row.part}</h3>}
              <div className={`item${state === 'missing' ? ' bad' : ''}`} onFocus={() => setLine(row.line)}>
                <div className="row between"><span className="small"><span className="soft">Original:</span> {row.raw}</span><span className={`pill ${tone}`}>{label}</span></div>
                <div className="f">
                  <input value={row.name} maxLength={120} aria-label={`Name of ${name}`} onChange={event => updateRow(row.id, { name: event.target.value })} />
                  <input value={row.asNeeded ? '' : row.grams} disabled={row.asNeeded} placeholder="Grams" inputMode="decimal" aria-label={`Grams of ${name}`}
                    onChange={event => updateRow(row.id, { grams: event.target.value, edited: true })} />
                  <select value={row.kind} aria-label={`Type of ${name}`} onChange={event => updateRow(row.id, { kind: event.target.value as IngredientKind })}>
                    {Object.entries(INGREDIENT_KINDS).map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select>
                  <button type="button" className="x" aria-label={`Remove ${name}`} onClick={() => {
                    update({ rows: draft.rows.filter(item => item.id !== row.id), unused: [...draft.unused, { text: row.raw, line: row.line }] })
                  }}><Icon name="x" /></button>
                </div>
                {row.kind === 'starter' && <label className="hyd">Starter hydration, %<input value={row.starterHydration} inputMode="decimal"
                  onChange={event => updateRow(row.id, { starterHydration: event.target.value })} /></label>}
                {row.asNeeded ? <div className="row small"><span className="soft">Listed, but left out of the weight and hydration.</span>
                  <button type="button" className="btn" aria-label={`Give ${name} a weight`} onClick={() => updateRow(row.id, { asNeeded: false })}>Give it a weight</button></div>
                  : state === 'missing' ? <div className="row small"><span>{row.why || 'No weight yet'}. Type one, or:</span>
                    <button type="button" className="btn" aria-label={`Use ${name} as needed`} onClick={() => updateRow(row.id, { asNeeded: true })}>Use as needed</button></div>
                  : row.why && !row.edited && <p className="small soft">{row.why}</p>}
              </div></Fragment>
          })}
          <DoughLine dough={summariseReview(draft)} sweets={draft.category === 'Sweets'} />
        </fieldset>
        <fieldset><legend>Method</legend>
          {draft.steps.map((step, index) => <div className="stp" key={step.id} onFocus={() => setLine(step.line)}>
            <textarea value={step.text} maxLength={4000} aria-label={`Step ${index + 1}`} onChange={event => update({ steps: draft.steps.map(item => item.id === step.id ? { ...item, text: event.target.value } : item) })} />
            <button type="button" className="x" aria-label={`Remove step ${index + 1}`} onClick={() => update({ steps: draft.steps.filter(item => item.id !== step.id),
              unused: step.line === null ? draft.unused : [...draft.unused, { text: step.text, line: step.line }] })}><Icon name="x" /></button></div>)}
          <div><button type="button" className="btn" disabled={draft.steps.length >= 100} onClick={() => update({ steps: [...draft.steps, { id: newId(), text: '', line: null }] })}><Icon name="plus" />Add step</button></div>
        </fieldset>
        <div className="bar row"><button className="btn main" disabled={saving}>{saving ? 'Saving…' : 'Save to library'}</button>
          <button type="button" className="btn" onClick={discard}>Discard</button></div>
      </form>
    </div>
  </>
}
