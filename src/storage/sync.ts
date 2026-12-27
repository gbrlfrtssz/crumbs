import { z } from 'zod'
import { canonical, mergeLibraries, stable, type Conflict, type Side } from '../domain/merge'
import { GitHubRemote, MovedError, type RemoteFile, type RemoteHead } from '../integrations/github'
import { nowIso, type Media } from '../models/recipe'
import { BACKUP_FORMAT, checkLibrary, LIBRARY_TABLES, librarySchema, photoInfoSchema, photosIn, readLibrary, type LibraryData } from './backup'
import { audit, whileReplacing, type CrumbsDatabase } from './database'
import { addPoint, type RecoveryDatabase } from './recovery'

const FILE = 'library.json'
const fileSchema = z.object({ format: z.literal('crumbs-sync'), formatVersion: z.number().int().min(1), appVersion: z.string().max(20), savedAt: z.iso.datetime(), data: librarySchema, photos: z.array(photoInfoSchema).max(10_000) }).strict()

/** The key stays in this device. It is never part of a backup, a recovery point or the shared copy. */
export interface SyncConfig { id: 'config'; repo: string; token: string; auto: boolean; lastAt: string | null; error: string | null; conflicts: Conflict[] }
/** The last copy both sides agreed on. */
interface SyncBase { id: 'base'; commit: string; library: LibraryData }
export type SyncRow = SyncConfig | SyncBase
export type SyncOutcome = 'off' | 'same' | 'synced' | 'conflicts'

class BusyError extends Error {}

export class SyncRepository {
  private running: Promise<SyncOutcome> | null = null
  constructor(private readonly db: CrumbsDatabase, private readonly recovery: RecoveryDatabase, private readonly appVersion: string, private readonly send?: typeof fetch) {}
  async config() { return (await this.db.sync.get('config')) as SyncConfig | undefined }

  async connect(repo: string, token: string) {
    await new GitHubRemote(repo, token, this.send).check()
    const old = await this.config()
    await this.db.transaction('rw', this.db.sync, async () => {
      if (old && old.repo !== repo) await this.db.sync.delete('base')
      await this.db.sync.put({ id: 'config', repo, token, auto: true, lastAt: null, error: null, conflicts: [] })
    })
  }
  /** Forgets the key and the common copy. The library stays here and on GitHub. */
  disconnect() { return this.db.sync.clear() }
  setAuto(auto: boolean) { return this.note({ auto }) }

  /** One at a time. A second call joins the first, unless it brings the user's choices. */
  async run(choices?: ReadonlyMap<string, Side>): Promise<SyncOutcome> {
    if (choices && this.running) await this.running.catch(() => undefined)
    this.running ??= this.attempt(choices ?? new Map()).finally(() => { this.running = null })
    return this.running
  }
  private async attempt(choices: ReadonlyMap<string, Side>): Promise<SyncOutcome> {
    for (let turn = 0; ; turn++) {
      try {
        const outcome = await this.once(choices)
        if (outcome !== 'off' && outcome !== 'conflicts') await this.note({ lastAt: nowIso(), error: null, conflicts: [] })
        return outcome
      } catch (error) {
        if ((error instanceof MovedError || error instanceof BusyError) && turn < 3) continue
        await this.note({ error: error instanceof Error ? error.message : 'Sync stopped.' })
        throw error
      }
    }
  }
  private async note(part: Partial<SyncConfig>) {
    await this.db.transaction('rw', this.db.sync, async () => { const config = await this.db.sync.get('config'); if (config) await this.db.sync.put({ ...config, ...part } as SyncConfig) })
  }

