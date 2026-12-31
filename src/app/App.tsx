import { Component, useEffect, useRef, type ReactNode } from 'react'
import { CompareVersions } from '../features/recipes/CompareVersions'
import { ProfilePage } from '../features/activity/ProfilePage'
import { AskPage } from '../features/ask/AskPage'
import { CompareBakes } from '../features/activity/CompareBakes'
import { Activity } from '../features/activity/Activity'
import { Home } from '../features/home/Home'
import { BakePage } from '../features/cooking/BakePage'
import { TimerCenter } from '../features/cooking/TimerCenter'
import { AddRecipe } from '../features/import/AddRecipe'
import { ImportReview } from '../features/import/ImportReview'
import { ImportText } from '../features/import/ImportText'
import { Notices } from '../features/notices/Notices'
import { useAnnouncer, useNotices } from '../features/notices/useNotices'
import { EquipmentForm, Kitchen } from '../features/kitchen/Kitchen'
import { Pantry, PantryForm } from '../features/kitchen/Pantry'
import { PlanDetail } from '../features/planner/PlanDetail'
import { PlanForm } from '../features/planner/PlanForm'
import { Planner } from '../features/planner/Planner'
import { RecipeDetail } from '../features/recipes/RecipeDetail'
import { RecipeEditor } from '../features/recipes/RecipeEditor'
import { RecipeList } from '../features/recipes/RecipeList'
import { ScaleRecipe } from '../features/scaling/ScaleRecipe'
import { SyncPage } from '../features/settings/SyncPage'
import { useAutoSync } from '../features/settings/useAutoSync'
import { Settings } from '../features/settings/Settings'
import { FeedForm } from '../features/starters/FeedForm'
import { StarterDetail } from '../features/starters/StarterDetail'
import { StarterForm } from '../features/starters/StarterForm'
import { Starters } from '../features/starters/Starters'
import { db, plans } from '../storage'
import { attempt, Feedback, messageOf } from '../ui/feedback'
import { useLive, useRoute } from '../ui/hooks'
import { Icon } from '../ui/Icon'

const NAV = [['home', 'Home'], ['recipes', 'Recipes'], ['starters', 'Starters'], ['planner', 'Planner'], ['activity', 'Activity']] as const

function screen(route: string): [section: string, view: ReactNode] {
  const [, action, id] = /^(recipe|edit|scale|bake|plan|new-plan|ingredient|equipment|ask|versions)-([0-9a-f-]{36})$/.exec(route) ?? []
  if (action === 'recipe') return ['recipes', <RecipeDetail key={id} id={id!} />]
  if (action === 'edit') return ['recipes', <RecipeEditor key={id} id={id!} />]
  if (action === 'bake') return ['recipes', <BakePage key={id} id={id!} />]
  if (action === 'plan') return ['planner', <PlanDetail key={id} id={id!} />]
  if (action === 'new-plan') return ['planner', <PlanForm key={id} recipeId={id!} />]
  if (action === 'ingredient') return ['recipes', <PantryForm key={id} id={id!} />]
  if (action === 'equipment') return ['recipes', <EquipmentForm key={id} id={id!} />]
  if (action === 'ask') return ['recipes', <AskPage key={id} id={id!} />]
  if (action === 'versions') return ['recipes', <CompareVersions key={id} id={id!} />]
  if (action === 'scale') return ['recipes', <ScaleRecipe key={id} id={id!} />]
  const [, starterAction, starterId, feedingId] = /^(starter|edit-starter|feed)-([0-9a-f-]{36})(?:-([0-9a-f-]{36}))?$/.exec(route) ?? []
  if (starterAction === 'starter') return ['starters', <StarterDetail key={starterId} id={starterId!} />]
  if (starterAction === 'edit-starter') return ['starters', <StarterForm key={starterId} id={starterId!} />]
  if (starterAction === 'feed') return ['starters', <FeedForm key={route} id={starterId!} correcting={feedingId ?? null} />]
  const trial = /^try-([0-9a-f-]{36})-([0-9a-f-]{36})$/.exec(route)
  if (trial) return ['recipes', <RecipeEditor key={route} id={trial[1]!} basedOn={trial[2]!} />]
  const pair = /^compare-([0-9a-f-]{36})-([0-9a-f-]{36})$/.exec(route)
  if (pair) return ['activity', <CompareBakes key={route} a={pair[1]!} b={pair[2]!} />]
  switch (route) {
    case 'new-starter': return ['starters', <StarterForm key="new" id={null} />]
    case 'new-recipe': return ['recipes', <RecipeEditor key="new" id={null} />]
    case 'add-recipe': return ['recipes', <AddRecipe />]
    case 'import-text': return ['recipes', <ImportText key="text" way="text" />]
    case 'import-photo': return ['recipes', <ImportText key="photo" way="photo" />]
    case 'import-ai': return ['recipes', <ImportText key="ai" way="ai" />]
    case 'import-pdf': return ['recipes', <ImportText key="pdf" way="pdf" />]
    case 'import-review': return ['recipes', <ImportReview />]
    case 'ingredients': return ['recipes', <Pantry />]
    case 'new-ingredient': return ['recipes', <PantryForm key="new" id={null} />]
    case 'kitchen': return ['recipes', <Kitchen />]
    case 'new-equipment': return ['recipes', <EquipmentForm key="new" id={null} />]
    case 'recipes': return ['recipes', <RecipeList />]
    case 'starters': return ['starters', <Starters />]
    case 'new-plan': return ['planner', <PlanForm key="new" recipeId={null} />]
    case 'planner': return ['planner', <Planner />]
    case 'profile': return ['activity', <ProfilePage />]
    case 'activity': return ['activity', <Activity />]
    case 'sync': return ['about', <SyncPage />]
    case 'about': return ['about', <Settings />]
    default: return ['home', <Home />]
  }
}

