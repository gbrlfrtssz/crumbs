import type { Category } from '../models/recipe'
import { Illustration } from './RecipeImage'

export const ComingSoon = ({ title, text, category, points }: { title: string; text: string; category: Category; points: string[] }) =>
  <div className="soon"><h1>{title}</h1><Illustration category={category} /><p>{text}</p>
    <ul style={{ margin: 0, paddingLeft: 20 }}>{points.map(point => <li key={point}>{point}</li>)}</ul></div>
