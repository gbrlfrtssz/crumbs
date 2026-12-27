import { ASPECT_KEYS, ASPECTS, type BakeFacts } from '../../domain/history'
import { formatWeight } from '../../domain/units'
import { db } from '../../storage'
import { readFacts } from '../../storage/insight'
import { useLive, useUnits } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { formatSpan, formatWhen, useNow } from '../../ui/time'

export function CompareBakes({ a, b }: { a: string; b: string }) {
  const found = useLive(async () => { const all = await readFacts(db), versions = await db.recipeVersions.toArray()
    return { pair: [a, b].map(id => all.find(item => item.bake.id === id)), number: (id: string) => versions.find(item => item.id === id)?.number ?? '?' } }, [a, b])
  const now = useNow(), units = useUnits()
  if (!found) return <p className="soft" role="status">Loading…</p>
  const [one, two] = found.pair
  if (!one || !two) return <div className="empty"><h1>Bake not found</h1><a className="btn" href="#activity">Go to activity</a></div>
  const minutes = (value: number | null) => value === null ? '' : formatSpan(value * 60_000)
  const rows: [string, (item: BakeFacts) => string][] = [
    ['Started', item => formatWhen(Date.parse(item.bake.startedAt), now)], ['Recipe', item => item.bake.content.title], ['Version', item => String(found.number(item.bake.versionId))],
    ['Overall', item => item.bake.rating ? `${item.bake.rating} of 5` : ''], ...ASPECT_KEYS.map(key => [ASPECTS[key], (item: BakeFacts) => item.bake.review?.[key] ? `${item.bake.review[key]} of 5` : ''] as [string, (item: BakeFacts) => string]),
    ['Hydration', item => item.hydration === null ? '' : `${item.hydration.toFixed(1)}%`], ['Dough', item => formatWeight(item.doughGrams, units)],
    ['Rising, real', item => minutes(item.riseMinutes)], ['Rising, recipe', item => minutes(item.riseRecipe)], ['Dough temperature', item => item.doughC === null ? '' : `${item.doughC.toFixed(1)}°C`],
    ['Highest rise', item => item.highestRise === null ? '' : `${item.highestRise}%`], ['Total time', item => minutes(item.totalMinutes)], ['Flour', item => item.flours.join(', ')], ['Equipment', item => item.equipment.join(', ')],
    ['What worked', item => item.bake.review?.worked ?? ''], ['What did not', item => item.bake.review?.didnt ?? ''], ['To change', item => item.bake.review?.change ?? ''], ['Comments', item => item.bake.result],
  ]
  return <>
    <a className="btn" href="#activity"><Icon name="back" />Activity</a><h1 style={{ margin: '16px 0 8px' }}>Compare bakes</h1>
    <p className="soft">Differences are highlighted. Two bakes show what was different, not what caused the result.</p>
    <div className="tables"><table className="wide"><thead><tr><th /><th><a href={`#bake-${a}`} style={{ color: 'inherit' }}>First</a></th><th><a href={`#bake-${b}`} style={{ color: 'inherit' }}>Second</a></th></tr></thead>
      <tbody>{rows.map(([label, read]) => [label, read(one), read(two)] as const).filter(([, x, y]) => x || y).map(([label, x, y]) => <tr key={label} className={x !== y && label !== 'Started' ? 'diff' : ''}><td><strong>{label}</strong></td><td>{x || 'Not noted'}</td><td>{y || 'Not noted'}</td></tr>)}</tbody></table></div>
  </>
}
