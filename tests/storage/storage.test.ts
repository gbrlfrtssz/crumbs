import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newId, nowIso, type Media } from '../../src/models/recipe'
import { createBackup, inspectBackup, readLibrary, replaceLibrary } from '../../src/storage/backup'
import { CrumbsDatabase } from '../../src/storage/database'
import { RecipeRepository } from '../../src/storage/recipes'
import { addPoint, cleanPhotos, KEEP_POINTS, RecoveryDatabase, restorePoint, startStorage } from '../../src/storage/recovery'
import { StarterRepository } from '../../src/storage/starters'
import { countryLoaf, meta } from '../fixtures'

let db: CrumbsDatabase, recovery: RecoveryDatabase, repo: RecipeRepository, name: string
beforeEach(async () => {
  name = `test-${newId()}`
  db = new CrumbsDatabase(name)
  recovery = new RecoveryDatabase(`${name}-recovery`)
  repo = new RecipeRepository(db)
  await startStorage(db, recovery, '0.1.0')
})
afterEach(async () => { await db.delete(); await recovery.delete() })

const photo = (): Media => {
  const data = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 250]).buffer
  return { id: newId(), kind: 'photo', mime: 'image/jpeg', width: 3, height: 2, bytes: 6, createdAt: nowIso(), data }
}
const snapshot = async () => JSON.stringify([await readLibrary(db), await db.media.toCollection().primaryKeys()])

describe('recipes', () => {
  it('survives closing and opening the app', async () => {
    const id = await repo.create(countryLoaf(), meta)
    db.close()
    db = new CrumbsDatabase(name)
    await startStorage(db, recovery, '0.1.0')
    expect((await new RecipeRepository(db).get(id))?.version.content.title).toBe('Country loaf')
  })
  it('adds a version on edit and leaves the original byte for byte the same', async () => {
    const content = countryLoaf()
    const id = await repo.create(content, meta)
    const original = JSON.stringify((await repo.get(id))!.version)
    expect(await repo.save(id, { ...content, ovenC: 250 }, meta, 'Hotter')).toEqual({ newVersion: 2 })
    const found = (await repo.get(id))!
    expect(found.version).toMatchObject({ number: 2, note: 'Hotter' })
    expect(JSON.stringify(found.versions[0])).toBe(original)
    await repo.setCurrent(id, found.recipe.originalVersionId)
    await repo.save(id, { ...content, ovenC: 260 }, meta)
    expect((await repo.get(id))!.versions.map(v => v.number)).toEqual([1, 2, 3])
  })
  it('does not add a version when only category or tags change', async () => {
    const content = countryLoaf()
    const id = await repo.create(content, meta)
    expect(await repo.save(id, content, { category: 'Pizza', tags: [] })).toEqual({ newVersion: null })
    expect((await repo.get(id))!.recipe).toMatchObject({ category: 'Pizza', revision: 2 })
  })
  it('refuses to change or delete a stored version', async () => {
    const id = await repo.create(countryLoaf(), meta)
    const version = (await repo.get(id))!.version
    await expect(db.recipeVersions.update(version.id, { note: 'x' })).rejects.toThrow(/immutable/)
    await expect(db.recipeVersions.put({ ...version, note: 'x' })).rejects.toThrow(/immutable/)
    await expect(db.recipeVersions.delete(version.id)).rejects.toThrow(/cannot be deleted/)
    await expect(db.recipeVersions.clear()).rejects.toThrow(/cannot be deleted/)
    expect((await repo.get(id))!.version).toEqual(version)
  })
  it('writes nothing when a save fails half-way', async () => {
    const before = await snapshot()
    await expect(repo.create(countryLoaf(), { category: 'Nope' as never, tags: [] })).rejects.toThrow()
    expect(await snapshot()).toBe(before)
  })
  it('deletes softly and restores with every version', async () => {
    const id = await repo.create(countryLoaf(), meta)
    await repo.save(id, countryLoaf({ title: 'Two' }), meta)
    await repo.setDeleted(id, true)
    expect([await repo.list(), await repo.list({ deleted: true })].map(l => l.length)).toEqual([0, 1])
    await repo.setDeleted(id, false)
    expect((await repo.get(id))!.versions).toHaveLength(2)
    expect((await db.auditLog.toArray()).map(entry => entry.action).sort()).toEqual(['recipe.created', 'recipe.deleted', 'recipe.restored', 'recipe.versionSaved'])
  })
})

