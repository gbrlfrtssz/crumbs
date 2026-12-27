import { DEFAULT_NOTICES, type NoticeSettings, type NoticeState } from '../domain/notices'
import type { CrumbsDatabase } from './database'

/** What was dismissed or snoozed. It belongs to this device and is not in backups. */
export class NoticeRepository {
  constructor(private readonly db: CrumbsDatabase) {}
  states() { return this.db.notices.toArray() }
  dismiss(id: string) { return this.set(id, { dismissedAt: Date.now(), snoozedUntil: null }) }
  snooze(id: string, minutes: number) { return this.set(id, { snoozedUntil: Date.now() + minutes * 60_000 }) }
  announced(id: string) { return this.set(id, { notifiedAt: Date.now() }) }
  async settings(): Promise<NoticeSettings> {
    const saved = (await this.db.settings.get('local'))?.notices
    return { ...DEFAULT_NOTICES, ...saved, kinds: { ...DEFAULT_NOTICES.kinds, ...saved?.kinds } }
  }
  save(notices: NoticeSettings) { return this.db.settings.update('local', { notices }) }
  private set(id: string, part: Partial<NoticeState>) {
    return this.db.transaction('rw', this.db.notices, async () => {
      const old = await this.db.notices.get(id)
      await this.db.notices.put({ id, dismissedAt: null, snoozedUntil: null, notifiedAt: null, ...old, ...part })
      // Old states of things long gone are not worth keeping.
      const rows = await this.db.notices.toArray(), limit = Date.now() - 60 * 24 * 3_600_000
      await this.db.notices.bulkDelete(rows.filter(row => Math.max(row.dismissedAt ?? 0, row.snoozedUntil ?? 0, row.notifiedAt ?? 0) < limit).map(row => row.id))
    })
  }
}
