import { useState } from 'react'
import { bakersPercent, EGG_GRAMS } from '../../domain/bakers'
import {
  factorForTotal, isOriginal, originalScale, readYield, scaledContent, scaleIngredients, scaleNotes, shares, usedStarterHydration, writeYield,
  type RoundingStep, type ScaleState,
} from '../../domain/scaling'
import { formatWeight, toGrams, unitName, weightInput } from '../../domain/units'
import type { LibraryItem } from '../../models/recipe'
import { hydrationOf } from '../../domain/starters'
import { recipes, starters } from '../../storage'
import { attempt, notify } from '../../ui/feedback'
import { go, useLive, useUnits } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { NumberField } from '../../ui/NumberField'
import { Wait } from '../../ui/Wait'

export function ScaleRecipe({ id }: { id: string }) {
  const found = useLive(async () => {
    const item = await recipes.get(id)
    return item && { item, saved: await recipes.getScale(id, item.version.id) }
  }, [id])
  if (found === undefined) return <Wait text="Loading recipe…" />
  if (!found || found.item.recipe.deletedAt) return <div className="empty"><h1>Recipe not found</h1><a className="btn" href="#recipes">Go to recipes</a></div>
  return <ScaleForm key={found.item.version.id} item={found.item} saved={found.saved} />
}

