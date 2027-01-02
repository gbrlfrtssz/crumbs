import { growth, starterStatus } from '../../domain/starters'
import { starters } from '../../storage'
import { attempt, notify } from '../../ui/feedback'
import { useLive } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { Jar } from '../../ui/Jar'
import { useNow } from '../../ui/time'
import { StarterStatusLine } from './StarterStatusLine'
import { Wait } from '../../ui/Wait'

export function Starters() {
  const files = useLive(() => starters.list(), [])
  const deleted = useLive(() => starters.list({ deleted: true }), [])
  const now = useNow()
  if (!files || !deleted) return <Wait title="Starters" text="Loading starters…" />
  return <>
    <div className="row between"><h1>Starters</h1><a className="btn main" href="#new-starter"><Icon name="plus" />New starter</a></div>
    {files.length ? <div className="grid">{files.map(({ starter, feedings, observations }) => {
      const status = starterStatus(starter, feedings, observations, now)
      return <a className="rc" key={starter.id} href={`#starter-${starter.id}`}>
        <div className="pic"><Jar percent={status.feed ? growth(status.feed, observations).at(-1)?.percent ?? null : null} cold={Boolean(starter.fridgeSince)} /></div>
        <div className="txt"><h3>{starter.name}</h3><StarterStatusLine status={status} now={now} /></div></a>
    })}</div> : <div className="empty"><h2>No starters yet</h2><p className="soft">Add yours to track feedings, growth and the next peak.</p><a className="btn main" href="#new-starter"><Icon name="plus" />New starter</a></div>}
    {deleted.length > 0 && <details className="panel" style={{ marginTop: 28 }}><summary>Deleted starters ({deleted.length})</summary><div className="vers">{deleted.map(({ starter }) => <div key={starter.id}>
      <strong>{starter.name}</strong><button className="btn" aria-label={`Restore ${starter.name}`} onClick={() => attempt(async () => { await starters.setDeleted(starter.id, false); notify('Starter restored.') })}>Restore</button></div>)}</div></details>}
  </>
}