  private async once(choices: ReadonlyMap<string, Side>): Promise<SyncOutcome> {
    const config = await this.config()
    if (!config) return 'off'
    const remote = new GitHubRemote(config.repo, config.token, this.send)
    await remote.check()
    const head = await remote.head(), base = (await this.db.sync.get('base')) as SyncBase | undefined, local = await readLibrary(this.db)
    if (head && base?.commit === head.commit && canonical(local) === canonical(base.library)) return 'same'

    const shared = await this.readShared(remote, head)
    const theirs = shared?.data ?? null
    const { merged, conflicts } = theirs ? mergeLibraries(base?.library ?? null, local, theirs, choices) : { merged: local, conflicts: [] }
    if (conflicts.length) { await this.note({ conflicts, error: null }); return 'conflicts' }
    checkLibrary(merged)
    librarySchema.parse(merged)

    const info = new Map((shared?.photos ?? []).map(photo => [photo.id, photo])), stored = new Set(await this.db.media.toCollection().primaryKeys())
    const wanted = [...new Set(photosIn(merged))], fresh: Media[] = []
    for (const id of wanted.filter(id => !stored.has(id))) {
      const photo = info.get(id), sha = head?.files.get(`photos/${id}.jpg`)
      if (!photo || !sha) throw new Error('A photo is missing from the shared copy. Open Crumbs on the device that has it and sync there first.')
      const data = await remote.read(sha), bytes = new Uint8Array(data)
      if (bytes.length !== photo.bytes || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('A photo in the shared copy is damaged.')
      fresh.push({ ...photo, data })
    }
    if (canonical(merged) !== canonical(local)) await this.apply(local, merged, fresh)

    // Applying adds one line to the audit log, so the shared copy is made from what is stored now.
    const saved = await readLibrary(this.db)
    let commit = head?.commit
    const missing = wanted.filter(id => !head?.files.has(`photos/${id}.jpg`))
    if (!theirs || missing.length || canonical(saved) !== canonical(theirs)) {
      const media = (await this.db.media.bulkGet(photosIn(saved))).filter(photo => photo !== undefined), files: RemoteFile[] = []
      for (const photo of media) if (!head?.files.has(`photos/${photo.id}.jpg`)) files.push({ path: `photos/${photo.id}.jpg`, content: new Uint8Array(photo.data) })
      const all = new Map([...info, ...media.map(({ data: _, ...photo }) => [photo.id, photo] as const)])
      files.push({ path: FILE, content: JSON.stringify(fileSchema.parse({ format: 'crumbs-sync', formatVersion: BACKUP_FORMAT, appVersion: this.appVersion, savedAt: nowIso(), data: saved, photos: [...all.values()] })) })
      commit = await remote.write(head, files, `Crumbs ${this.appVersion}, ${saved.recipes.length} recipes`)
    }
    await this.db.sync.put({ id: 'base', commit: commit!, library: saved })
    return 'synced'
  }

  private async readShared(remote: GitHubRemote, head: RemoteHead | null) {
    const sha = head?.files.get(FILE)
    if (!sha) return null
    let json: unknown
    try { json = JSON.parse(new TextDecoder().decode(await remote.read(sha))) } catch (error) { if (error instanceof SyntaxError) throw new Error('The shared copy is damaged. Nothing was changed. GitHub keeps the earlier ones.'); throw error }
    const version = z.object({ formatVersion: z.number() }).safeParse(json)
    if (version.success && version.data.formatVersion > BACKUP_FORMAT) throw new Error('Another device uses a newer Crumbs. Update this one first.')
    const read = fileSchema.safeParse(json)
    if (!read.success) throw new Error('The shared copy has a value that is not valid. Nothing was changed.')
    checkLibrary(read.data.data)
    return read.data
  }

  /** Writes only what differs, in one transaction, and only if nothing changed since it was read. */
  private async apply(before: LibraryData, merged: LibraryData, photos: Media[]) {
    await addPoint(this.recovery, before, 'before-sync')
    await whileReplacing(this.db, () => this.db.transaction('rw', [...LIBRARY_TABLES.map(name => this.db.table(name)), this.db.media], async () => {
      if (canonical(await readLibrary(this.db)) !== canonical(before)) throw new BusyError('The library changed while syncing.')
      await this.db.media.bulkPut(photos)
      let changed = 0
      for (const name of LIBRARY_TABLES) {
        const old = new Map(before[name].map(row => [row.id, stable(row)])), rows = (merged[name] as { id: string; number?: number }[]).filter(row => old.get(row.id) !== stable(row))
        if (name !== 'auditLog') changed += rows.length
        // Highest first, so a renumbered version never lands on a number still in use.
        await this.db.table(name).bulkPut(rows.sort((a, b) => (b.number ?? 0) - (a.number ?? 0)))
      }
      if (changed) await this.db.auditLog.add(audit('library.synced', 'library', `${changed} ${changed === 1 ? 'record' : 'records'} from another device`, 'system'))
    }))
  }
}
