import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react'
import { summarise, suggestKind } from '../../domain/bakers'
import { blankDraft, draftFrom, NEW_DRAFT_ID, readDraft } from '../../domain/draft'
import { parseNumber } from '../../domain/format'
import { askProtection } from '../../integrations/files'
import {
  CATEGORIES, DIFFICULTIES, INGREDIENT_KINDS, newId, type DraftIngredient, type IngredientKind, type LibraryItem, type RecipeDraft,
} from '../../models/recipe'
import { recipes } from '../../storage'
import { DoughLine } from '../../ui/DoughLine'
import { ask, attempt, messageOf, notify } from '../../ui/feedback'
import { go } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { TimeFields } from '../../ui/TimeFields'

type TextField = 'title' | 'description' | 'tags' | 'oven' | 'yieldText' | 'note'

export function RecipeEditor({ id, basedOn = null }: { id: string | null; basedOn?: string | null }) {
  const [loaded, setLoaded] = useState<{ draft: RecipeDraft; item: LibraryItem | null; resumed: boolean; experiment: number | null } | null | undefined>()
  useEffect(() => {
    let active = true
    void attempt(async () => {
      const found = id ? await recipes.get(id) : null
      const saved = await recipes.getDraft(basedOn ? `try:${id}` : id ?? NEW_DRAFT_ID)
      // An unfinished experiment keeps the version it started from.
      const base = basedOn ? found?.versions.find(version => version.id === (saved?.basedOn ?? basedOn)) : undefined
      const item = found && base ? { ...found, version: base } : basedOn ? null : found
      if (!active) return
      if (id && (!item || item.recipe.deletedAt)) setLoaded(null)
      else setLoaded({ item, draft: saved ?? (item ? { ...draftFrom(item), ...(base ? { id: `try:${id}`, basedOn: base.id } : {}) } : blankDraft()), resumed: Boolean(saved), experiment: base?.number ?? null })
    })
    return () => { active = false }
  }, [id, basedOn])
  if (loaded === undefined) return <p className="soft" role="status">Loading…</p>
  if (!loaded) return <div className="empty"><h1>Recipe not found</h1><a className="btn" href="#recipes">Go to recipes</a></div>
  return <EditorForm {...loaded} />
}