describe('backup file', () => {
  it('restores recipes, versions and photos exactly, on another device', async () => {
    const id = await repo.create(countryLoaf(), meta)
    await repo.save(id, countryLoaf({ title: 'Second' }), meta)
    await repo.setPhoto(id, photo())
    const before = await readLibrary(db), file = await createBackup(db, '0.1.0')
    const other = new CrumbsDatabase(`${name}-other`)
    const checked = await inspectBackup(file)
    await replaceLibrary(other, checked.library, checked.media, 'test')
    const after = await readLibrary(other)
    expect(after.recipes).toEqual(before.recipes)
    expect(after.recipeVersions).toEqual(expect.arrayContaining(before.recipeVersions))
    expect([...new Uint8Array((await other.media.toArray())[0]!.data)]).toEqual([255, 216, 255, 1, 2, 250])
    await other.delete()
  })
  it('still restores a file from version 0.1.0', async () => {
    const id = await repo.create(countryLoaf(), meta)
    const old = JSON.parse(await (await createBackup(db, '0.1.0')).text())
    old.formatVersion = 1
    delete old.data.importSources
    const checked = await inspectBackup(new Blob([JSON.stringify(old)]))
    await replaceLibrary(db, checked.library, checked.media, 'test')
    expect((await repo.get(id))!.version.content.totalMinutes).toBe(1440)
  })
  it('saves the import source with the recipe, protects it and carries it in backups', async () => {
    const source = { origin: 'photo' as const, text: 'Word for word', cups: 'au' as const, warnings: [{ title: 'A', detail: 'B' }] }
    const id = await repo.create(countryLoaf(), meta, source)
    const saved = (await repo.source(id))!
    expect(saved).toMatchObject({ ...source, recipeId: id })
    await expect(db.importSources.update(saved.id, { text: 'x' })).rejects.toThrow(/immutable/)
    await expect(db.importSources.delete(saved.id)).rejects.toThrow(/cannot be deleted/)
    const checked = await inspectBackup(await createBackup(db, '0.2.0'))
    await replaceLibrary(db, checked.library, checked.media, 'test')
    expect(await repo.source(id)).toEqual(saved)
    const before = await snapshot()
    await expect(repo.create(countryLoaf(), meta, { ...source, text: '' })).rejects.toThrow()
    expect(await snapshot()).toBe(before)
  })
  it('refuses damaged files without touching the library', async () => {
    const id = await repo.create(countryLoaf(), meta)
    await repo.setPhoto(id, photo())
    const text = await (await createBackup(db, '0.1.0')).text(), before = await snapshot()
    const broken = (edit: (data: any) => void) => { const data = JSON.parse(text); edit(data); return JSON.stringify(data) }
    const files = [
      '', text.slice(0, -40), '{"format":"other"}', broken(d => { d.formatVersion = 99 }), broken(d => { d.data.recipeVersions = [] }),
      broken(d => { d.data.media = [] }), broken(d => { d.data.media[0].base64 = 'AAAA' }), broken(d => { d.data.recipeVersions[0].content.ingredients[0].grams = -1 }),
      broken(d => { d.data.recipes.push(d.data.recipes[0]) }), broken(d => { d.data.recipes[0].extra = '<script>' }),
    ]
    for (const file of files) await expect(inspectBackup(new Blob([file]))).rejects.toThrow()
    expect(await snapshot()).toBe(before)
  })
  it('keeps the old library when a restore is interrupted', async () => {
    await repo.create(countryLoaf(), meta)
    const before = await snapshot(), { library } = await inspectBackup(await createBackup(db, '0.1.0'))
    const twice = { ...library, recipeVersions: [...library.recipeVersions, library.recipeVersions[0]!] }
    await expect(replaceLibrary(db, twice, [], 'test')).rejects.toThrow()
    expect(await snapshot()).toBe(before)
    await expect(db.recipeVersions.clear()).rejects.toThrow(/cannot be deleted/)
  })
})

