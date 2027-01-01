import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newId, nowIso, type Media } from '../../src/models/recipe'
import { createBackup, inspectBackup, readLibrary, replaceLibrary } from '../../src/storage/backup'
import { CrumbsDatabase } from '../../src/storage/database'
import { RecipeRepository } from '../../src/storage/recipes'
import { addPoint, cleanPhotos, KEEP_POINTS, RecoveryDatabase, restorePoint, startStorage } from '../../src/storage/recovery'
import { BakeRepository } from '../../src/storage/bakes'
import { equipmentSchema, pantrySchema } from '../../src/models/kitchen'
import { PlanRepository } from '../../src/storage/plans'
import { RecordRepository } from '../../src/storage/records'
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
  it('corrects the times of a feed, keeps the old records and survives a backup', async () => {
    const HOUR = 3_600_000, fed = Date.now() - 10 * HOUR, iso = (at: number) => new Date(at).toISOString(), blank = { heightMm: null, tempC: null, bubbles: null, consistency: null, aroma: null, note: '' } as const
    const jars = new StarterRepository(db), id = await jars.create(details)
    const feedId = await jars.feed(id, { at: iso(fed), starterGrams: 20, flourGrams: 100, waterGrams: 100, flour: '', tempC: 24, startHeightMm: 40, note: 'kept' })
    await jars.observe(id, { ...blank, at: iso(fed + 9 * HOUR), kind: 'peak' })
    const times = { fedAt: fed - HOUR, peakAt: fed + 7 * HOUR, fellAt: fed + 8 * HOUR }
    expect(await jars.setTimes(id, feedId, times)).toBe(true)
    await expect(jars.setTimes(id, feedId, times)).rejects.toThrow(/changed somewhere else/)
    let file = (await jars.get(id))!
    expect(file.observations.map(item => [item.kind, item.at])).toEqual(expect.arrayContaining([['peak', iso(times.peakAt)], ['falling', iso(times.fellAt)]]))
    expect([file.observations.length, await db.observations.count(), await db.feedings.count()]).toEqual([2, 3, 2])
    const current = file.feedings.find(item => item.replaces === feedId)!
    expect(current).toMatchObject({ at: iso(times.fedAt), note: 'kept', startHeightMm: 40 })
    expect(await jars.setTimes(id, current.id, times)).toBe(false)
    await expect(jars.setTimes(id, current.id, { ...times, fellAt: fed })).rejects.toThrow(/before its peak/)
    await jars.setTimes(id, current.id, { ...times, peakAt: null })
    file = (await jars.get(id))!
    expect(file.observations.map(item => item.kind)).toEqual(['falling'])
    const saved = await (await createBackup(db, '0.16.0')).text()
    expect(JSON.parse(saved)).toMatchObject({ formatVersion: 9 })
    expect(JSON.parse(saved).data.observations).toHaveLength(4)
  })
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

