import { equipmentSchema, pantrySchema } from '../models/kitchen'
import { BakeRepository } from './bakes'
import { CrumbsDatabase } from './database'
import { NoticeRepository } from './notices'
import { PlanRepository } from './plans'
import { RecipeRepository } from './recipes'
import { RecordRepository } from './records'
import { RecoveryDatabase } from './recovery'
import { SyncRepository } from './sync'
import { StarterRepository } from './starters'

export const db = new CrumbsDatabase()
export const recovery = new RecoveryDatabase()
export const sync = new SyncRepository(db, recovery, __APP_VERSION__)
export const recipes = new RecipeRepository(db)
export const bakes = new BakeRepository(db)
export const notices = new NoticeRepository(db)
export const plans = new PlanRepository(db)
export const pantry = new RecordRepository(db, db.pantry, pantrySchema, 'ingredient')
export const equipment = new RecordRepository(db, db.equipment, equipmentSchema, 'equipment')
export const starters = new StarterRepository(db)
