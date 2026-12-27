import { BakeRepository } from './bakes'
import { CrumbsDatabase } from './database'
import { PlanRepository } from './plans'
import { RecipeRepository } from './recipes'
import { RecoveryDatabase } from './recovery'
import { StarterRepository } from './starters'

export const db = new CrumbsDatabase()
export const recovery = new RecoveryDatabase()
export const recipes = new RecipeRepository(db)
export const bakes = new BakeRepository(db)
export const plans = new PlanRepository(db)
export const starters = new StarterRepository(db)
