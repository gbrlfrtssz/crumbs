import { useState } from 'react'
import { filterLibrary, NO_FILTERS, type LibraryFilters } from '../../domain/library'
import { CATEGORIES } from '../../models/recipe'
import { recipes } from '../../storage'
import { attempt, notify } from '../../ui/feedback'
import { useLive } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { RecipeCard } from './RecipeCard'
import { Wait } from '../../ui/Wait'

const FIELDS = [
  ['time', 'Total time', [['', 'Any'], ['low', 'Up to 2 hours'], ['mid', '2 to 8 hours'], ['high', 'Over 8 hours']]],
  ['oven', 'Oven', [['', 'Any'], ['low', 'Under 200°C'], ['mid', '200 to 230°C'], ['high', 'Over 230°C']]],
  ['hydration', 'Hydration', [['', 'Any'], ['low', 'Under 60%'], ['mid', '60 to 70%'], ['high', 'Over 70%']]],
  ['difficulty', 'Difficulty', [['', 'Any'], ['Easy', 'Easy'], ['Medium', 'Medium'], ['Hard', 'Hard']]],
  ['sort', 'Sort by', [['recent', 'Newest'], ['name', 'Name']]],
] as const

// Kept while the app is open, so going back from a recipe returns to the same results.
let remembered: LibraryFilters = NO_FILTERS

export function RecipeList() {
  const [filters, setFilters] = useState(remembered)
  const [open, setOpen] = useState(false)
  const [trash, setTrash] = useState(false)
  const all = useLive(() => recipes.list(), [])
  const deleted = useLive(() => recipes.list({ deleted: true }), [])
  const change = (part: Partial<LibraryFilters>) => { remembered = { ...filters, ...part }; setFilters(remembered) }
  if (!all || !deleted) return <Wait title="Recipes" text="Loading recipes…" />
  const shown = filterLibrary(all, filters)
  const active = FIELDS.filter(([key]) => key !== 'sort' && filters[key]).length

  if (trash) return <>
    <h1>Recently deleted</h1>
    <p className="soft" style={{ margin: '12px 0 18px' }}>Recipes stay here, with every version, until you restore them.</p>
    <button className="btn" onClick={() => setTrash(false)}><Icon name="back" />Back to recipes</button>
    {deleted.length ? <div className="vers">{deleted.map(({ recipe, version }) => <div key={recipe.id}>
      <strong>{version.content.title}</strong>
      <button className="btn" aria-label={`Restore ${version.content.title}`} onClick={() => attempt(async () => {
        await recipes.setDeleted(recipe.id, false)
        notify('Recipe restored.')
      })}>Restore</button>
    </div>)}</div> : <div className="empty"><h2>Nothing deleted</h2></div>}
  </>

  return <>
    <div className="row between"><h1>Recipes</h1><a className="btn main" href="#add-recipe"><Icon name="plus" />New recipe</a></div>
    <div className="row" style={{ marginTop: 14 }}><a className="btn" href="#ingredients">Ingredients</a><a className="btn" href="#kitchen">Kitchen</a></div>
    <div className="find">
      <input type="search" value={filters.query} onChange={event => change({ query: event.target.value })}
        placeholder="Name or ingredient" aria-label="Search recipes" />
      <button className="btn" aria-expanded={open} aria-controls="filters" onClick={() => setOpen(!open)}>
        <Icon name="filter" />Filters{active ? ` (${active})` : ''}
      </button>
    </div>
    <div className="panel filters" id="filters" hidden={!open}>
      {FIELDS.map(([key, label, options]) => <label key={key}>{label}
        <select value={filters[key]} onChange={event => change({ [key]: event.target.value } as Partial<LibraryFilters>)}>
          {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </label>)}
    </div>
    <div className="chips">{(['All', ...CATEGORIES] as const).map(category =>
      <button key={category} aria-pressed={filters.category === category} onClick={() => change({ category })}>{category}</button>)}
    </div>
    <div className="row between small soft" style={{ marginTop: 14 }}>
      <span role="status">{shown.length} {shown.length === 1 ? 'recipe' : 'recipes'}</span>
      <button className="btn small" onClick={() => setTrash(true)}>Recently deleted ({deleted.length})</button>
    </div>
    {shown.length ? <div className="grid">{shown.map(item => <RecipeCard key={item.recipe.id} item={item} />)}</div>
      : all.length ? <div className="empty"><h2>No recipes match</h2><p className="soft">Try another word or clear the filters.</p>
        <button className="btn" onClick={() => change(NO_FILTERS)}>Clear filters</button></div>
      : <div className="empty"><h2>Your library is empty</h2><p className="soft">Add the recipe you bake most often to start.</p>
        <a className="btn main" href="#add-recipe"><Icon name="plus" />New recipe</a></div>}
  </>
}
