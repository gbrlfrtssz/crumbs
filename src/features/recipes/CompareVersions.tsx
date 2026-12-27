import { useState } from 'react'
import { compareIngredients, compareSteps, versionFacts, versionResults } from '../../domain/versions'
import { formatWeight } from '../../domain/units'
import type { Ingredient } from '../../models/recipe'
import { bakes, recipes } from '../../storage'
import { useLive, useUnits } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'

export function CompareVersions({ id }: { id: string }) {
  const found = useLive(() => recipes.get(id), [id])
  const history = useLive(() => bakes.list(id), [id])
  const units = useUnits()
  const [pair, setPair] = useState<[string, string] | null>(null)
  if (found === undefined || !history) return <p className="soft" role="status">Loading…</p>
  if (!found || found.versions.length < 2) return <div className="empty"><h1>Nothing to compare yet</h1><a className="btn" href={found ? `#recipe-${id}` : '#recipes'}>Back</a></div>
  const { versions, recipe } = found, newest = versions.at(-1)!
  // By default: the newest version against the one it came from.
  const [one, two] = pair ?? [newest.basedOn ?? versions.at(-2)!.id, newest.id]
  const a = versions.find(item => item.id === one)!, b = versions.find(item => item.id === two)!
  const label = (item: typeof a) => `${item.number === 1 ? 'Original' : `Version ${item.number}`}${item.id === recipe.currentVersionId ? ', current' : item.experiment ? ', experiment' : ''}`
  const pick = (value: string, set: (id: string) => void, name: string) => <label>{name}<select value={value} onChange={event => set(event.target.value)}>{versions.map(item => <option key={item.id} value={item.id}>{label(item)}</option>)}</select></label>
  const weight = (item: Ingredient | null) => item === null ? 'Not used' : item.grams === null ? 'As needed' : formatWeight(item.grams, units)
  const facts = versionFacts(a.content).map(([name, value], index) => [name, value, versionFacts(b.content)[index]![1]] as const)
  const results = [a, b].map(item => versionResults(item.id, history))
  const steps = compareSteps(a.content.steps.map(step => step.text), b.content.steps.map(step => step.text))
  const head = <thead><tr><th /><th>{label(a)}</th><th>{label(b)}</th></tr></thead>
  return <>
    <a className="btn" href={`#recipe-${id}`}><Icon name="back" />Recipe</a><h1 style={{ margin: '16px 0 14px' }}>Compare versions</h1>
    <div className="cols" style={{ maxWidth: 620 }}>{pick(one, value => setPair([value, two]), 'First version')}{pick(two, value => setPair([one, value]), 'Second version')}</div>
    <p className="small soft" style={{ marginTop: 12 }}>Differences are highlighted.{b.note && ` Note on version ${b.number}: ${b.note}`}</p>
    <div className="stackgap" style={{ maxWidth: 900, marginTop: 20 }}>
      <section><h2>Results</h2><table className="wide">{head}<tbody><tr><td><strong>Finished bakes</strong></td>{results.map((item, index) => <td key={index}>{item.bakes}</td>)}</tr>
        <tr><td><strong>Average rating</strong></td>{results.map((item, index) => <td key={index}>{item.average === null ? 'Not rated' : `${item.average.toFixed(1)} of 5, from ${item.rated}`}</td>)}</tr></tbody></table>
        {results.some(item => item.rated < 3) && <p className="small soft" style={{ marginTop: 8 }}>With fewer than three rated bakes on each side, the difference says little.</p>}</section>
      <section><h2>Summary</h2><table className="wide">{head}<tbody>{facts.map(([name, x, y]) => <tr key={name} className={x !== y ? 'diff' : ''}><td><strong>{name}</strong></td><td>{x}</td><td>{y}</td></tr>)}</tbody></table></section>
      <section><h2>Ingredients</h2><table className="wide">{head}<tbody>{compareIngredients(a.content.ingredients, b.content.ingredients).map((row, index) => <tr key={index} className={row.changed ? 'diff' : ''}><td><strong>{row.name}</strong>{row.before && <><br /><span className="small soft">Was: {row.before}</span></>}</td><td>{weight(row.a)}</td><td>{weight(row.b)}</td></tr>)}</tbody></table></section>
      <section><h2>Method</h2><table className="wide"><thead><tr><th>{label(a)}</th><th>{label(b)}</th></tr></thead><tbody>{steps.map((row, index) => <tr key={index} className={row.changed ? 'diff' : ''}><td>{row.a ?? <span className="soft">Not there</span>}</td><td>{row.b ?? <span className="soft">Not there</span>}</td></tr>)}</tbody></table></section>
    </div>
  </>
}
