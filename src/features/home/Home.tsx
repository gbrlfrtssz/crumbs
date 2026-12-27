import { NoticeRow } from '../notices/Notices'
import { useNotices } from '../notices/useNotices'
import { bakes, db, plans, recipes, sync } from '../../storage'
import { useLive } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { Illustration, RecipeImage } from '../../ui/RecipeImage'
import { formatWhen, useNow } from '../../ui/time'
import { RecipeCard } from '../recipes/RecipeCard'

const WEEK = 7 * 24 * 60 * 60 * 1000

export function Home() {
  const all = useLive(() => recipes.list(), [])
  const settings = useLive(async () => (await db.settings.get('local')) ?? null, [])
  const { shown } = useNotices()
  const synced = useLive(async () => Boolean((await sync.config())?.lastAt), [])
  const running = useLive(async () => (await bakes.list()).filter(bake => bake.status === 'active'), [])
  const coming = useLive(async () => (await plans.list()).filter(plan => !plan.doneAt).sort((a, b) => a.doughAt.localeCompare(b.doughAt))[0] ?? null, [])
  const now = useNow()
  if (!all || !settings) return <p className="soft" role="status">Loading…</p>
  const sorted = [...all].sort((a, b) => b.recipe.createdAt.localeCompare(a.recipe.createdAt))
  const lead = sorted.find(item => item.recipe.favourite) ?? sorted[0]
  const last = settings.lastBackupAt
  const changed = all.some(item => !last || item.recipe.updatedAt > last)
  const remind = all.length > 0 && changed && (!last || Date.now() - Date.parse(last) > WEEK)
  return <>
    {running?.map(bake => <div className="notice" key={bake.id}><span>Baking now: <strong>{bake.content.title}</strong>, step {bake.current + 1} of {bake.steps.length}</span><a className="btn main" href={`#bake-${bake.id}`}>Continue</a></div>)}
    {coming && Date.parse(coming.doughAt) > now - 12 * 3_600_000 && <div className="notice"><span>Next plan: <strong>{coming.title}</strong>, start the dough {formatWhen(Date.parse(coming.doughAt), now)}</span><a className="btn" href={`#plan-${coming.id}`}>Open plan</a></div>}
    {shown.length > 0 && <div style={{ display: 'grid', gap: 12, marginBottom: 22 }}>{shown.slice(0, 3).map(notice => <NoticeRow key={notice.id} notice={notice} />)}{shown.length > 3 && <a className="btn" href="#notices">See all {shown.length} notices</a>}</div>}
    {remind && <div className="notice"><span>{last ? 'Your last backup file is over a week old.' : synced ? 'No backup file yet. Sync copies mistakes too, so save one now and then.' : 'Your recipes only exist on this device. Save a backup file.'}</span>
      <a className="btn" href="#about">Back up</a></div>}
    <section className="hero">
      <div><h1>What are we baking?</h1>
        {lead ? <><p>{lead.version.content.title} is {lead.recipe.favourite ? 'one of your favourites' : 'in your library'}. {lead.version.content.description}</p>
          <a className="btn" href={`#recipe-${lead.recipe.id}`}>Open recipe</a></>
          : <><p>Start with the recipe you bake most often. It stays on this device and works offline.</p>
            <a className="btn" href="#add-recipe">Add your first recipe</a></>}
      </div>
      {lead ? <RecipeImage category={lead.recipe.category} photoId={lead.recipe.photoId} title={lead.version.content.title} badge="none" /> : <Illustration category="Sourdough" />}
    </section>
    {all.length > 0 && <><div className="row between"><h2>Your recipes</h2><div className="row">
      <a className="btn" href="#recipes">See all {all.length}</a><a className="btn main" href="#add-recipe"><Icon name="plus" />New recipe</a></div></div>
      <div className="grid">{sorted.slice(0, 3).map(item => <RecipeCard key={item.recipe.id} item={item} />)}</div></>}
  </>
}
