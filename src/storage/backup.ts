// Backup files. The approach (strict schema, reference checks, one transaction) and the
// byte encoding are adapted from Savora (MIT, see THIRD_PARTY_NOTICES.md).
import { z } from 'zod'
import { auditSchema, importSourceSchema, nowIso, recipeSchema, versionSchema, type Media } from '../models/recipe'
import { bakeSchema } from '../models/bake'
import { equipmentSchema, pantrySchema } from '../models/kitchen'
import { planSchema } from '../models/plan'
import { feedingSchema, observationSchema, starterSchema } from '../models/starter'
import { audit, whileReplacing, type CrumbsDatabase } from './database'

/** 1: v0.1.0. 2: import sources, parts, as-needed amounts. 3: starters, feedings, observations. 4: bakes. 5: plans. 6: pantry, equipment. 7: detailed results. 8: experiments. 9: corrected starter times. */
export const BACKUP_FORMAT = 9
export const BACKUP_LIMIT = 100 * 1024 * 1024
const PHOTO_LIMIT = 5 * 1024 * 1024

export const photoInfoSchema = z.object({
  id: z.uuid(), kind: z.literal('photo'), mime: z.literal('image/jpeg'),
  width: z.number().int().min(1).max(1600), height: z.number().int().min(1).max(1600),
  bytes: z.number().int().min(1).max(PHOTO_LIMIT), createdAt: z.iso.datetime(),
}).strict()
const photoSchema = photoInfoSchema.extend({ base64: z.string().max(Math.ceil(PHOTO_LIMIT / 3) * 4) })

export const librarySchema = z.object({
  recipes: z.array(recipeSchema).max(10_000),
  recipeVersions: z.array(versionSchema).max(100_000),
  auditLog: z.array(auditSchema).max(1_000_000),
  // Later additions. Older files and recovery points do not have them.
  importSources: z.array(importSourceSchema).max(10_000).default([]),
  starters: z.array(starterSchema).max(1000).default([]),
  feedings: z.array(feedingSchema).max(1_000_000).default([]),
  observations: z.array(observationSchema).max(1_000_000).default([]),
  bakes: z.array(bakeSchema).max(100_000).default([]),
  plans: z.array(planSchema).max(100_000).default([]),
  pantry: z.array(pantrySchema).max(20_000).default([]),
  equipment: z.array(equipmentSchema).max(5000).default([]),
}).strict()
export type LibraryData = z.infer<typeof librarySchema>
/** Photos still in use by recipes and bakes. */
export const photosIn = (library: LibraryData) =>
  [...library.recipes.flatMap(item => item.photoId ?? []), ...library.bakes.flatMap(bake => [...(bake.photoId ? [bake.photoId] : []), ...(bake.morePhotos ?? [])])]
/** Every table that is history. Settings, drafts and timers stay with the device. */
export const LIBRARY_TABLES = Object.keys(librarySchema.shape) as (keyof LibraryData)[]
const tablesOf = (db: CrumbsDatabase) => LIBRARY_TABLES.map(name => db.table(name))

const fileSchema = z.object({
  format: z.literal('crumbs-backup'), formatVersion: z.number().int().min(1).max(BACKUP_FORMAT), appVersion: z.string().max(20),
  exportedAt: z.iso.datetime(), data: librarySchema.extend({ media: z.array(photoSchema).max(10_000) }),
}).strict()

export interface CheckedBackup { exportedAt: string; appVersion: string; library: LibraryData; media: Media[] }

const assertValid = (condition: boolean, message: string) => { if (!condition) throw new Error(message) }
const unique = (values: string[]) => new Set(values).size === values.length

/** Every recipe must reach its own versions, or nothing is restored. */
export function checkLibrary(library: LibraryData) {
  const { recipes, recipeVersions, importSources, starters, feedings, bakes, plans, pantry, equipment } = library
  assertValid(LIBRARY_TABLES.every(name => unique(library[name].map(item => item.id))), 'The backup has the same record twice.')
  assertValid(unique(recipeVersions.map(v => `${v.recipeId}/${v.number}`)), 'The backup has the same version number twice.')
  const versions = new Map(recipeVersions.map(version => [version.id, version]))
  const ids = new Set(recipes.map(recipe => recipe.id))
  assertValid(recipeVersions.every(version => ids.has(version.recipeId)), 'The backup has a version without its recipe.')
  assertValid(importSources.every(source => ids.has(source.recipeId)), 'The backup has an import source without its recipe.')
  assertValid(bakes.every(bake => ids.has(bake.recipeId) && bake.current < bake.steps.length), 'The backup has a bake without its recipe or step.')
  const jars = new Set(starters.map(starter => starter.id))
  assertValid(feedings.every(feeding => jars.has(feeding.starterId)), 'The backup has a feeding without its starter.')
  const products = new Set(pantry.map(item => item.id)), tools = new Set(equipment.map(item => item.id))
  assertValid(bakes.every(bake => (bake.used ?? []).every(use => products.has(use.pantryId)) && (bake.equipment ?? []).every(id => tools.has(id))), 'The backup has a bake with an unknown ingredient or tool.')
  assertValid(plans.every(plan => ids.has(plan.recipeId) && (!plan.starterId || jars.has(plan.starterId))), 'The backup has a plan without its recipe or starter.')
  assertValid(recipes.every(recipe => versions.get(recipe.currentVersionId)?.recipeId === recipe.id
    && versions.get(recipe.originalVersionId)?.recipeId === recipe.id
    && versions.get(recipe.originalVersionId)?.number === 1), 'The backup has a recipe with a missing version.')
}

