import { sameContent } from '../domain/draft'
import { IMPORT_DRAFT_ID, type ImportDraft } from '../domain/importReview'
import {
  contentSchema, importSourceSchema, newId, nowIso, recipeSchema, versionSchema,
  type ImportSource, type LibraryItem, type Media, type Recipe, type RecipeContent, type RecipeDraft, type RecipeMeta, type RecipeVersion,
} from '../models/recipe'
import type { ScaleState } from '../domain/scaling'
import { audit, requireSettings, type CrumbsDatabase, type SavedScale } from './database'

const OWNER = 'local'

/** The only way the app reads or writes recipes. */
export class RecipeRepository {
  constructor(private readonly db: CrumbsDatabase) {}

  async list({ deleted = false } = {}): Promise<LibraryItem[]> {
    const recipes = (await this.db.recipes.toArray()).filter(recipe => Boolean(recipe.deletedAt) === deleted)
    const versions = await this.db.recipeVersions.bulkGet(recipes.map(recipe => recipe.currentVersionId))
    return recipes.flatMap((recipe, index) => {
      const version = versions[index]
      return version ? [{ recipe, version }] : []
    })
  }

  async get(id: string): Promise<(LibraryItem & { versions: RecipeVersion[] }) | null> {
    const recipe = await this.db.recipes.get(id)
    if (!recipe) return null
    const versions = await this.db.recipeVersions.where('recipeId').equals(id).toArray()
    versions.sort((a, b) => a.number - b.number)
    const version = versions.find(item => item.id === recipe.currentVersionId)
    return version ? { recipe, version, versions } : null
  }

  /** With a source, the recipe and the text it came from are saved together or not at all. */
  async create(content: RecipeContent, meta: RecipeMeta, source?: Omit<ImportSource, 'id' | 'recipeId' | 'importedAt'>): Promise<string> {
    const { recipes, recipeVersions, importSources, auditLog, drafts, settings } = this.db
    return this.db.transaction('rw', [recipes, recipeVersions, importSources, auditLog, drafts, settings], async () => {
      const { deviceId } = await requireSettings(this.db)
      const at = nowIso(), id = newId(), versionId = newId()
      await recipeVersions.add(versionSchema.parse({
        id: versionId, recipeId: id, ownerId: OWNER, deviceId, number: 1, createdAt: at, note: 'Original',
        content: contentSchema.parse(content),
      }))
      await recipes.add(recipeSchema.parse({
        id, ownerId: OWNER, deviceId, revision: 1, createdAt: at, updatedAt: at, deletedAt: null, ...meta,
        favourite: false, photoId: null, originalVersionId: versionId, currentVersionId: versionId,
      }))
      if (source) await importSources.add(importSourceSchema.parse({ ...source, id: newId(), recipeId: id, importedAt: at }))
      await auditLog.add(audit(source ? 'recipe.imported' : 'recipe.created', id, content.title))
      await drafts.delete(source ? IMPORT_DRAFT_ID : 'new')
      return id
    })
  }

  /** Adds a version when the recipe itself changed. Category and tags alone do not create one. */
  async save(id: string, content: RecipeContent, meta: RecipeMeta, note = ''): Promise<{ newVersion: number | null }> {
    const { recipes, recipeVersions, auditLog, drafts, settings } = this.db
    return this.db.transaction('rw', [recipes, recipeVersions, auditLog, drafts, settings], async () => {
      const { deviceId } = await requireSettings(this.db)
      const found = await this.get(id)
      if (!found) throw new Error('This recipe no longer exists.')
      let currentVersionId = found.version.id
      let newVersion: number | null = null
      if (!sameContent(content, found.version.content)) {
        newVersion = Math.max(...found.versions.map(version => version.number)) + 1
        currentVersionId = newId()
        await recipeVersions.add(versionSchema.parse({
          id: currentVersionId, recipeId: id, ownerId: OWNER, deviceId, number: newVersion, createdAt: nowIso(), note,
          content: contentSchema.parse(content),
        }))
        await auditLog.add(audit('recipe.versionSaved', id, note || `Version ${newVersion}`))
      }
      await this.change(found.recipe, { ...meta, currentVersionId }, deviceId)
      await drafts.bulkDelete(newVersion ? [id, `scale:${id}`] : [id])
      return { newVersion }
    })
  }

