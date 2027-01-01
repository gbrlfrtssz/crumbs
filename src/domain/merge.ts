// Joins two copies of the library that changed apart. Records that only grow are united. Records
// that change are compared field by field with the last common copy. When both sides changed the
// same thing, nothing is chosen here: the user decides.
import type { LibraryData } from '../storage/backup'

type Row = { id: string } & Record<string, unknown>
export type Side = 'local' | 'remote'
export interface Conflict { id: string; table: keyof LibraryData; recordId: string; label: string; field: string; local: string; remote: string; localAt: string; remoteAt: string }

const GROWS = ['recipeVersions', 'importSources', 'feedings', 'observations', 'auditLog'] as const
const CHANGES = ['recipes', 'starters', 'bakes', 'plans', 'pantry', 'equipment'] as const
/** Fields that only make sense together. */
const TOGETHER: Partial<Record<keyof LibraryData, Record<string, string[]>>> = {
  bakes: { progress: ['status', 'current', 'steps', 'changes', 'startedAt', 'finishedAt'], result: ['rating', 'result', 'review'], photos: ['photoId', 'morePhotos'] },
  plans: { time: ['doughAt', 'expectedAt', 'changes'] },
  starters: { fridge: ['fridgeSince', 'reactivatingSince'] },
}
const STAMPS = ['revision', 'updatedAt', 'deviceId']

/** The same text for the same content, whatever the order of the keys. */
export function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join()}]`
  if (value && typeof value === 'object') return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a < b ? -1 : 1).map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join()}}`
  return JSON.stringify(value) ?? 'null'
}
const byId = (rows: readonly Row[]) => new Map(rows.map(row => [row.id, row]))
export const canonical = (library: LibraryData) => stable(Object.fromEntries(Object.entries(library).map(([table, rows]) => [table, [...rows as Row[]].sort((a, b) => a.id < b.id ? -1 : 1)])))

function describe(table: keyof LibraryData, field: string, row: Row, library: LibraryData): string {
  const value = row[field], list = (items: unknown[]) => items.length ? items.join(', ') : 'Nothing'
  if (table === 'recipes' && field === 'currentVersionId') { const version = library.recipeVersions.find(item => item.id === value); return version ? `${version.content.title}, saved ${version.createdAt.slice(0, 16).replace('T', ' ')} UTC${version.note ? `, ${version.note}` : ''}` : 'Another version' }
  if (table === 'bakes' && field === 'progress') return `${row.status}, step ${Number(row.current) + 1}`
  if (table === 'bakes' && field === 'result') { const review = row.review as { change?: string } | undefined; return list([row.rating ? `${row.rating} of 5` : 'Not rated', row.result, review?.change && `To change: ${review.change}`].filter(Boolean) as string[]) }
  if (field === 'photos' || field === 'photoId') return row.photoId ? 'Has a photo' : 'No photo'
  if (table === 'plans' && field === 'time') return String(row.doughAt)
  if (table === 'starters' && field === 'fridge') return row.fridgeSince ? 'In the fridge' : 'Out of the fridge'
  if (field === 'deletedAt') return value ? 'Deleted' : 'Kept'
  if (Array.isArray(value)) return list(value.map(item => typeof item === 'string' ? item : JSON.stringify(item)))
  if (value && typeof value === 'object') return Object.entries(value).map(([key, item]) => `${key} ${item}`).join(', ')
  return value === null || value === undefined || value === '' ? 'Nothing' : String(value)
}
const LABELS: Record<string, string> = { currentVersionId: 'Current version', progress: 'Progress', result: 'Result', photos: 'Photos', photoId: 'Photo', time: 'Start of the dough', fridge: 'Fridge', deletedAt: 'Deleted or kept', tags: 'Tags', category: 'Category', favourite: 'Favourite' }
const nameOf = (table: keyof LibraryData, row: Row, library: LibraryData): string => {
  if (table === 'recipes') return library.recipeVersions.find(item => item.id === row.currentVersionId)?.content.title ?? 'Recipe'
  return String(row.name ?? row.title ?? (row.content as { title?: string } | undefined)?.title ?? 'Record')
}