function encode(data: ArrayBuffer) {
  const bytes = new Uint8Array(data), parts: string[] = []
  for (let i = 0; i < bytes.length; i += 24_576) parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24_576))))
  return parts.join('')
}

function decode({ base64, ...photo }: z.infer<typeof photoSchema>): Media {
  let raw: string
  try {
    raw = atob(base64)
  } catch {
    throw new Error('A photo in the backup is damaged.')
  }
  const bytes = Uint8Array.from(raw, char => char.charCodeAt(0))
  assertValid(bytes.length === photo.bytes && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    'A photo in the backup is damaged.')
  return { ...photo, data: bytes.buffer }
}

export function readLibrary(db: CrumbsDatabase): Promise<LibraryData> {
  return db.transaction('r', tablesOf(db), async () => {
    const rows = await Promise.all(tablesOf(db).map(table => table.toArray()))
    return Object.fromEntries(LIBRARY_TABLES.map((name, index) => [name, rows[index]])) as LibraryData
  })
}

export async function createBackup(db: CrumbsDatabase, appVersion: string): Promise<Blob> {
  const { library, photos } = await db.transaction('r', [...tablesOf(db), db.media], async () => {
    const library = await readLibrary(db)
    const used = [...new Set(photosIn(library))]
    return { library, photos: (await db.media.bulkGet(used)).filter(photo => photo !== undefined) }
  })
  const file = fileSchema.parse({
    format: 'crumbs-backup', formatVersion: BACKUP_FORMAT, appVersion, exportedAt: nowIso(),
    data: { ...library, media: photos.map(({ data, ...photo }) => ({ ...photo, base64: encode(data) })) },
  })
  const blob = new Blob([JSON.stringify(file)], { type: 'application/json' })
  assertValid(blob.size <= BACKUP_LIMIT, 'The backup is over 100 MB. Remove some photos and try again.')
  return blob
}

/** Checks the whole file. Nothing is written here. */
export async function inspectBackup(file: Blob): Promise<CheckedBackup> {
  assertValid(file.size > 0 && file.size <= BACKUP_LIMIT, 'This file is empty or over 100 MB.')
  let json: unknown
  try {
    json = JSON.parse(await file.text())
  } catch {
    throw new Error('This file is damaged or is not a Crumbs backup.')
  }
  const head = z.object({ format: z.literal('crumbs-backup'), formatVersion: z.number() }).safeParse(json)
  assertValid(head.success, 'This file is not a Crumbs backup.')
  assertValid(head.data!.formatVersion <= BACKUP_FORMAT, 'This backup comes from a newer Crumbs. Update the app first.')
  const result = fileSchema.safeParse(json)
  if (!result.success) throw new Error(`The backup has a value that is not valid (${result.error.issues[0]?.path.join('.') || 'file'}).`)
  const { data: { media, ...library }, exportedAt, appVersion } = result.data
  checkLibrary(library)
  const photos = new Set(media.map(photo => photo.id))
  assertValid(photos.size === media.length, 'The backup has the same photo twice.')
  assertValid(photosIn(library).every(id => photos.has(id)), 'The backup is missing a photo.')
  return { exportedAt, appVersion, library, media: media.map(decode) }
}

/** Replaces the library in one transaction: either all of it changes or none of it does. */
export function replaceLibrary(db: CrumbsDatabase, library: LibraryData, media: Media[], reason: string) {
  return whileReplacing(db, () =>
    db.transaction('rw', [...tablesOf(db), db.media, db.drafts, db.timers], async () => {
      await Promise.all([...tablesOf(db), db.drafts, db.timers].map(table => table.clear()))
      for (const name of LIBRARY_TABLES) await db.table(name).bulkAdd(library[name])
      await db.media.bulkPut(media)
      await db.auditLog.add(audit('library.restored', 'library', reason))
    }))
}