  /** A copy to try something. The current version stays current. */
  async saveExperiment(id: string, basedOn: string, content: RecipeContent, note: string): Promise<number> {
    const { recipes, recipeVersions, auditLog, drafts, settings } = this.db
    return this.db.transaction('rw', [recipes, recipeVersions, auditLog, drafts, settings], async () => {
      const { deviceId } = await requireSettings(this.db), found = await this.get(id), base = found?.versions.find(version => version.id === basedOn)
      if (!found || !base) throw new Error('The version this experiment starts from no longer exists.')
      if (sameContent(content, base.content)) throw new Error('Nothing changed yet. An experiment needs at least one difference.')
      const number = Math.max(...found.versions.map(version => version.number)) + 1
      await recipeVersions.add(versionSchema.parse({ id: newId(), recipeId: id, ownerId: OWNER, deviceId, number, createdAt: nowIso(), note, content: contentSchema.parse(content), experiment: true, basedOn }))
      await this.change(found.recipe, {}, deviceId)
      await auditLog.add(audit('recipe.experimentSaved', id, note || `Version ${number}, from version ${base.number}`))
      await drafts.delete(`try:${id}`)
      return number
    })
  }

  setCurrent(id: string, versionId: string) {
    return this.patch(id, 'recipe.currentChanged', async () => {
      const version = await this.db.recipeVersions.get(versionId)
      if (version?.recipeId !== id) throw new Error('That version belongs to another recipe.')
      return { change: { currentVersionId: versionId }, reason: version.experiment ? `Experiment ${version.number} promoted by the user` : `Version ${version.number} chosen by the user` }
    })
  }

  setFavourite(id: string, favourite: boolean) {
    return this.patch(id, null, async () => ({ change: { favourite }, reason: '' }))
  }

  setDeleted(id: string, deleted: boolean) {
    return this.patch(id, deleted ? 'recipe.deleted' : 'recipe.restored', async () =>
      ({ change: { deletedAt: deleted ? nowIso() : null }, reason: 'Chosen by the user' }))
  }

  /** The replaced photo stays stored until clean-up finds nothing that uses it. */
  setPhoto(id: string, photo: Media | string | null) {
    return this.patch(id, 'recipe.photoChanged', async () => {
      if (photo && typeof photo === 'object') await this.db.media.add(photo)
      const photoId = photo && typeof photo === 'object' ? photo.id : photo
      return { change: { photoId }, reason: photoId ? 'Photo set by the user' : 'Photo removed by the user' }
    })
  }

  source(recipeId: string) { return this.db.importSources.where('recipeId').equals(recipeId).first() }

  async getDraft(id: string) { return (await this.db.drafts.get(id)) as RecipeDraft | undefined }
  async getImport() { return (await this.db.drafts.get(IMPORT_DRAFT_ID)) as ImportDraft | undefined }
  async putImport(draft: ImportDraft) { await this.db.drafts.put(draft) }
  /** The amounts chosen for the next bake. They only apply to the version they were made for. */
  async getScale(recipeId: string, versionId: string): Promise<ScaleState | null> {
    const saved = (await this.db.drafts.get(`scale:${recipeId}`)) as SavedScale | undefined
    return saved?.versionId === versionId ? saved.state : null
  }
  async putScale(recipeId: string, versionId: string, state: ScaleState) {
    const saved: SavedScale = { id: `scale:${recipeId}`, versionId, state }
    await this.db.drafts.put(saved)
  }
  clearScale(recipeId: string) { return this.db.drafts.delete(`scale:${recipeId}`) }
  async putDraft(draft: RecipeDraft) { await this.db.drafts.put({ ...draft, updatedAt: nowIso() }) }
  deleteDraft(id: string) { return this.db.drafts.delete(id) }

  private async change(recipe: Recipe, change: Partial<Recipe>, deviceId: string) {
    await this.db.recipes.put(recipeSchema.parse({
      ...recipe, ...change, deviceId, revision: recipe.revision + 1, updatedAt: nowIso(),
    }))
  }

  private patch(id: string, action: string | null, read: () => Promise<{ change: Partial<Recipe>; reason: string }>) {
    const { recipes, recipeVersions, media, auditLog, settings } = this.db
    return this.db.transaction('rw', [recipes, recipeVersions, media, auditLog, settings], async () => {
      const recipe = await recipes.get(id)
      if (!recipe) throw new Error('This recipe no longer exists.')
      const { deviceId } = await requireSettings(this.db)
      const { change, reason } = await read()
      await this.change(recipe, change, deviceId)
      if (action) await auditLog.add(audit(action, id, reason))
    })
  }
}
