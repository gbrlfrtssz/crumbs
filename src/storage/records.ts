import type { Table } from 'dexie'
import type { z } from 'zod'
import { newId, nowIso } from '../models/recipe'
import type { Details, RecordBase } from '../models/shared'
import { audit, requireSettings, type CrumbsDatabase } from './database'

/** Shared rules for simple records: checked, revised, audited and never erased. */
export class RecordRepository<T extends RecordBase> {
  constructor(protected readonly db: CrumbsDatabase, protected readonly table: Table<T, string>, private readonly schema: z.ZodType<T>, private readonly label: string) {}

  async list({ deleted = false } = {}): Promise<T[]> {
    return (await this.table.toArray()).filter(item => Boolean(item.deletedAt) === deleted).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }
  async get(id: string): Promise<T | null> { return (await this.table.get(id)) ?? null }
  create(details: Details<T>, reason = ''): Promise<string> {
    return this.write(async deviceId => {
      const at = nowIso(), id = newId()
      await this.table.add(this.schema.parse({ ...details, id, ownerId: 'local', deviceId, revision: 1, createdAt: at, updatedAt: at, deletedAt: null }))
      await this.db.auditLog.add(audit(`${this.label}.created`, id, reason))
      return id
    })
  }
  update(id: string, details: Partial<Details<T>>, reason = 'Changed by the user', actor: 'user' | 'system' = 'user') { return this.change(id, 'updated', reason, details as Partial<T>, actor) }
  setDeleted(id: string, deleted: boolean) {
    return this.change(id, deleted ? 'deleted' : 'restored', 'Chosen by the user', { deletedAt: deleted ? nowIso() : null } as Partial<T>)
  }
  private change(id: string, action: string, reason: string, part: Partial<T>, actor: 'user' | 'system' = 'user') {
    return this.write(async deviceId => {
      const item = await this.table.get(id)
      if (!item) throw new Error('This record no longer exists.')
      await this.table.put(this.schema.parse({ ...item, ...part, deviceId, revision: item.revision + 1, updatedAt: nowIso() }))
      await this.db.auditLog.add(audit(`${this.label}.${action}`, id, reason, actor))
    })
  }
  private write<R>(work: (deviceId: string) => Promise<R>) {
    return this.db.transaction('rw', [this.table, this.db.auditLog, this.db.settings], async () => work((await requireSettings(this.db)).deviceId))
  }
}