function mergeRow(table: keyof LibraryData, base: Row | undefined, local: Row, remote: Row, choices: ReadonlyMap<string, Side>, report: (field: string) => void): Row {
  if (stable(local) === stable(remote)) return remote
  const groups = TOGETHER[table] ?? {}, grouped = new Set(Object.values(groups).flat())
  const keys = [...new Set([...Object.keys(local), ...Object.keys(remote)])].filter(key => !STAMPS.includes(key) && !grouped.has(key))
  const result: Row = { ...remote }
  let mine = false, theirs = false
  for (const [field, members] of [...keys.map(key => [key, [key]] as const), ...Object.entries(groups)]) {
    const read = (row: Row | undefined) => row && stable(members.map(key => row[key] ?? null)), l = read(local), r = read(remote), b = read(base)
    if (l === r) continue
    let side: Side
    if (base && r === b) side = 'local'
    else if (base && l === b) side = 'remote'
    else { const choice = choices.get(`${table}:${local.id}:${field}`); if (!choice) { report(field); continue } side = choice }
    if (side === 'local') { mine = true; for (const key of members) { if (local[key] === undefined) delete result[key]; else result[key] = local[key] } } else theirs = true
  }
  if (!mine) return remote
  const later = String(local.updatedAt) > String(remote.updatedAt) ? local : remote
  return { ...result, updatedAt: later.updatedAt, deviceId: later.deviceId, revision: Math.max(Number(local.revision), Number(remote.revision)) + (theirs || stable({ ...result, revision: 0, updatedAt: 0, deviceId: 0 }) !== stable({ ...local, revision: 0, updatedAt: 0, deviceId: 0 }) ? 1 : 0) }
}

export function mergeLibraries(base: LibraryData | null, local: LibraryData, remote: LibraryData, choices: ReadonlyMap<string, Side> = new Map()): { merged: LibraryData; conflicts: Conflict[] } {
  const merged = {} as Record<string, Row[]>, conflicts: Conflict[] = []
  const rows = (library: LibraryData | null, table: keyof LibraryData) => (library?.[table] ?? []) as unknown as Row[]
  for (const table of GROWS) { const theirs = byId(rows(remote, table)); merged[table] = [...theirs.values(), ...rows(local, table).filter(row => !theirs.has(row.id))] }
  // Two devices can both save a "version 3". The one already shared keeps its number.
  const shared = new Set(rows(remote, 'recipeVersions').map(row => row.id)), highest = new Map<unknown, number>(), taken = new Set<string>()
  for (const row of merged.recipeVersions!) highest.set(row.recipeId, Math.max(highest.get(row.recipeId) ?? 0, Number(row.number)))
  for (const row of rows(remote, 'recipeVersions')) taken.add(`${row.recipeId}/${row.number}`)
  merged.recipeVersions = merged.recipeVersions!.sort((a, b) => Number(shared.has(b.id)) - Number(shared.has(a.id)) || Number(a.number) - Number(b.number)).map(row => {
    if (shared.has(row.id)) return row
    if (!taken.has(`${row.recipeId}/${row.number}`)) { taken.add(`${row.recipeId}/${row.number}`); return row }
    const number = highest.get(row.recipeId)! + 1
    highest.set(row.recipeId, number)
    return { ...row, number }
  })
  for (const table of CHANGES) {
    const before = byId(rows(base, table)), mine = byId(rows(local, table)), theirs = byId(rows(remote, table))
    merged[table] = [...new Set([...theirs.keys(), ...mine.keys()])].map(id => {
      const l = mine.get(id), r = theirs.get(id)
      if (!l || !r) return (l ?? r)!
      return mergeRow(table, before.get(id), l, r, choices, field => conflicts.push({
        id: `${table}:${id}:${field}`, table, recordId: id, label: nameOf(table, l, local), field: LABELS[field] ?? field.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, first => first.toUpperCase()),
        local: describe(table, field, l, local).slice(0, 300), remote: describe(table, field, r, remote).slice(0, 300), localAt: String(l.updatedAt), remoteAt: String(r.updatedAt),
      }))
    })
  }
  return { merged: merged as unknown as LibraryData, conflicts }
}