describe('bakes', () => {
  const steps = ['Rest for 30 minutes.', 'Bulk ferment for 5 hours at 24°C.', 'Bake for 45 minutes.'].map(text => ({ id: newId(), text }))
  async function begin() {
    const id = await repo.create(countryLoaf({ steps }), meta), { version } = (await repo.get(id))!
    const kitchen = new BakeRepository(db)
    return { recipeId: id, kitchen, version, bakeId: await kitchen.start({ recipeId: id, versionId: version.id, category: 'Sourdough', content: version.content, scaled: false, starterId: null }) }
  }
  it('goes through every step, back and forth, and finishes', async () => {
    const { kitchen, bakeId, version, recipeId } = await begin()
    expect((await kitchen.get(bakeId))!.bake.steps.map(step => step.minutes)).toEqual([30, 300, 45])
    await kitchen.completeStep(bakeId)
    await kitchen.addTimer(bakeId, version.content.steps[1]!.id, 'x', 5)
    await kitchen.previousStep(bakeId)
    expect((await kitchen.get(bakeId))!.bake).toMatchObject({ current: 0, status: 'active' })
    for (let step = 0; step < 3; step++) await kitchen.completeStep(bakeId)
    const { bake, timers } = (await kitchen.get(bakeId))!
    expect(bake).toMatchObject({ status: 'finished', current: 2 })
    expect(bake.steps.every(step => step.startedAt && step.doneAt)).toBe(true)
    expect(timers).toEqual([])
    await repo.save(recipeId, countryLoaf({ title: 'Changed later' }), meta)
    expect((await kitchen.get(bakeId))!.bake.content.title).toBe('Country loaf')
  })
  it('corrects when a step started, with the step before it and the timer', async () => {
    const { kitchen, bakeId, version } = await begin(), HOUR = 3_600_000, [first, second] = version.content.steps
    const start = Date.parse((await kitchen.get(bakeId))!.bake.startedAt)
    await kitchen.setStepStart(bakeId, first!.id, start - 2 * HOUR, false)
    await kitchen.completeStep(bakeId)
    await kitchen.addTimer(bakeId, second!.id, 'moves', 300)
    await kitchen.addTimer(bakeId, second!.id, 'paused', 300)
    await kitchen.pauseTimer((await kitchen.get(bakeId))!.timers.find(timer => timer.label === 'paused')!)
    const before = (await kitchen.get(bakeId))!, old = Date.parse(before.bake.steps[1]!.startedAt!), iso = new Date(old - HOUR).toISOString()
    await kitchen.setStepStart(bakeId, second!.id, old - HOUR, true)
    const after = (await kitchen.get(bakeId))!, find = (file: typeof after, label: string) => file.timers.find(timer => timer.label === label)!
    expect(after.bake.startedAt).toBe(new Date(start - 2 * HOUR).toISOString())
    expect(after.bake.steps[0]).toMatchObject({ startedAt: after.bake.startedAt, doneAt: iso })
    expect(after.bake.steps[1]).toMatchObject({ startedAt: iso, doneAt: null, minutes: 300 })
    expect(find(after, 'moves').endsAt).toBe(find(before, 'moves').endsAt! - HOUR)
    expect(find(after, 'paused')).toEqual(find(before, 'paused'))
    await kitchen.setStepStart(bakeId, second!.id, old, false)
    expect(find((await kitchen.get(bakeId))!, 'moves').endsAt).toBe(find(after, 'moves').endsAt)
    await expect(kitchen.setStepStart(bakeId, second!.id, Date.now() + HOUR, true)).rejects.toThrow(/future/)
    await expect(kitchen.setStepStart(bakeId, second!.id, start - 3 * HOUR, true)).rejects.toThrow(/had not started/)
    expect((await db.auditLog.toArray()).filter(entry => entry.action === 'bake.stepTimeCorrected')).toHaveLength(3)
  })
  it('records why an estimate moved and never touches the recipe', async () => {
    const { kitchen, bakeId, recipeId } = await begin(), before = JSON.stringify((await repo.get(recipeId))!.versions)
    await kitchen.completeStep(bakeId)
    expect(await kitchen.observe(bakeId, { risePercent: null, doughC: null, pace: null }, 'Dough still firm')).toBeNull()
    expect(await kitchen.observe(bakeId, { risePercent: null, doughC: null, pace: 'faster' }, 'Fast')).toContain('faster')
    const { bake, observations } = (await kitchen.get(bakeId))!
    expect(bake.steps[1]).toMatchObject({ minutes: 240, recipeMinutes: 300 })
    expect(bake.changes).toMatchObject([{ from: 300, to: 240, actor: 'system' }])
    expect(observations).toHaveLength(2)
    expect((await db.auditLog.toArray()).find(entry => entry.action === 'bake.estimateChanged')).toMatchObject({ actor: 'system', entityId: bakeId })
    expect(JSON.stringify((await repo.get(recipeId))!.versions)).toBe(before)
  })
  it('travels in backups with its photo, and its timers do not', async () => {
    const { kitchen, bakeId, version } = await begin(), picture = photo()
    await kitchen.addTimer(bakeId, version.content.steps[0]!.id, 'x', 5)
    await kitchen.setPhoto(bakeId, picture)
    await cleanPhotos(db, recovery)
    expect(await db.media.count()).toBe(1)
    const file = await createBackup(db, '0.5.0'), checked = await inspectBackup(file), before = await readLibrary(db)
    expect(checked.media).toHaveLength(1)
    await kitchen.stop(bakeId)
    await kitchen.addTimer(bakeId, version.content.steps[0]!.id, 'y', 5)
    await replaceLibrary(db, checked.library, checked.media, 'test')
    expect((await readLibrary(db)).bakes).toEqual(before.bakes)
    expect(await db.timers.count()).toBe(0)
    const old = JSON.parse(await file.text())
    old.formatVersion = 3
    delete old.data.bakes
    expect((await inspectBackup(new Blob([JSON.stringify(old)]))).library.bakes).toEqual([])
  })
  it('accepts recovery points made before bakes existed', async () => {
    const id = await repo.create(countryLoaf(), meta), old = await readLibrary(db) as Partial<Awaited<ReturnType<typeof readLibrary>>>
    for (const table of ['bakes', 'starters', 'feedings', 'observations', 'importSources'] as const) delete old[table]
    await recovery.points.add({ id: newId(), at: nowIso(), day: 'x', reason: 'daily', recipes: 1, library: old as Awaited<ReturnType<typeof readLibrary>> })
    await cleanPhotos(db, recovery)
    await restorePoint(db, recovery, (await recovery.points.toArray()).find(point => point.day === 'x')!.id)
    expect(await repo.get(id)).not.toBeNull()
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

describe('intelligence phases', () => {
  it('keeps an experiment beside the current version until it is promoted', async () => {
    const content = countryLoaf(), id = await repo.create(content, meta), first = (await repo.get(id))!.version.id
    await expect(repo.saveExperiment(id, first, content, '')).rejects.toThrow(/at least one difference/)
    expect(await repo.saveExperiment(id, first, { ...content, ovenC: 250 }, 'Hotter')).toBe(2)
    let found = (await repo.get(id))!
    expect(found.recipe.currentVersionId).toBe(first)
    expect(found.versions[1]).toMatchObject({ experiment: true, basedOn: first, number: 2 })
    await repo.setCurrent(id, found.versions[1]!.id)
    found = (await repo.get(id))!
    expect(found.version.content.ovenC).toBe(250); expect(found.versions).toHaveLength(2)
    expect((await db.auditLog.toArray()).map(entry => entry.reason)).toContain('Experiment 2 promoted by the user')
  })
  it('starts a bake with learned times, writes down why, and respects the switch', async () => {
    const steps = [{ id: newId(), text: 'Bulk ferment for 4 hours.' }], content = countryLoaf({ steps }), id = await repo.create(content, meta), versionId = (await repo.get(id))!.version.id
    const bakes = new BakeRepository(db), start = () => bakes.start({ recipeId: id, versionId, category: 'Sourdough', content, scaled: false, starterId: null })
    for (let turn = 0; turn < 3; turn++) {
      const bake = (await bakes.get(await start()))!.bake, began = Date.parse(bake.startedAt)
      expect(bake.steps[0]!.minutes).toBe(240)
      await db.bakes.put({ ...bake, status: 'finished', finishedAt: new Date(began + 18_000_000).toISOString(), steps: [{ ...bake.steps[0]!, doneAt: new Date(began + 18_000_000).toISOString() }] })
    }
    const next = (await bakes.get(await start()))!.bake
    expect(next.steps[0]).toMatchObject({ minutes: 300, recipeMinutes: 240 })
    expect(next.changes[0]).toMatchObject({ actor: 'system', from: 240, to: 300 })
    expect((await db.auditLog.toArray()).filter(entry => entry.action === 'bake.estimateLearned')).toHaveLength(1)
    await db.settings.update('local', { learn: false })
    expect((await bakes.get(await start()))!.bake.steps[0]!.minutes).toBe(240)
  })
  it('backs up and restores plans, pantry, equipment and detailed results', async () => {
    const pantry = new RecordRepository(db, db.pantry, pantrySchema, 'ingredient'), tools = new RecordRepository(db, db.equipment, equipmentSchema, 'equipment'), plans = new PlanRepository(db), bakes = new BakeRepository(db)
    const content = countryLoaf(), id = await repo.create(content, meta), versionId = (await repo.get(id))!.version.id
    const flour = await pantry.create({ kind: 'flour', name: 'Strong', brand: '', product: '', notes: '', protein: 13, flourType: 'Bread', milling: null, absorption: null, yeastType: null, fatPercent: null })
    const oven = await tools.create({ type: 'oven', name: 'Oven', notes: '', maxC: 250, offsetC: null, precisionG: null, capacityG: null })
    await plans.create({ recipeId: id, versionId, title: 'Loaf', starterId: null, doughAt: nowIso(), needGrams: 0, extraGrams: 0, starterHydration: 100, roomC: 22, parts: 1, expectedAt: null, changes: [], doneAt: null })
    const bake = await bakes.start({ recipeId: id, versionId, category: 'Sourdough', content, scaled: false, starterId: null })
    await bakes.setUsed(bake, content.ingredients[0]!.id, flour); await bakes.setEquipment(bake, oven, true)
    await bakes.setPhoto(bake, photo()); await bakes.addPhoto(bake, photo())
    const before = await snapshot(), file = await createBackup(db, '0.12.0'), checked = await inspectBackup(file)
    expect(checked.media).toHaveLength(2)
    await cleanPhotos(db, recovery)
    expect(await db.media.count()).toBe(2)
    await replaceLibrary(db, checked.library, checked.media, 'test')
    await db.auditLog.filter(entry => entry.action === 'library.restored').delete()
    expect(await snapshot()).toBe(before)
  })
})
