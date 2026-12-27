import Dexie, { type EntityTable } from 'dexie'
import {
  newId, nowIso, type AuditEntry, type Media, type Recipe, type RecipeDraft, type RecipeVersion, type Settings,
} from '../models/recipe'

export const SCHEMA_VERSION = 1

/** Only a restore the user confirmed may replace stored versions. */
const replacing = new WeakSet<CrumbsDatabase>()

export class CrumbsDatabase extends Dexie {
  recipes!: EntityTable<Recipe, 'id'>
  recipeVersions!: EntityTable<RecipeVersion, 'id'>
  media!: EntityTable<Media, 'id'>
  auditLog!: EntityTable<AuditEntry, 'id'>
  drafts!: EntityTable<RecipeDraft, 'id'>
  settings!: EntityTable<Settings, 'id'>

  constructor(name = 'crumbs') {
    super(name)
    this.version(SCHEMA_VERSION).stores({
      recipes: 'id, updatedAt',
      recipeVersions: 'id, recipeId, &[recipeId+number]',
      media: 'id',
      auditLog: 'id, at, entityId',
      drafts: 'id',
      settings: 'id',
      // Reserved by the approved data model. Empty until their blocks are built.
      importSources: 'id, recipeId',
      starters: 'id, updatedAt',
      feedings: 'id, starterId, at',
      observations: 'id, subjectId, at',
      bakes: 'id, recipeId, startedAt',
      timers: 'id, bakeId',
    })
    // The rule that protects the original lives in the storage layer, not on a screen.
    this.recipeVersions.hook('updating', () => {
      throw new Error('Recipe versions are immutable. Save a new version instead.')
    })
    this.recipeVersions.hook('deleting', () => {
      if (!replacing.has(this)) throw new Error('Recipe versions cannot be deleted.')
    })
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