function EditorForm({ draft: start, item, resumed, experiment }: { draft: RecipeDraft; item: LibraryItem | null; resumed: boolean; experiment: number | null }) {
  const [draft, setDraft] = useState(start)
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const errorBox = useRef<HTMLDivElement>(null)
  const added = useRef<string | null>(null)
  const back = item ? `recipe-${item.recipe.id}` : 'recipes'

  useEffect(() => { if (errors.length) errorBox.current?.focus() }, [errors])
  useEffect(() => { if (added.current) { document.getElementById(added.current)?.focus(); added.current = null } })

  const update = (part: Partial<RecipeDraft>) => {
    const next = { ...draft, ...part }
    setDraft(next)
    void recipes.putDraft(next).catch(error => notify(`Your draft is not being kept. ${messageOf(error)}`))
  }
  const updateRow = (index: number, part: Partial<DraftIngredient>) => {
    const suggested = part.name !== undefined && !draft.ingredients[index]!.kindChosen ? suggestKind(part.name) : null
    update({ ingredients: draft.ingredients.map((row, i) => i === index ? { ...row, ...part, ...(suggested ? { kind: suggested } : {}) } : row) })
  }
  const addRow = (newPart: boolean) => {
    const id = newId()
    added.current = `${newPart ? 'part' : 'name'}-${id}`
    update({ ingredients: [...draft.ingredients, {
      id, name: '', grams: '', kind: 'other', kindChosen: false, starterHydration: '100', part: newPart ? '' : draft.ingredients.at(-1)?.part ?? null,
    }] })
  }
  /** Renames the part for every row that follows in the same part. */
  const renamePart = (start: number, name: string) => {
    const old = draft.ingredients[start]!.part
    let inside = true
    update({ ingredients: draft.ingredients.map((row, index) => {
      if (index < start) return row
      if (row.part !== old) inside = false
      return inside ? { ...row, part: name } : row
    }) })
  }
  const text = (key: TextField, label: string, extra: Record<string, unknown> = {}) =>
    <label>{label}<input value={draft[key]} onChange={event => update({ [key]: event.target.value })} {...extra} /></label>

  const live = summarise(draft.ingredients.map(row => ({
    grams: row.asNeeded ? null : parseNumber(row.grams) ?? 0, kind: row.kind, starterHydration: parseNumber(row.starterHydration) || 100,
    conversion: item?.version.content.ingredients.find(saved => saved.id === row.id && String(saved.grams) === row.grams)?.conversion,
  })))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    const result = readDraft(draft, item?.version.content)
    if (!result.ok) { setErrors(result.errors); return }
    setErrors([])
    // Another device or tab may have changed the recipe while this form was open.
    const latest = item && experiment === null ? await recipes.get(item.recipe.id) : null
    if (latest && latest.version.id !== item!.version.id && !await ask('This recipe changed while you were editing', `Version ${latest.version.number} is current now. Saving makes yours the current one. Both are kept.`, 'Save mine')) return
    setSaving(true)
    const saved = await attempt(async () => {
      if (!item) {
        const id = await recipes.create(result.content, result.meta)
        notify('Recipe saved.')
        return id
      }
      if (experiment !== null) {
        const number = await recipes.saveExperiment(item.recipe.id, draft.basedOn!, result.content, result.note)
        notify(`Saved as experiment, version ${number}. The current version did not change.`)
        return item.recipe.id
      }
      const { newVersion } = await recipes.save(item.recipe.id, result.content, result.meta, result.note)
      notify(newVersion ? `Saved as version ${newVersion}. Earlier versions kept.` : 'Saved. The recipe itself did not change.')
      return item.recipe.id
    })
    setSaving(false)
    if (saved) { void askProtection(); go(`recipe-${saved}`) }
  }
  const discard = async () => {
    if (!await ask('Discard this draft?', 'Saved recipes and versions are not affected.', 'Discard')) return
    await attempt(async () => { await recipes.deleteDraft(draft.id); go(back) })
  }

  return <>
    <a className="btn" href={`#${back}`}><Icon name="back" />Back</a>
    <h1 style={{ margin: '16px 0 8px' }}>{experiment !== null ? 'Try a change' : item ? 'Edit recipe' : 'New recipe'}</h1>
    <p className="soft" style={{ marginBottom: 24 }}>
      {resumed ? 'Continuing your unsaved draft. ' : ''}
      {experiment !== null ? `Starts from version ${experiment}. It is saved beside the current version, which stays as it is.` : item ? 'Changes are saved as a new version. Earlier versions stay as they are.' : 'Weights are in grams. Your draft is kept if you leave this screen.'}
    </p>
    <form onSubmit={submit} noValidate>
      {errors.length > 0 && <div className="err" role="alert" tabIndex={-1} ref={errorBox}>
        <strong>Check these before saving</strong><ul>{errors.map(error => <li key={error}>{error}</li>)}</ul></div>}
      <fieldset><legend>Basics</legend>
        {text('title', 'Recipe name', { maxLength: 120 })}
        <label>Short description<textarea value={draft.description} maxLength={300} onChange={event => update({ description: event.target.value })} /></label>
        <div className="cols">
          <label>Category<select disabled={experiment !== null} value={draft.category} onChange={event => update({ category: event.target.value as RecipeDraft['category'] })}>
            {CATEGORIES.map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Difficulty<select value={draft.difficulty} onChange={event => update({ difficulty: event.target.value as RecipeDraft['difficulty'] })}>
            {DIFFICULTIES.map(value => <option key={value}>{value}</option>)}</select></label>
          {text('yieldText', 'Makes', { placeholder: '1 loaf', maxLength: 60 })}
          {experiment === null && text('tags', 'Tags, separated by commas')}
        </div>
        <div className="cols">{text('oven', 'Oven, °C (optional)', { inputMode: 'numeric' })}</div>
          <TimeFields hours={draft.hours} minutes={draft.minutes} onChange={update} />
      </fieldset>
      <fieldset><legend>Ingredients</legend>
        {draft.ingredients.map((row, index) => <Fragment key={row.id}>
          {row.part != null && row.part !== draft.ingredients[index - 1]?.part && <label>Part of the recipe
            <input id={`part-${row.id}`} value={row.part} maxLength={80} placeholder="For the dough" onChange={event => renamePart(index, event.target.value)} /></label>}
          <div className="ing">
          <input id={`name-${row.id}`} value={row.name} maxLength={120} placeholder="Ingredient" aria-label={`Ingredient ${index + 1}`} onChange={event => updateRow(index, { name: event.target.value })} />
          <input value={row.asNeeded ? '' : row.grams} placeholder={row.asNeeded ? 'As needed' : 'Grams'} disabled={row.asNeeded} inputMode="decimal" aria-label={`Grams for ingredient ${index + 1}`} onChange={event => updateRow(index, { grams: event.target.value })} />
          <select value={row.kind} aria-label={`Type of ingredient ${index + 1}`} onChange={event => updateRow(index, { kind: event.target.value as IngredientKind, kindChosen: true })}>
            {Object.entries(INGREDIENT_KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <button type="button" className="x" aria-label={`Remove ingredient ${index + 1}`} onClick={() => update({ ingredients: draft.ingredients.filter((_, i) => i !== index) })}><Icon name="x" /></button>
          {row.kind === 'starter' && <label className="hyd">Starter hydration, %
            <input value={row.starterHydration} inputMode="decimal" onChange={event => updateRow(index, { starterHydration: event.target.value })} /></label>}
          {(row.asNeeded || (row.name.trim() && !row.grams.trim())) && <label className="hyd check"><input type="checkbox" checked={row.asNeeded ?? false}
            onChange={event => updateRow(index, { asNeeded: event.target.checked })} />As needed, without a weight</label>}
        </div></Fragment>)}
        <div className="row between">
          <div className="row"><button type="button" className="btn" disabled={draft.ingredients.length >= 100} onClick={() => addRow(false)}><Icon name="plus" />Add ingredient</button>
            <button type="button" className="btn" disabled={draft.ingredients.length >= 100} onClick={() => addRow(true)}>Add a part</button></div>
          <DoughLine dough={live} sweets={draft.category === 'Sweets'} />
        </div>
      </fieldset>
      <fieldset><legend>Method</legend>
        {draft.steps.map((step, index) => <div className="stp" key={step.id}>
          <textarea id={`step-${step.id}`} value={step.text} maxLength={4000} placeholder={`Step ${index + 1}`} aria-label={`Step ${index + 1}`}
            onChange={event => update({ steps: draft.steps.map((other, i) => i === index ? { ...other, text: event.target.value } : other) })} />
          <button type="button" className="x" aria-label={`Remove step ${index + 1}`} onClick={() => update({ steps: draft.steps.filter((_, i) => i !== index) })}><Icon name="x" /></button>
        </div>)}
        <div><button type="button" className="btn" disabled={draft.steps.length >= 100} onClick={() => {
          const id = newId()
          added.current = `step-${id}`
          update({ steps: [...draft.steps, { id, text: '' }] })
        }}><Icon name="plus" />Add step</button></div>
      </fieldset>
      {item && text('note', 'What changed? (optional)', { maxLength: 120 })}
      <div className="bar row">
        <button className="btn main" disabled={saving}>{saving ? 'Saving…' : experiment !== null ? 'Save experiment' : item ? 'Save new version' : 'Save recipe'}</button>
        <button type="button" className="btn" onClick={discard}>Discard</button>
      </div>
    </form>
  </>
}
