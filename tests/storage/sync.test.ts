import 'fake-indexeddb/auto'
import * as fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { canonical, mergeLibraries, type Side } from '../../src/domain/merge'
import { newId, nowIso, type Media } from '../../src/models/recipe'
import { createBackup, readLibrary, type LibraryData } from '../../src/storage/backup'
import { BakeRepository } from '../../src/storage/bakes'
import { CrumbsDatabase } from '../../src/storage/database'
import { RecipeRepository } from '../../src/storage/recipes'
import { RecoveryDatabase, startStorage } from '../../src/storage/recovery'
import { StarterRepository } from '../../src/storage/starters'
import { SyncRepository } from '../../src/storage/sync'
import { FakeGitHub } from '../fakeGitHub'
import { countryLoaf, meta } from '../fixtures'

let hub: FakeGitHub
class Device {
  db = new CrumbsDatabase(`sync-${newId()}`); recovery = new RecoveryDatabase(`sync-r-${newId()}`)
  recipes = new RecipeRepository(this.db); starters = new StarterRepository(this.db); bakes = new BakeRepository(this.db)
  sync = new SyncRepository(this.db, this.recovery, '0.15.0', hub.fetch)
  async open() { await startStorage(this.db, this.recovery, '0.15.0'); await this.sync.connect('gab/data', hub.token); return this }
  library() { return readLibrary(this.db) }
  async close() { await this.db.delete(); await this.recovery.delete() }
}
let phone: Device, computer: Device
beforeEach(async () => { hub = new FakeGitHub(); phone = await new Device().open(); computer = await new Device().open() })
afterEach(async () => { await phone.close(); await computer.close() })
const settle = async () => { for (let turn = 0; turn < 2; turn++) { await phone.sync.run(); await computer.sync.run() } await phone.sync.run() }
const same = async () => expect(canonical(await phone.library())).toBe(canonical(await computer.library()))
const photo = (): Media => ({ id: newId(), kind: 'photo', mime: 'image/jpeg', width: 3, height: 2, bytes: 6, createdAt: nowIso(), data: new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 250]).buffer })
const pause = () => new Promise(resolve => setTimeout(resolve, 3))

