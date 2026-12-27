// Recovery points live in their own database, so a problem in the main one cannot take them down.
// They hold recipes, versions, starters and their records. Photos stay in the main database while a point still uses them.
import Dexie, { type EntityTable } from 'dexie'
import { newId, nowIso } from '../models/recipe'
import { checkLibrary, LIBRARY_TABLES, librarySchema, photosIn, readLibrary, replaceLibrary, type LibraryData } from './backup'
import { defaultSettings, SCHEMA_VERSION, type CrumbsDatabase } from './database'

export const KEEP_POINTS = 7
export type RecoveryReason = 'daily' | 'before-update' | 'before-restore' | 'before-sync'
export interface RecoveryPoint { id: string; at: string; day: string; reason: RecoveryReason; recipes: number; library: LibraryData }

export class RecoveryDatabase extends Dexie {
  points!: EntityTable<RecoveryPoint, 'id'>
  constructor(name = 'crumbs-recovery') {
    super(name)
    this.version(1).stores({ points: 'id, at' })
  }
}

const localDay = (date = new Date()) => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  .map(part => String(part).padStart(2, '0')).join('-')

export async function addPoint(recovery: RecoveryDatabase, library: LibraryData, reason: RecoveryReason) {
  if (!library.recipes.length && !library.starters.length) return
  await recovery.transaction('rw', recovery.points, async () => {
    // One a day is enough before syncs, or they would push out every older point.
    if (reason === 'before-sync' && await recovery.points.filter(point => point.reason === reason && point.day === localDay()).count()) return
    await recovery.points.add({ id: newId(), at: nowIso(), day: localDay(), reason, recipes: library.recipes.length, library })
    const old = await recovery.points.orderBy('at').reverse().offset(KEEP_POINTS).primaryKeys()
    await recovery.points.bulkDelete(old)
  })
}

/** Copies the library before Dexie changes the database structure. */
async function pointBeforeUpgrade(db: CrumbsDatabase, recovery: RecoveryDatabase) {
  if (!(await Dexie.exists(db.name))) return
  const raw = await new Dexie(db.name).open()
  try {
    if (raw.verno >= SCHEMA_VERSION) return
    const read = async (table: string) => raw.tables.some(item => item.name === table) ? raw.table(table).toArray() : []
    const rows = await Promise.all(LIBRARY_TABLES.map(read))
    await addPoint(recovery, Object.fromEntries(LIBRARY_TABLES.map((name, index) => [name, rows[index]])) as LibraryData, 'before-update')
  } finally {
    raw.close()
  }
}

export async function startStorage(db: CrumbsDatabase, recovery: RecoveryDatabase, appVersion: string) {
  await pointBeforeUpgrade(db, recovery)
  await db.open()
  const settings = await db.settings.get('local')
  if (!settings) await db.settings.add(defaultSettings(appVersion))
  else if (settings.appVersion !== appVersion) {
    await addPoint(recovery, await readLibrary(db), 'before-update')
    await db.settings.update('local', { appVersion })
  }
  const today = localDay()
  if (!(await recovery.points.filter(point => point.day === today && point.reason === 'daily').count())) {
    await addPoint(recovery, await readLibrary(db), 'daily')
  }
  await cleanPhotos(db, recovery)
}

export async function restorePoint(db: CrumbsDatabase, recovery: RecoveryDatabase, id: string) {
  const point = await recovery.points.get(id)
  if (!point) throw new Error('That recovery point no longer exists.')
  const library = librarySchema.parse(point.library)
  checkLibrary(library)
  await addPoint(recovery, await readLibrary(db), 'before-restore')
  const stored = new Set(await db.media.toCollection().primaryKeys())
  const present = <T extends { photoId: string | null }>(items: T[]) => items.map(item => item.photoId && !stored.has(item.photoId) ? { ...item, photoId: null } : item)
  await replaceLibrary(db, { ...library, recipes: present(library.recipes), bakes: present(library.bakes).map(bake => bake.morePhotos ? { ...bake, morePhotos: bake.morePhotos.filter(photo => stored.has(photo)) } : bake) }, [], `Recovery point from ${point.at}`)
}

/** Removes photos that no recipe and no recovery point uses. */
export async function cleanPhotos(db: CrumbsDatabase, recovery: RecoveryDatabase) {
  const points = await recovery.points.toArray()
  // Points from older versions have no bakes.
  const kept = points.flatMap(point => photosIn({ ...point.library, bakes: point.library.bakes ?? [] }))
  await db.transaction('rw', [db.media, db.recipes, db.bakes], async () => {
    const used = new Set<string | null>([...kept, ...(await db.recipes.toArray()).map(recipe => recipe.photoId), ...(await db.bakes.toArray()).flatMap(bake => [bake.photoId, ...(bake.morePhotos ?? [])])])
    await db.media.bulkDelete((await db.media.toCollection().primaryKeys()).filter(id => !used.has(id)))
  })
}
