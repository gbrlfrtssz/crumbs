import { Fragment, useRef, useState } from 'react'
import { bakersPercent, summarise } from '../../domain/bakers'
import { formatDate, formatMinutes } from '../../domain/format'
import { learnStep } from '../../domain/learning'
import { nextTime } from '../../domain/history'
import { kitchenNotes } from '../../domain/kitchen'
import { scaledContent } from '../../domain/scaling'
import { formatWeight } from '../../domain/units'
import { preparePhoto } from '../../integrations/photo'
import { IMPORT_ORIGINS } from '../../models/recipe'
import { bakes, db, equipment, recipes } from '../../storage'
import { ask, attempt, notify } from '../../ui/feedback'
import { Findings } from '../../ui/Findings'
import { go, useLive, useUnits } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { formatWhen, useNow } from '../../ui/time'
import { RecipeImage } from '../../ui/RecipeImage'
import { Wait } from '../../ui/Wait'

export function RecipeDetail({ id }: { id: string }) {
  const found = useLive(() => recipes.get(id), [id])
  const units = useUnits()
  const history = useLive(() => bakes.list(id), [id])
  const learning = useLive(async () => (await db.settings.get('local'))?.learn !== false, [])
  const tools = useLive(() => equipment.list(), [])
  const now = useNow()
  const currentVersion = found?.version.id
  const scale = useLive(async () => currentVersion ? recipes.getScale(id, currentVersion) : null, [id, currentVersion])
  const [viewing, setViewing] = useState<string | null>(null)
  const source = useLive(async () => (await recipes.source(id)) ?? null, [id])
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  if (found === undefined) return <Wait text="Loading recipe…" />
  if (!found || found.recipe.deletedAt) return <div className="empty">
    <h1>Recipe not found</h1><p className="soft">{found ? 'It is in Recently deleted, where you can restore it.' : 'It may be on another device.'}</p>
    <a className="btn" href="#recipes">Go to recipes</a></div>

  const { recipe, versions } = found
  const version = versions.find(item => item.id === viewing) ?? found.version
  // Chosen amounts only show on the version they were made for.
  const active = version.id === found.version.id ? scale : null
  const content = active ? scaledContent(version.content, active) : version.content
  const dough = summarise(content.ingredients)
  const sweets = recipe.category === 'Sweets'
  const view = (versionId: string | null) => { setViewing(versionId); scrollTo(0, 0) }

  const notes = kitchenNotes(content, tools ?? [])
  const learned = new Map(learning && history ? content.steps.flatMap(step => { const hit = learnStep(step.text, id, history); return hit ? [[step.id, hit] as const] : [] }) : [])
  const wish = nextTime(history ?? [])
  const running = history?.find(bake => bake.status === 'active')
  const startBake = async () => {
    setBusy(true)
    const bakeId = await attempt(() => bakes.start({ recipeId: id, versionId: version.id, category: recipe.category, content, scaled: Boolean(active), starterId: active?.starter?.id ?? null }))
    setBusy(false)
    if (bakeId) go(`bake-${bakeId}`)
  }
  const remove = () => attempt(async () => {
    await recipes.setDeleted(id, true)
    go('recipes')
    notify('Recipe deleted.', { label: 'Undo', run: async () => { await recipes.setDeleted(id, false); go(`recipe-${id}`) } })
  })
  const makeCurrent = async (versionId: string, number: number) => {
    if (!await ask(`Make ${number === 1 ? 'the original' : `version ${number}`} current?`,
      'No version is deleted. You can switch back at any time.', 'Make current')) return
    await attempt(async () => { await recipes.setCurrent(id, versionId); view(null); notify('Current version changed.') })
  }
  const addPhoto = async (file?: File) => {
    if (!file) return
    setBusy(true)
    await attempt(async () => { await recipes.setPhoto(id, await preparePhoto(file)); notify('Photo added.') })
    setBusy(false)
    if (input.current) input.current.value = ''
  }
  const removePhoto = () => attempt(async () => {
    const before = recipe.photoId
    await recipes.setPhoto(id, null)
    notify('Photo removed.', { label: 'Undo', run: () => recipes.setPhoto(id, before) })
  })

  const facts: [string, string][] = [
    [content.totalMinutes === null ? 'Not set' : formatMinutes(content.totalMinutes), 'Total time'],
    [content.ovenC === null ? 'Not set' : `${content.ovenC}°C`, 'Oven'],
    ...(sweets || dough.hydration === null ? [] : [[
      `${dough.estimated ? '~' : ''}${dough.hydration.toFixed(1)}%`, dough.estimated ? 'Hydration, estimated' : 'Hydration',
    ] as [string, string]]),
    [`${dough.approximate ? '~' : ''}${formatWeight(dough.total, units)}`, sweets ? 'Total weight' : 'Dough weight'],
    [content.yieldText || 'Not set', 'Makes'],
    [content.difficulty, 'Difficulty'],
  ]

  return <>
    <a className="btn" href="#recipes"><Icon name="back" />Recipes</a>
    {version.id !== recipe.currentVersionId && <div className="notice" style={{ margin: '14px 0 0' }}>
      <span>You are viewing version {version.number}. Version {found.version.number} is current.</span>
      <button className="btn" onClick={() => view(null)}>Back to current</button>
    </div>}
    <section className="top">
      <div className="pic"><RecipeImage category={recipe.category} photoId={recipe.photoId} title={content.title} badge="always" /></div>
      <div style={{ display: 'grid', gap: 14 }}>
        <div className="row"><span className="soft">{recipe.category}</span>{source?.origin === 'ai' && <span className="pill need">{IMPORT_ORIGINS.ai}</span>}</div>
        <h1>{content.title}</h1>
        {content.description && <p>{content.description}</p>}
        {recipe.tags.length > 0 && <div className="row">{recipe.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>}
        <div className="row">
          {running ? <a className="btn main" href={`#bake-${running.id}`}>Continue baking</a> : <button className="btn main" disabled={busy || !history} onClick={startBake}>Start baking</button>}
          <a className="btn" href={`#edit-${id}`}><Icon name="edit" />Edit</a>
          <a className="btn" href={`#scale-${id}`}><Icon name="scale" />Scale</a>
          <a className="btn" href={`#new-plan-${id}`}><Icon name="planner" />Plan</a>
          <a className="btn" href={`#ask-${id}`}><Icon name="spark" />Ask Crumbs</a>
          <button className="btn" data-fav aria-pressed={recipe.favourite} onClick={() => attempt(() => recipes.setFavourite(id, !recipe.favourite))}>
            <Icon name="star" />Favourite
          </button>
        </div>
        <div className="row">
          <input className="file" ref={input} id="photo" type="file" accept="image/*" disabled={busy} onChange={event => addPhoto(event.target.files?.[0])} />
          <label className="btn" style={{ display: 'inline-flex' }} htmlFor="photo">{busy ? 'Adding photo…' : recipe.photoId ? 'Replace photo' : 'Add photo'}</label>
          {recipe.photoId && <button className="btn" onClick={removePhoto}>Remove photo</button>}
          <button className="btn bad" onClick={remove}>Delete</button>
        </div>
      </div>
    </section>
    {active && <div className="notice"><span>Showing scaled amounts: <strong>{content.yieldText}, {formatWeight(dough.total, units)}</strong>. The recipe has not changed.</span>
      <span className="row"><a className="btn" href={`#scale-${id}`}>Change</a>
        <button className="btn" onClick={() => attempt(async () => { await recipes.clearScale(id); notify('Back to the original amounts.', { label: 'Undo', run: () => recipes.putScale(id, version.id, active) }) })}>Use original amounts</button></span></div>}
    {wish && !running && <div className="notice"><span>From your last bake: <strong>{wish.review!.change}</strong></span><a className="btn" href={`#bake-${wish.id}`}>See that bake</a></div>}
    <section className="facts" aria-label="Technical summary">{facts.map(([value, label]) => <div key={label}><b>{value}</b><small>{label}</small></div>)}</section>
    <div className="two">
      <section>
        <h2>Ingredients</h2>
        <table>
          <thead><tr><th>Ingredient</th><th>Weight</th>{dough.flour > 0 && <th>Baker’s %</th>}</tr></thead>
          <tbody>{content.ingredients.map((item, index) => <Fragment key={item.id}>
            {item.part && item.part !== content.ingredients[index - 1]?.part && <tr><td colSpan={3}><strong>{item.part}</strong></td></tr>}
            <tr>
            <td>{item.name}
              {item.kind === 'starter' && <><br /><span className="small soft">{item.starterHydration ?? 100}% hydration</span></>}
              {item.originalText && <><br /><span className="small soft">Original: {item.originalText}</span></>}
            </td>
            <td>{item.grams === null ? 'As needed' : `${item.conversion === 'approximate' ? '~' : ''}${formatWeight(item.grams, units)}`}</td>
            {dough.flour > 0 && <td>{item.grams !== null && `${bakersPercent(item.grams, dough.flour)!.toFixed(1)}%`}</td>}
          </tr></Fragment>)}</tbody>
        </table>
        {dough.flour > 0 && <p className="small soft" style={{ marginTop: 12 }}>
          Percentages use {formatWeight(dough.flour, units)} of total flour{dough.hasStarter && ', including the flour inside the starter'}.
          {dough.typicalWater && !sweets && ' Hydration counts the water in milk and eggs, using typical values.'}
          {dough.approximate && ' Weights marked ~ were converted from cups, spoons or counts.'}
        </p>}
      </section>
      <section><h2>Method</h2><ol className="steps">{content.steps.map(step => <li key={step.id}>{step.text}{learned.get(step.id) && <><br /><span className="small soft">You usually take about {formatMinutes(learned.get(step.id)!.minutes)}, estimated.</span></>}</li>)}</ol></section>
    </div>
    {notes.length > 0 && <section style={{ marginTop: 34 }}><h2 style={{ marginBottom: 12 }}>In your kitchen</h2><Findings items={notes} /></section>}
    {history && history.length > 0 && <section className="panel" style={{ marginTop: 34 }}><h2>Bakes</h2><div className="vers">{history.slice(0, 20).map(bake => <div key={bake.id}>
      <span><strong>{formatWhen(Date.parse(bake.startedAt), now)}</strong> <span className="tag">{bake.status === 'active' ? 'Baking now' : bake.status === 'stopped' ? 'Stopped' : bake.rating ? `${bake.rating} of 5` : 'Finished'}</span>
        <br /><span className="small soft">{[`Version ${versions.find(item => item.id === bake.versionId)?.number ?? '?'}`, bake.scaled && bake.content.yieldText, bake.result.slice(0, 120)].filter(Boolean).join(', ')}</span></span>
      <a className="btn" href={`#bake-${bake.id}`} aria-label={`Open bake of ${formatWhen(Date.parse(bake.startedAt), now)}`}>Open</a></div>)}</div></section>}
    <section className="panel" style={{ marginTop: 34 }}>
      <div className="row between"><h2>Versions</h2><span className="row"><a className="btn" href={`#try-${id}-${version.id}`}>Try a change</a>{versions.length > 1 && <a className="btn" href={`#versions-${id}`}>Compare</a>}</span></div>
      <p className="soft" style={{ marginTop: 6 }}>Every edit is saved as a new version. The original never changes. An experiment only becomes current when you say so.</p>
      <div className="vers">{[...versions].reverse().map(item => <div key={item.id}>
        <span><strong>{item.number === 1 ? 'Original' : `Version ${item.number}`}</strong>{item.id === recipe.currentVersionId ? <> <span className="tag">Current</span></> : item.experiment && <> <span className="pill about">Experiment</span></>}
          <br /><span className="small soft">{formatDate(item.createdAt)}{item.number > 1 && item.note && `, ${item.note}`}</span></span>
        <span className="row">
          {item.id === version.id ? <span className="small soft">Viewing</span>
            : <button className="btn" aria-label={`View version ${item.number}`} onClick={() => view(item.id)}>View</button>}
          {item.id !== recipe.currentVersionId && <button className="btn" aria-label={`${item.experiment ? 'Promote' : 'Make'} version ${item.number}${item.experiment ? ' to current' : ' current'}`}
            onClick={() => makeCurrent(item.id, item.number)}>{item.experiment ? 'Promote' : 'Make current'}</button>}
        </span>
      </div>)}</div>
    </section>
    {source && <details className="panel" style={{ marginTop: 18 }}><summary>Where it came from</summary>
      <p className="small soft" style={{ margin: '8px 0 12px' }}>{IMPORT_ORIGINS[source.origin]}, {formatDate(source.importedAt)}. Kept word for word.</p>
      <div className="verbatim">{source.text}</div>
      {source.warnings.length > 0 && <><h3 style={{ marginTop: 20 }}>Notes from the import</h3>
        <ul>{source.warnings.map((item, index) => <li key={index}><strong>{item.title}.</strong> {item.detail}</li>)}</ul></>}
    </details>}
  </>
}
