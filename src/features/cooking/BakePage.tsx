import { bakes } from '../../storage'
import { useLive } from '../../ui/hooks'
import { BakeResult } from './BakeResult'
import { CookingMode } from './CookingMode'

export function BakePage({ id }: { id: string }) {
  const found = useLive(() => bakes.get(id), [id])
  if (found === undefined) return <p className="soft" role="status">Loading…</p>
  if (!found) return <div className="empty"><h1>Bake not found</h1><p className="soft">It may be on another device.</p><a className="btn" href="#recipes">Go to recipes</a></div>
  return found.bake.status === 'active' ? <CookingMode {...found} /> : <BakeResult {...found} />
}
