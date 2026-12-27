import { CrumbsDatabase } from './database'
import { RecipeRepository } from './recipes'
import { RecoveryDatabase } from './recovery'

export const db = new CrumbsDatabase()
export const recovery = new RecoveryDatabase()
export const recipes = new RecipeRepository(db)
