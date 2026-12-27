import { currentFeedings } from '../../domain/starters'
import { bakes, recipes, starters } from '../../storage'
import { useLive } from '../../ui/hooks'
import { formatWhen, useNow } from '../../ui/time'

interface Entry { id: string; at: string; title: string; text: string; href: string }
const EVENTS: Record<string, string> = { check: 'Checked', peak: 'Marked the peak of', falling: 'Saw the fall of', 'fridge-in': 'Put in the fridge:', 'fridge-out': 'Took out of the fridge:' }

export function Activity() {
  const now = useNow()
  const entries = useLive(async (): Promise<Entry[]> => {
    const [library, jars, baked] = await Promise.all([recipes.list(), starters.list(), bakes.list()])
    return [
      ...library.map(({ recipe, version }) => ({ id: recipe.id, at: recipe.createdAt, title: `Added ${version.content.title}`, text: 'Recipe', href: `recipe-${recipe.id}` })),
      ...baked.map(bake => ({ id: bake.id, at: bake.finishedAt ?? bake.startedAt, title: `${{ active: 'Baking', finished: 'Baked', stopped: 'Stopped baking' }[bake.status]} ${bake.content.title}`,
        text: [bake.rating && `${bake.rating} of 5`, bake.result.slice(0, 120)].filter(Boolean).join(', '), href: `bake-${bake.id}` })),
      ...jars.flatMap(({ starter, feedings, observations }) => [
        ...currentFeedings(feedings).map(feed => ({ id: feed.id, at: feed.at, title: `Fed ${starter.name}`, text: `${feed.starterGrams} g starter, ${feed.flourGrams} g flour, ${feed.waterGrams} g water`, href: `starter-${starter.id}` })),
        ...observations.map(item => ({ id: item.id, at: item.at, title: `${EVENTS[item.kind] ?? 'Checked'} ${starter.name}`, text: item.note, href: `starter-${starter.id}` })),
      ]),
    ].sort((a, b) => b.at.localeCompare(a.at))
  }, [])
  if (!entries) return <p className="soft" role="status">Loading activity…</p>
  return <><h1>Activity</h1>{entries.length ? <div className="vers" style={{ marginTop: 20 }}>{entries.slice(0, 100).map(entry => <div key={entry.id}>
    <span><strong>{entry.title}</strong><br /><span className="small soft">{formatWhen(Date.parse(entry.at), now)}{entry.text && `, ${entry.text}`}</span></span><a className="btn" href={`#${entry.href}`} aria-label={`Open: ${entry.title}`}>Open</a></div>)}
    {entries.length > 100 && <p className="small soft">Showing the latest 100 of {entries.length}.</p>}</div> : <div className="empty"><h2>Nothing here yet</h2><p className="soft">Recipes, feedings and bakes appear as you add them.</p></div>}</>
}
