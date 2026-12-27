import { liveQuery } from 'dexie'
import { useEffect } from 'react'
import { db, sync } from '../../storage'
import { notify } from '../../ui/feedback'

const AFTER_CHANGE = 15_000, AT_MOST_EVERY = 30_000
/** Syncs when Crumbs opens, comes back, gets a connection, or some seconds after a change. */
export function useAutoSync() {
  useEffect(() => {
    let timer = 0, last = 0, stopped = false
    const go = async () => {
      if (stopped || !navigator.onLine || document.visibilityState !== 'visible') return
      const config = await sync.config()
      if (!config?.auto || config.conflicts.length) return
      if (Date.now() - last < AT_MOST_EVERY) return later(AT_MOST_EVERY)
      last = Date.now()
      try { if (await sync.run() === 'conflicts') notify('Both devices changed the same thing. Choose in Settings, Sync.') } catch (error) { console.info('Sync will try again.', error) }
    }
    const later = (wait: number) => { clearTimeout(timer); timer = window.setTimeout(() => void go(), wait) }
    const now = () => void go()
    now()
    addEventListener('online', now)
    document.addEventListener('visibilitychange', now)
    // The audit log and the revisions change with every saved action.
    let first = true
    const changes = liveQuery(() => Promise.all([db.auditLog.count(), db.feedings.count(), db.observations.count(), db.bakes.orderBy('id').toArray().then(rows => rows.reduce((total, row) => total + row.revision, 0)), db.recipes.toArray().then(rows => rows.reduce((total, row) => total + row.revision, 0))])).subscribe({ next: () => { if (first) first = false; else later(AFTER_CHANGE) }, error: error => console.warn(error) })
    return () => { stopped = true; clearTimeout(timer); removeEventListener('online', now); document.removeEventListener('visibilitychange', now); changes.unsubscribe() }
  }, [])
}