describe('sync', () => {
  it('starts from an empty repository and brings everything to a second device, photos included', async () => {
    const id = await phone.recipes.create(countryLoaf(), meta), image = photo()
    await phone.recipes.setPhoto(id, image)
    await phone.starters.create({ name: 'Bob', flour: '', ratio: { starter: 1, flour: 1, water: 1 }, roomC: 22, feedEveryHours: 24, fridgeEveryDays: 5, notes: '' })
    expect(await phone.sync.run()).toBe('synced')
    expect(await computer.sync.run()).toBe('synced')
    expect((await computer.recipes.get(id))?.version.content.title).toBe('Country loaf')
    expect(new Uint8Array((await computer.db.media.get(image.id))!.data)).toEqual(new Uint8Array(image.data))
    await settle(); await same()
    const commits = hub.commits.length
    expect(await phone.sync.run()).toBe('same'); expect(await computer.sync.run()).toBe('same')
    expect(hub.commits).toHaveLength(commits)
  })
  it('joins changes made apart: different fields, new records and two versions with the same number', async () => {
    const content = countryLoaf(), id = await phone.recipes.create(content, meta)
    await settle()
    await phone.recipes.setFavourite(id, true)
    await phone.recipes.saveExperiment(id, (await phone.recipes.get(id))!.version.id, { ...content, ovenC: 250 }, 'Phone')
    await computer.recipes.saveExperiment(id, (await computer.recipes.get(id))!.version.id, { ...content, ovenC: 220 }, 'Computer')
    const other = await computer.recipes.create(countryLoaf({ title: 'Rye' }), meta)
    await settle(); await same()
    const found = (await phone.recipes.get(id))!
    expect(found.recipe.favourite).toBe(true)
    expect(found.versions.map(version => [version.number, version.note])).toEqual([[1, 'Original'], [2, 'Phone'], [3, 'Computer']])
    expect(await phone.recipes.get(other)).not.toBeNull()
    expect((await phone.db.auditLog.toArray()).some(entry => entry.action === 'library.synced' && entry.actor === 'system')).toBe(true)
  })
  it('asks when both sides changed the same thing, changes nothing meanwhile, and follows the choice', async () => {
    const content = countryLoaf(), id = await phone.recipes.create(content, meta)
    await settle()
    await phone.recipes.save(id, { ...content, ovenC: 250 }, meta, 'Phone')
    await pause()
    await computer.recipes.save(id, { ...content, ovenC: 220 }, meta, 'Computer')
    await phone.sync.run()
    const before = canonical(await computer.library()), commits = hub.commits.length
    expect(await computer.sync.run()).toBe('conflicts')
    expect(canonical(await computer.library())).toBe(before); expect(hub.commits).toHaveLength(commits)
    const [conflict, ...rest] = (await computer.sync.config())!.conflicts
    expect(rest).toEqual([]); expect(conflict).toMatchObject({ field: 'Current version', local: expect.stringContaining('Computer'), remote: expect.stringContaining('Phone') })
    expect(await computer.sync.run(new Map([[conflict!.id, 'local']]))).toBe('synced')
    await settle(); await same()
    const found = (await phone.recipes.get(id))!
    expect(found.version.note).toBe('Computer'); expect(found.versions).toHaveLength(3)
    expect((await computer.recovery.points.toArray()).some(point => point.reason === 'before-sync')).toBe(true)
  })
  it('retries when another device saves in the middle, and loses neither side', async () => {
    await phone.recipes.create(countryLoaf({ title: 'A' }), meta)
    await settle()
    const b = await phone.recipes.create(countryLoaf({ title: 'B' }), meta), c = await computer.recipes.create(countryLoaf({ title: 'C' }), meta)
    hub.beforeMove = () => computer.sync.run()
    expect(await phone.sync.run()).toBe('synced')
    await settle(); await same()
    expect(await phone.recipes.get(c)).not.toBeNull(); expect(await computer.recipes.get(b)).not.toBeNull()
  })
  it('refuses a public repository, a wrong key and a damaged copy without touching the library', async () => {
    const id = await phone.recipes.create(countryLoaf(), meta)
    await phone.sync.run()
    const before = canonical(await phone.library())
    hub.isPrivate = false
    await expect(phone.sync.run()).rejects.toThrow(/public/)
    await expect(computer.sync.connect('gab/data', hub.token)).rejects.toThrow(/public/)
    hub.isPrivate = true
    await expect(computer.sync.connect('gab/data', 'wrong')).rejects.toThrow(/did not accept the key/)
    for (const bad of ['{', '{"format":"crumbs-sync","formatVersion":1}', '{"format":"crumbs-sync","formatVersion":999}']) { hub.put('library.json', bad); await expect(phone.sync.run()).rejects.toThrow(/damaged|not valid|newer/) }
    expect(canonical(await phone.library())).toBe(before); expect(await phone.recipes.get(id)).not.toBeNull()
    expect((await phone.sync.config())!.error).toMatch(/newer/)
  })
  it('never puts the key in the shared copy, a backup or a recovery point', async () => {
    await phone.recipes.create(countryLoaf(), meta)
    await settle()
    expect(hub.text('library.json')).not.toContain(hub.token)
    expect(await (await createBackup(phone.db, '0.15.0')).text()).not.toContain(hub.token)
    expect(JSON.stringify(await computer.recovery.points.toArray())).not.toContain(hub.token)
  })
  it('settles for any mix of actions on both devices', async () => {
    const id = await phone.recipes.create(countryLoaf(), meta), jar = await phone.starters.create({ name: 'Bob', flour: '', ratio: { starter: 1, flour: 1, water: 1 }, roomC: 22, feedEveryHours: 24, fridgeEveryDays: 5, notes: '' })
    await settle()
    const actions: Record<string, (device: Device) => Promise<unknown>> = {
      favourite: async device => device.recipes.setFavourite(id, !(await device.recipes.get(id))!.recipe.favourite),
      edit: async device => { const found = (await device.recipes.get(id))!; return device.recipes.save(id, { ...found.version.content, ovenC: 200 + found.versions.length }, meta) },
      feed: device => device.starters.feed(jar, { at: nowIso(), starterGrams: 10, flourGrams: 10, waterGrams: 10, flour: '', tempC: null, startHeightMm: null, note: '' }),
      fridge: async device => device.starters.moveFridge(jar, !(await device.starters.get(jar))!.starter.fridgeSince),
      bake: async device => { const found = (await device.recipes.get(id))!; return device.bakes.start({ recipeId: id, versionId: found.version.id, category: 'Sourdough', content: found.version.content, scaled: false, starterId: null }) },
      step: async device => { const bake = (await device.bakes.list()).find(item => item.status === 'active'); if (bake) await device.bakes.completeStep(bake.id) },
      add: device => device.recipes.create(countryLoaf({ title: 'New' }), meta), sync: device => device.sync.run(),
    }
    const step = fc.tuple(fc.boolean(), fc.constantFrom(...Object.keys(actions)))
    await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 12 }), fc.constantFrom<Side>('local', 'remote'), async (steps, side) => {
      for (const [first, name] of steps) await actions[name]!(first ? phone : computer)
      const ids = new Set([...(await phone.library()).recipeVersions, ...(await computer.library()).recipeVersions].map(version => version.id))
      for (let turn = 0; turn < 3; turn++) for (const device of [phone, computer]) if (await device.sync.run() === 'conflicts') expect(await device.sync.run(new Map((await device.sync.config())!.conflicts.map(item => [item.id, side])))).toBe('synced')
      await same()
      expect(new Set((await phone.library()).recipeVersions.map(version => version.id))).toEqual(ids)
    }), { numRuns: 25 })
  }, 60_000)
})
describe('merging', () => {
  it('does nothing to equal copies and takes the only side that changed', async () => {
    const id = await phone.recipes.create(countryLoaf(), meta), base = await phone.library()
    expect(canonical(mergeLibraries(base, base, base).merged)).toBe(canonical(base))
    await phone.recipes.setDeleted(id, true)
    const next: LibraryData = await phone.library()
    for (const [a, b] of [[next, base], [base, next]] as const) { const result = mergeLibraries(base, a, b); expect(result.conflicts).toEqual([]); expect(canonical(result.merged)).toBe(canonical(next)) }
  })
})