class ScreenGuard extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown }
  static getDerivedStateFromError(error: unknown) { return { error } }
  render() {
    return this.state.error ? <div className="empty"><h1>This screen could not open</h1><p>{messageOf(this.state.error)}</p>
      <button className="btn" onClick={() => location.reload()}>Reload Crumbs</button></div> : this.props.children
  }
}

export function App() {
  const route = useRoute()
  const settings = useLive(async () => (await db.settings.get('local')) ?? null, [])
  const main = useRef<HTMLElement>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [route])
  // A new feeding, a marked peak or a new plan moves the estimates of open plans.
  const signs = useLive(async () => (await Promise.all([db.feedings.count(), db.observations.count(), db.plans.count()])).join(), [])
  useEffect(() => { if (signs) void attempt(() => plans.refresh()) }, [signs])
  const { shown, now } = useNotices()
  useAnnouncer(shown, now)
  useAutoSync()
  const [section, view] = route === 'notices' ? ['notices', <Notices shown={shown} />] : screen(route)
  const bell = shown.length ? `Notices, ${shown.length} new` : 'Notices'
  const slim = settings?.sidebarCollapsed ?? false
  return <>
    <a className="skip btn" href="#main" onClick={event => { event.preventDefault(); main.current?.focus() }}>Skip to content</a>
    <div className={slim ? 'shell slim' : 'shell'}>
      <div className="phonebar"><a className="name" href="#home" onClick={() => scrollTo(0, 0)}>Crumbs</a><span className="row" style={{ gap: 16 }}><a href="#notices" aria-label={bell}><Icon name="bell" />{shown.length > 0 && <b className="count">{shown.length}</b>}</a><a href="#about">Settings, v{__APP_VERSION__}</a></span></div>
      <nav aria-label="Main">
        <a className="brand" href="#home" aria-label="Crumbs" onClick={() => scrollTo(0, 0)}><svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><path d="M3 19C3 10 9 6 16 6s13 4 13 13c0 5-6 7-13 7S3 24 3 19z" fill="#f6cf65" /><path d="M9 19c3-6 8-8 14-8M14 22c2-4 5-6 10-6" fill="none" stroke="#5a1a2b" strokeWidth="2.4" strokeLinecap="round" /></svg><span>Crumbs</span></a>
        {NAV.map(([key, label]) => <a key={key} href={`#${key}`} aria-label={label} aria-current={section === key ? 'page' : undefined}><Icon name={key} /><span>{label}</span></a>)}
        <div className="foot">
          <a href="#notices" aria-label={bell} aria-current={section === 'notices' ? 'page' : undefined}><Icon name="bell" /><span>Notices</span>{shown.length > 0 && <b className="count">{shown.length}</b>}</a>
          <a href="#about" aria-label="Settings" aria-current={section === 'about' ? 'page' : undefined}><Icon name="about" /><span>Settings</span></a>
          <button className="fold" aria-label={slim ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => db.settings.update('local', { sidebarCollapsed: !slim })}><Icon name="fold" /><span>Collapse</span></button>
          <div className="ver">v{__APP_VERSION__}</div>
        </div>
      </nav>
      <main ref={main} tabIndex={-1} style={{ outline: 0 }}><TimerCenter route={route} /><ScreenGuard key={route}>{view}</ScreenGuard></main>
    </div>
    <Feedback />
  </>
}
