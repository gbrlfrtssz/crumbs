import Dexie, { type EntityTable, type Table } from 'dexie'
import type { ImportDraft } from '../domain/importReview'
import type { NoticeState } from '../domain/notices'
import type { ScaleState } from '../domain/scaling'
import {
  newId, nowIso, type AuditEntry, type ImportSource, type Media, type Recipe, type RecipeDraft, type RecipeVersion, type Settings,
} from '../models/recipe'
import type { Plan } from '../models/plan'
import type { Equipment, PantryItem } from '../models/kitchen'
import type { Bake, Timer } from '../models/bake'
import type { SyncRow } from './sync'
import type { Feeding, Observation, Starter } from '../models/starter'

export const SCHEMA_VERSION = 2

/** Amounts kept for the next bake. Temporary, so it lives with the drafts. */
export interface SavedScale { id: `scale:${string}`; versionId: string; state: ScaleState }

/** Only a restore the user confirmed, or a sync, may replace stored versions. */
const replacing = new WeakSet<CrumbsDatabase>()

export class CrumbsDatabase extends Dexie {
  recipes!: EntityTable<Recipe, 'id'>
  recipeVersions!: EntityTable<RecipeVersion, 'id'>
  media!: EntityTable<Media, 'id'>
  auditLog!: EntityTable<AuditEntry, 'id'>
  importSources!: EntityTable<ImportSource, 'id'>
  starters!: EntityTable<Starter, 'id'>
  feedings!: EntityTable<Feeding, 'id'>
  observations!: EntityTable<Observation, 'id'>
  bakes!: EntityTable<Bake, 'id'>
  timers!: EntityTable<Timer, 'id'>
  plans!: Table<Plan, string>
  pantry!: Table<PantryItem, string>
  equipment!: Table<Equipment, string>
  notices!: Table<NoticeState, string>
  sync!: Table<SyncRow, string>
  drafts!: Table<RecipeDraft | ImportDraft | SavedScale, string>
  settings!: EntityTable<Settings, 'id'>

  constructor(name = 'crumbs') {
    super(name)
    this.version(1).stores({
      recipes: 'id, updatedAt',
      recipeVersions: 'id, recipeId, &[recipeId+number]',
      media: 'id',
      auditLog: 'id, at, entityId',
      drafts: 'id',
      settings: 'id',
      importSources: 'id, recipeId',
      starters: 'id, updatedAt',
      feedings: 'id, starterId, at',
      observations: 'id, subjectId, at',
      bakes: 'id, recipeId, startedAt',
      timers: 'id, bakeId',
    })
    // 0.6.0. New tables only: Dexie keeps every existing record as it is.
    this.version(2).stores({
      plans: 'id, recipeId, doughAt',
      pantry: 'id, kind',
      equipment: 'id, type',
      notices: 'id',
      sync: 'id',
    })
    // The rules that protect history live in the storage layer, not on a screen.
    const permanent: [Table, string][] = [
      [this.recipeVersions, 'Recipe versions'], [this.importSources, 'Import sources'], [this.feedings, 'Feedings'], [this.observations, 'Observations'],
    ]
    for (const [table, label] of permanent) {
      table.hook('updating', () => { if (!replacing.has(this)) throw new Error(`${label} are immutable. Save a new record instead.`) })
      table.hook('deleting', () => { if (!replacing.has(this)) throw new Error(`${label} cannot be deleted.`) })
    }
  }
}

export async function whileReplacing<T>(db: CrumbsDatabase, work: () => PromiseLike<T>) {
  replacing.add(db)
  try {
    return await work()
  } finally {
    replacing.delete(db)
  }
}

export const audit = (action: string, entityId: string, reason: string, actor: AuditEntry['actor'] = 'user'): AuditEntry =>
  ({ id: newId(), at: nowIso(), actor, action, entityId, reason })

export const defaultSettings = (appVersion: string): Settings => ({
  id: 'local', deviceId: newId(), appVersion, units: 'metric', sidebarCollapsed: false, lastBackupAt: null, createdAt: nowIso(),
})

export async function requireSettings(db: CrumbsDatabase) {
  const settings = await db.settings.get('local')
  if (!settings) throw new Error('Crumbs settings are missing. Close and reopen the app.')
  return settings
}
