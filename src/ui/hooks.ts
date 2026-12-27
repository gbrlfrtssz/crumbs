import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import type { Units } from '../domain/units'
import { db } from '../storage'

/** Reads from the local database and follows every later change. */
export function useLive<T>(read: () => Promise<T>, deps: readonly unknown[]): T | undefined {
  const [state, setState] = useState<{ value?: T; error?: unknown }>({})
  useEffect(() => {
    const subscription = liveQuery(read).subscribe({
      next: value => setState({ value }),
      error: error => setState({ error }),
    })
    return () => subscription.unsubscribe()
    // The caller lists what the query depends on.
  }, deps)
  if (state.error) throw state.error
  return state.value
}

export const useUnits = (): Units => useLive(async () => (await db.settings.get('local'))?.units ?? 'metric', []) ?? 'metric'

const current = () => location.hash.slice(1) || 'home'
export function useRoute() {
  const [route, setRoute] = useState(current)
  useEffect(() => {
    const follow = () => setRoute(current())
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])
  return route
}
export const go = (route: string) => { location.hash = route }