describe('starters', () => {
  const details = { name: 'Bubbles', flour: 'Rye', ratio: { starter: 1, flour: 5, water: 5 }, roomC: 24, feedEveryHours: 24, fridgeEveryDays: 5, notes: '' }
  const fed = { at: '2026-12-20T08:00:00.000Z', starterGrams: 10, flourGrams: 50, waterGrams: 50, flour: 'Rye', tempC: 24, startHeightMm: 40, note: '' }
  it('keeps every record, corrections included, and refuses edits', async () => {
    const jars = new StarterRepository(db), id = await jars.create(details)
    const first = await jars.feed(id, fed)
    await jars.feed(id, { ...fed, flourGrams: 60 }, first)
    await jars.moveFridge(id, true)
    await jars.moveFridge(id, true)
    const file = (await jars.get(id))!
    expect([file.feedings.length, file.observations.length]).toEqual([2, 1])
    expect(file.starter.fridgeSince).not.toBeNull()
    await expect(db.feedings.update(first, { flourGrams: 1 })).rejects.toThrow(/immutable/)
    await expect(db.observations.clear()).rejects.toThrow(/cannot be deleted/)
    await jars.moveFridge(id, false)
    expect((await jars.get(id))!.starter).toMatchObject({ fridgeSince: null, reactivatingSince: expect.any(String) })
  })
  it('refuses a feeding for a missing starter or with impossible values', async () => {
    const jars = new StarterRepository(db), id = await jars.create(details)
    await expect(jars.feed(newId(), fed)).rejects.toThrow()
    await expect(jars.feed(id, { ...fed, tempC: 400 })).rejects.toThrow()
    expect(await db.feedings.count()).toBe(0)
  })
  it('travels in backups and recovery points, and older ones still open', async () => {
    const jars = new StarterRepository(db), id = await jars.create(details)
    await jars.feed(id, fed)
    const before = await readLibrary(db), file = await createBackup(db, '0.4.0')
    const checked = await inspectBackup(file)
    expect(checked.library).toEqual(before)
    const orphan = JSON.parse(await file.text())
    orphan.data.starters = []
    await expect(inspectBackup(new Blob([JSON.stringify(orphan)]))).rejects.toThrow(/without its starter/)
    const old = JSON.parse(await file.text())
    old.formatVersion = 2
    for (const table of ['starters', 'feedings', 'observations']) delete old.data[table]
    expect((await inspectBackup(new Blob([JSON.stringify(old)]))).library.starters).toEqual([])
    await addPoint(recovery, before, 'daily')
    await jars.setDeleted(id, true)
    await restorePoint(db, recovery, (await recovery.points.toArray())[0]!.id)
    expect(await jars.list()).toHaveLength(1)
  })
})

describe('recovery points', () => {
  it('goes back to a point and keeps the state it replaced', async () => {
    const id = await repo.create(countryLoaf(), meta)
    await addPoint(recovery, await readLibrary(db), 'daily')
    await repo.save(id, countryLoaf({ title: 'Changed' }), meta)
    const point = (await recovery.points.toArray())[0]!
    await restorePoint(db, recovery, point.id)
    expect((await repo.get(id))!.version.content.title).toBe('Country loaf')
    const undo = (await recovery.points.toArray()).find(p => p.reason === 'before-restore')!
    await restorePoint(db, recovery, undo.id)
    expect((await repo.get(id))!.version.content.title).toBe('Changed')
  })
  it('makes one a day, one before an app update, and keeps the last seven', async () => {
    await repo.create(countryLoaf(), meta)
    await startStorage(db, recovery, '0.1.0')
    await startStorage(db, recovery, '0.1.0')
    expect(await recovery.points.count()).toBe(1)
    await startStorage(db, recovery, '0.2.0')
    expect((await recovery.points.toArray()).map(p => p.reason).sort()).toEqual(['before-update', 'daily'])
    for (let i = 0; i < 10; i++) await addPoint(recovery, await readLibrary(db), 'daily')
    expect(await recovery.points.count()).toBe(KEEP_POINTS)
  })
  it('copies the library before the database structure changes', async () => {
    const id = await repo.create(countryLoaf(), meta)
    const library = await readLibrary(db), settings = await db.settings.toArray()
    await db.delete()
    const older = new Dexie(name)
    older.version(0.5).stores({ recipes: 'id', recipeVersions: 'id', auditLog: 'id', settings: 'id' })
    await older.table('recipes').bulkAdd(library.recipes)
    await older.table('recipeVersions').bulkAdd(library.recipeVersions)
    await older.table('settings').bulkAdd(settings)
    older.close()
    db = new CrumbsDatabase(name)
    await startStorage(db, recovery, '0.1.0')
    expect((await recovery.points.toArray()).some(p => p.reason === 'before-update' && p.recipes === 1)).toBe(true)
    expect((await new RecipeRepository(db).get(id))?.version.content.title).toBe('Country loaf')
  })
  it('removes a photo only when nothing uses it', async () => {
    const id = await repo.create(countryLoaf(), meta), first = photo()
    await repo.setPhoto(id, first)
    await addPoint(recovery, await readLibrary(db), 'daily')
    await repo.setPhoto(id, null)
    await cleanPhotos(db, recovery)
    expect(await db.media.count()).toBe(1)
    await recovery.points.clear()
    await cleanPhotos(db, recovery)
    expect(await db.media.count()).toBe(0)
  })
})
