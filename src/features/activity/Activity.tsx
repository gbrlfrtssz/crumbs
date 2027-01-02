import { useState } from 'react'
import { currentFeedings } from '../../domain/starters'
import { bakes, recipes, starters } from '../../storage'
import { go, useLive } from '../../ui/hooks'
import { formatWhen, useNow } from '../../ui/time'
import { Wait } from '../../ui/Wait'

interface Entry { kind: 'bake' | 'starter' | 'recipe'; id: string; at: string; title: string; text: string; href: string }
const EVENTS: Record<string, string> = { check: 'Checked', peak: 'Marked the peak of', falling: 'Saw the fall of', 'fridge-in': 'Put in the fridge:', 'fridge-out': 'Took out of the fridge:' }

export function Activity() {
  const now = useNow()
  const [tab, setTab] = useState<'all' | Entry['kind']>('all')
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const entries = useLive(async (): Promise<Entry[]> => {
    const [library, jars, baked] = await Promise.all([recipes.list(), starters.list(), bakes.list()])
    return [
      ...library.map(({ recipe, version }) => ({ kind: 'recipe' as const, id: recipe.id, at: recipe.createdAt, title: `Added ${version.content.title}`, text: 'Recipe', href: `recipe-${recipe.id}` })),
      ...baked.map(bake => ({ kind: 'bake' as const, id: bake.id, at: bake.finishedAt ?? bake.startedAt, title: `${{ active: 'Baking', finished: 'Baked', stopped: 'Stopped baking' }[bake.status]} ${bake.content.title}`,
        text: [bake.rating && `${bake.rating} of 5`, (bake.review?.change ? `To change: ${bake.review.change}` : bake.result).slice(0, 120)].filter(Boolean).join(', '), href: `bake-${bake.id}` })),
      ...jars.flatMap(({ starter, feedings, observations }) => [
        ...currentFeedings(feedings).map(feed => ({ kind: 'starter' as const, id: feed.id, at: feed.at, title: `Fed ${starter.name}`, text: `${feed.starterGrams} g starter, ${feed.flourGrams} g flour, ${feed.waterGrams} g water`, href: `starter-${starter.id}` })),
        ...observations.map(item => ({ kind: 'starter' as const, id: item.id, at: item.at, title: `${EVENTS[item.kind] ?? 'Checked'} ${starter.name}`, text: item.note, href: `starter-${starter.id}` })),
      ]),
    ].sort((a, b) => b.at.localeCompare(a.at))
  }, [])
  if (!entries) return <Wait title="Activity" text="Loading activity…" />
  const kinds = { all: 'All', bake: 'Bakes', starter: 'Starters', recipe: 'Recipes' } as const
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = entries.filter(entry => (tab === 'all' || entry.kind === tab) && words.every(word => `${entry.title} ${entry.text}`.toLowerCase().includes(word)))
  return <><div className="row between"><h1>Activity</h1><a className="btn" href="#profile">Baking profile</a></div>
    {entries.length > 0 && <><div className="chips">{(Object.keys(kinds) as (keyof typeof kinds)[]).map(key => <button key={key} aria-pressed={tab === key} onClick={() => { setTab(key); setPicked([]) }}>{kinds[key]}</button>)}</div>
      <div style={{ marginTop: 14 }}><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name or note" aria-label="Search activity" /></div></>}
    {tab === 'bake' && shown.length > 1 && <div className="row" style={{ marginTop: 14 }}><button className="btn" disabled={picked.length !== 2} onClick={() => go(`compare-${picked[0]}-${picked[1]}`)}>Compare two bakes</button><span className="small soft">{picked.length ? `${picked.length} chosen` : 'Tick two to compare them.'}</span></div>}
    {shown.length ? <div className="vers" style={{ marginTop: 20 }}>{shown.slice(0, 100).map(entry => <div key={entry.id}>
      <span className="row" style={{ flexWrap: 'nowrap' }}>{tab === 'bake' && <label className="hyd check"><input type="checkbox" checked={picked.includes(entry.id)} aria-label={`Compare ${entry.title}, ${formatWhen(Date.parse(entry.at), now)}`} onChange={event => setPicked(event.target.checked ? [...picked, entry.id].slice(-2) : picked.filter(id => id !== entry.id))} /></label>}
        <span><strong>{entry.title}</strong><br /><span className="small soft">{formatWhen(Date.parse(entry.at), now)}{entry.text && `, ${entry.text}`}</span></span></span><a className="btn" href={`#${entry.href}`} aria-label={`Open: ${entry.title}`}>Open</a></div>)}
      {shown.length > 100 && <p className="small soft">Showing the latest 100 of {shown.length}.</p>}</div> : <div className="empty"><h2>{entries.length ? 'Nothing matches' : 'Nothing here yet'}</h2>{!entries.length && <p className="soft">Recipes, feedings and bakes appear as you add them.</p>}</div>}</>
}
