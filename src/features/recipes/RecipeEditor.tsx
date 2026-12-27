import { useEffect, useRef, useState, type FormEvent } from 'react'
import { summarise, suggestKind } from '../../domain/bakers'
import { blankDraft, draftFrom, NEW_DRAFT_ID, readDraft } from '../../domain/draft'
import { formatGrams, parseNumber } from '../../domain/format'
import { askProtection } from '../../integrations/files'
import {
  CATEGORIES, DIFFICULTIES, INGREDIENT_KINDS, newId, type DraftIngredient, type IngredientKind, type LibraryItem, type RecipeDraft,
} from '../../models/recipe'
import { recipes } from '../../storage'
import { ask, attempt, messageOf, notify } from '../../ui/feedback'
import { go } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'

type TextField = 'title' | 'description' | 'tags' | 'hours' | 'minutes' | 'oven' | 'yieldText' | 'note'

export function RecipeEditor({ id }: { id: string | null }) {
  const [loaded, setLoaded] = useState<{ draft: RecipeDraft; item: LibraryItem | null; resumed: boolean } | null | undefined>()
  useEffect(() => {
    let active = true
    void attempt(async () => {
      const item = id ? await recipes.get(id) : null
      const saved = await recipes.getDraft(id ?? NEW_DRAFT_ID)
      if (!active) return
      if (id && (!item || item.recipe.deletedAt)) setLoaded(null)
      else setLoaded({ item, draft: saved ?? (item ? draftFrom(item) : blankDraft()), resumed: Boolean(saved) })
    })
    return () => { active = false }
  }, [id])
  if (loaded === undefined) return <p className="soft" role="status">Loading…</p>
  if (!loaded) return <div className="empty"><h1>Recipe not found</h1><a className="btn" href="#recipes">Go to recipes</a></div>
  return <EditorForm {...loaded} />
}

function EditorForm({ draft: start, item, resumed }: { draft: RecipeDraft; item: LibraryItem | null; resumed: boolean }) {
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
  const text = (key: TextField, label: string, extra: Record<string, unknown> = {}) =>
    <label>{label}<input value={draft[key]} onChange={event => update({ [key]: event.target.value })} {...extra} /></label>

  const live = summarise(draft.ingredients.map(row => ({
    grams: parseNumber(row.grams) ?? 0, kind: row.kind, starterHydration: parseNumber(row.starterHydration) || 100,
  })))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    const result = readDraft(draft, item?.version.content)
    if (!result.ok) { setErrors(result.errors); return }
    setErrors([])
    setSaving(true)
    const saved = await attempt(async () => {
      if (!item) {
        const id = await recipes.create(result.content, result.meta)
        notify('Recipe saved.')
        return id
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
    <h1 style={{ margin: '16px 0 8px' }}>{item ? 'Edit recipe' : 'New recipe'}</h1>
    <p className="soft" style={{ marginBottom: 24 }}>
      {resumed ? 'Continuing your unsaved draft. ' : ''}
      {item ? 'Changes are saved as a new version. Earlier versions stay as they are.' : 'Weights are in grams. Your draft is kept if you leave this screen.'}
    </p>
    <form onSubmit={submit} noValidate>
      {errors.length > 0 && <div className="err" role="alert" tabIndex={-1} ref={errorBox}>
        <strong>Check these before saving</strong><ul>{errors.map(error => <li key={error}>{error}</li>)}</ul></div>}
      <fieldset><legend>Basics</legend>
        {text('title', 'Recipe name', { maxLength: 120 })}
        <label>Short description<textarea value={draft.description} maxLength={300} onChange={event => update({ description: event.target.value })} /></label>
        <div className="cols">
          <label>Category<select value={draft.category} onChange={event => update({ category: event.target.value as RecipeDraft['category'] })}>
            {CATEGORIES.map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Difficulty<select value={draft.difficulty} onChange={event => update({ difficulty: event.target.value as RecipeDraft['difficulty'] })}>
            {DIFFICULTIES.map(value => <option key={value}>{value}</option>)}</select></label>
          {text('yieldText', 'Makes', { placeholder: '1 loaf', maxLength: 60 })}
          {text('tags', 'Tags, separated by commas')}
        </div>
        <div className="cols">{text('hours', 'Hours', { inputMode: 'decimal' })}{text('minutes', 'Minutes', { inputMode: 'numeric' })}{text('oven', 'Oven, °C', { inputMode: 'numeric' })}</div>
      </fieldset>
      <fieldset><legend>Ingredients</legend>
        {draft.ingredients.map((row, index) => <div className="ing" key={row.id}>
          <input id={`name-${row.id}`} value={row.name} maxLength={120} placeholder="Ingredient" aria-label={`Ingredient ${index + 1}`} onChange={event => updateRow(index, { name: event.target.value })} />
          <input value={row.grams} placeholder="Grams" inputMode="decimal" aria-label={`Grams for ingredient ${index + 1}`} onChange={event => updateRow(index, { grams: event.target.value })} />
          <select value={row.kind} aria-label={`Type of ingredient ${index + 1}`} onChange={event => updateRow(index, { kind: event.target.value as IngredientKind, kindChosen: true })}>
            {Object.entries(INGREDIENT_KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <button type="button" className="x" aria-label={`Remove ingredient ${index + 1}`} onClick={() => update({ ingredients: draft.ingredients.filter((_, i) => i !== index) })}><Icon name="x" /></button>
          {row.kind === 'starter' && <label className="hyd">Starter hydration, %
            <input value={row.starterHydration} inputMode="decimal" onChange={event => updateRow(index, { starterHydration: event.target.value })} /></label>}
        </div>)}
        <div className="row between">
          <button type="button" className="btn" disabled={draft.ingredients.length >= 100} onClick={() => {
            const id = newId()
            added.current = `name-${id}`
            update({ ingredients: [...draft.ingredients, { id, name: '', grams: '', kind: 'other', kindChosen: false, starterHydration: '100' }] })
          }}><Icon name="plus" />Add ingredient</button>
          <strong role="status">{live.total > 0 && `${formatGrams(live.total)} g total`}
            {live.hydration !== null && draft.category !== 'Sweets' && `, ${live.estimated ? 'about ' : ''}${live.hydration.toFixed(1)}% hydration`}</strong>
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
        <button className="btn main" disabled={saving}>{saving ? 'Saving…' : item ? 'Save new version' : 'Save recipe'}</button>
        <button type="button" className="btn" onClick={discard}>Discard</button>
      </div>
    </form>
  </>
}
