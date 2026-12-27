import { bakeFacts } from '../domain/history'
import type { CrumbsDatabase } from './database'

/** Every bake with its numbers, newest first. */
export async function readFacts(db: CrumbsDatabase, recipeId?: string) {
  const [bakes, observations, pantry, tools] = await Promise.all([
    recipeId ? db.bakes.where('recipeId').equals(recipeId).toArray() : db.bakes.toArray(), db.observations.toArray(), db.pantry.toArray(), db.equipment.toArray(),
  ])
  return bakes.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).map(bake => bakeFacts(bake, observations, pantry, tools))
}
