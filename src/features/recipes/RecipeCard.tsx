import { formatMinutes } from '../../domain/format'
import { doughHydration } from '../../domain/library'
import type { LibraryItem } from '../../models/recipe'
import { RecipeImage } from '../../ui/RecipeImage'

export function RecipeCard({ item }: { item: LibraryItem }) {
  const { recipe, version: { content } } = item
  const hydration = doughHydration(item)
  return <a className="rc" href={`#recipe-${recipe.id}`}>
    <div className="pic"><RecipeImage category={recipe.category} photoId={recipe.photoId} title={content.title} badge="illustration" /></div>
    <div className="txt">
      <div className="row between small soft"><span>{recipe.category}</span>{recipe.favourite && <span>Favourite</span>}</div>
      <h3>{content.title}</h3>
      <p className="small soft">
        {[content.totalMinutes && formatMinutes(content.totalMinutes), content.difficulty, hydration !== null && `${Math.round(hydration)}% hydration`]
          .filter(Boolean).join(', ')}
      </p>
    </div>
  </a>
}