function ScaleForm({ item, saved }: { item: LibraryItem; saved: ScaleState | null }) {
  const { recipe, version: { id: versionId, content } } = item
  const units = useUnits()
  const jars = useLive(() => starters.list(), [])
  const [state, setState] = useState(saved ?? originalScale(content))
  const [stuck, setStuck] = useState(false)
  const [busy, setBusy] = useState(false)
  const base = readYield(content.yieldText)
  const rows = scaleIngredients(content, state)
  const before = shares(content.ingredients), after = shares(rows)
  const sweets = recipe.category === 'Sweets'
  const notes = scaleNotes(content, state, rows, sweets)
  const same = isOriginal(content, state)
  const unit = unitName(units), show = (grams: number) => formatWeight(grams, units)
  const change = (part: Partial<ScaleState>) => { setStuck(false); setState({ ...state, ...part }) }
  const reach = (total: number, pieces = state.pieces) => {
    const factor = factorForTotal(content, state, total)
    setStuck(factor === null)
    if (factor !== null) setState({ ...state, factor, pieces })
  }
  const explain = () => {
    if (stuck) { setStuck(false); notify('The locked amounts do not allow that size. Unlock something first.') }
  }
  const run = async (work: () => Promise<unknown>) => { setBusy(true); await attempt(work); setBusy(false) }
  const back = `recipe-${recipe.id}`
  const pieceLabel = writeYield(content.yieldText, 2).replace(/^2 /, '')
  const use = () => run(async () => {
    if (same) await recipes.clearScale(recipe.id)
    else await recipes.putScale(recipe.id, versionId, state)
    go(back)
    notify(same ? 'These are the original amounts.' : 'Amounts ready for this bake. The recipe has not changed.')
  })
  const save = () => run(async () => {
    const next = scaledContent(content, state)
    const { newVersion } = await recipes.save(recipe.id, next, { category: recipe.category, tags: recipe.tags }, `Scaled to ${next.yieldText}`)
    go(back)
    notify(newVersion ? `Saved as version ${newVersion}. Earlier versions kept.` : 'These are already the original amounts.')
  })

  return <>
    <a className="btn" href={`#${back}`}><Icon name="back" />Back</a>
    <h1 style={{ margin: '18px 0 8px' }}>Scale {content.title}</h1>
    <p className="soft">Recipe: {content.yieldText || '1 piece'}, {show(before.total)}. It does not change here.</p>
    <div className="sc">
      <section className="ctl panel" aria-label="Size">
        <div className="quick" role="group" aria-label="Quick sizes">{([[0.5, '½×'], [1, '1×'], [2, '2×'], [3, '3×']] as const).map(([factor, label]) =>
          <button key={factor} aria-pressed={Math.abs(state.factor - factor) < 1e-6} onClick={() => change({ factor, pieces: Math.max(1, Math.round(base.count * factor)) })}>{label}</button>)}</div>
        <div className="trio">
          <label><span className="cap">{pieceLabel}</span><NumberField label={`Number of ${pieceLabel}`} inputMode="numeric" value={String(state.pieces)} onDone={explain}
            onNumber={value => { const pieces = Math.round(value); if (pieces >= 1 && pieces <= 500) reach(after.total / state.pieces * pieces, pieces) }} /></label>
          <label>Each, {unit}<NumberField label="Weight of each" value={weightInput(after.total / state.pieces, units)} onDone={explain}
            onNumber={value => value > 0 && reach(toGrams(value, units) * state.pieces)} /></label>
          <label>Everything, {unit}<NumberField label="Weight of everything" value={weightInput(after.total, units)} onDone={explain}
            onNumber={value => value > 0 && reach(toGrams(value, units))} /></label>
        </div>
        <p className="small soft">Change any of these and the rest follows.</p>
        {!sweets && before.hydration !== null && content.ingredients.some(row => row.kind === 'water' && row.grams !== null) && <>
          <label>Target hydration, % (optional)<NumberField label="Target hydration" value={state.hydration === null ? '' : String(state.hydration)} placeholder={before.hydration.toFixed(1)}
            onClear={() => change({ hydration: null })} onNumber={value => { if (value >= 30 && value <= 130) change({ hydration: value }) }} /></label>
          <p className="small soft">Between 30 and 130%. Only the water changes to reach it.</p></>}
        {jars && jars.length > 0 && content.ingredients.some(row => row.kind === 'starter') && <><label>Starter to use<select value={state.starter?.id ?? ''} onChange={event => {
          const jar = jars.find(file => file.starter.id === event.target.value)?.starter
          change({ starter: jar ? { id: jar.id, hydration: Math.round(hydrationOf(jar.ratio) * 10) / 10 } : null })
        }}><option value="">As the recipe says, {usedStarterHydration(content)}%</option>{jars.map(({ starter }) => <option key={starter.id} value={starter.id}>{starter.name}, {hydrationOf(starter.ratio).toFixed(0)}%</option>)}</select></label>
          <p className="small soft">Its flour and water count in the hydration.</p></>}
        {units === 'metric' && <><label>Round weights to<select value={state.step} onChange={event => change({ step: Number(event.target.value) as RoundingStep })}>
          <option value={1}>1 g</option><option value={5}>5 g</option><option value={0.1}>0.1 g</option></select></label>
          <p className="small soft">Under 10 g, one decimal is always kept.</p></>}
      </section>
      <section>
        <div className="row between"><h2>Ingredients</h2><button className="btn" disabled={same && state.pieces === base.count} onClick={() => {
          const old = state
          setState(originalScale(content))
          notify('Back to the original amounts.', { label: 'Undo', run: () => setState(old) })
        }}>Reset</button></div>
        <p className="small soft" style={{ margin: '8px 0 4px' }}>Only have 320 g of flour? Type it and everything else follows. Lock an ingredient to keep its weight fixed.</p>
        <div>{rows.map((row, index) => <div className="r" key={row.id}>
          <div><strong>{row.name}</strong><br /><span className="small soft">{row.grams === null ? 'Not scaled' : [
            after.flour > 0 && `${bakersPercent(row.grams, after.flour)!.toFixed(1)}%`, `was ${row.conversion === 'approximate' ? '~' : ''}${show(row.originalGrams!)}`,
            row.kind === 'egg' && `about ${Math.round(row.grams / EGG_GRAMS * 10) / 10} eggs`, row.setByHydration ? 'set by hydration' : row.locked && 'locked',
          ].filter(Boolean).join(', ')}</span></div>
          {row.grams === null ? <span className="small needed">As needed</span> : <>
            <NumberField label={`${row.name}, ${unit}`} value={weightInput(row.grams, units)} disabled={row.setByHydration} onNumber={value => {
              if (!(value > 0)) return
              const grams = toGrams(value, units)
              change(row.locked ? { locks: { ...state.locks, [row.id]: grams } } : { factor: grams / content.ingredients[index]!.grams! })
            }} />
            {row.setByHydration ? <span /> : <button className="lk" aria-pressed={row.locked} aria-label={`Lock ${row.name}`} onClick={() => {
              const { [row.id]: _removed, ...others } = state.locks
              change({ locks: row.locked ? others : { ...state.locks, [row.id]: row.grams! } })
            }}><Icon name={row.locked ? 'lock' : 'unlock'} /></button>}</>}
        </div>)}</div>
        <div className="cmp" role="status">
          <div><b>{after.approximate ? '~' : ''}{show(after.total)}</b><small>Everything, was {show(before.total)}</small></div>
          <div><b>{state.pieces} × {show(after.total / state.pieces)}</b><small>Was {base.count} × {show(before.total / base.count)}</small></div>
          {!sweets && after.hydration !== null && before.hydration !== null && <div><b>{after.estimated ? '~' : ''}{after.hydration.toFixed(1)}%</b><small>Hydration, was {before.hydration.toFixed(1)}%</small></div>}
          {after.starterFlour !== null && before.starterFlour !== null && <div><b>{after.starterFlour.toFixed(1)}%</b><small>Flour from the starter, was {before.starterFlour.toFixed(1)}%</small></div>}
        </div>
        <h2 style={{ marginTop: 26 }}>What changes</h2>
        <div className="panel warns" style={{ marginTop: 10 }}>{notes.length ? notes.map((note, index) => <div key={index}><b>{note.title}</b><span className="small">{note.detail}</span>
          {note.wholeEggs && <><br /><button className="btn small" style={{ marginTop: 8 }} onClick={() => change({ locks: { ...state.locks, [note.wholeEggs!.id]: note.wholeEggs!.count * EGG_GRAMS } })}>
            Lock at {note.wholeEggs.count} {note.wholeEggs.count === 1 ? 'egg' : 'eggs'}, {show(note.wholeEggs.count * EGG_GRAMS)}</button></>}</div>)
          : <div>{same ? 'Nothing yet. These are the original amounts.' : 'Only the size. The proportions are the same as in the recipe.'}</div>}</div>
        <div className="row" style={{ marginTop: 24 }}>
          <button className="btn main" disabled={busy} onClick={use}>Use for this bake</button>
          <button className="btn" disabled={busy || same} onClick={save}>Save as new version</button></div>
      </section>
    </div>
  </>
}
