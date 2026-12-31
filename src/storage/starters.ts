import { newId, nowIso } from '../models/recipe'
import {
  feedingSchema, observationSchema, starterSchema,
  type Feeding, type FeedingDetails, type Observation, type ObservationDetails, type Starter, type StarterDetails,
} from '../models/starter'
import { currentObservations, feedMarks, timesProblem, type FeedTimes } from '../domain/starters'
import { audit, requireSettings, type CrumbsDatabase } from './database'

const OWNER = 'local'
export interface StarterFile { starter: Starter; feedings: Feeding[]; observations: Observation[] }

export class StarterRepository {
  constructor(private readonly db: CrumbsDatabase) {}

  async list({ deleted = false } = {}): Promise<StarterFile[]> {
    const starters = (await this.db.starters.toArray()).filter(item => Boolean(item.deletedAt) === deleted)
    starters.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    return Promise.all(starters.map(starter => this.fileOf(starter)))
  }
  async get(id: string): Promise<StarterFile | null> {
    const starter = await this.db.starters.get(id)
    return starter ? this.fileOf(starter) : null
  }
  private async fileOf(starter: Starter): Promise<StarterFile> {
    const [feedings, observations] = await Promise.all([
      this.db.feedings.where('starterId').equals(starter.id).toArray(), this.db.observations.where('subjectId').equals(starter.id).toArray(),
    ])
    return { starter, feedings, observations: currentObservations(observations) }
  }

  create(details: StarterDetails): Promise<string> {
    return this.write(async deviceId => {
      const at = nowIso(), id = newId()
      await this.db.starters.add(starterSchema.parse({
        ...details, id, ownerId: OWNER, deviceId, revision: 1, createdAt: at, updatedAt: at, deletedAt: null, fridgeSince: null, reactivatingSince: null,
      }))
      await this.db.auditLog.add(audit('starter.created', id, details.name))
      return id
    })
  }
  update(id: string, details: StarterDetails) { return this.patch(id, 'starter.updated', 'Details changed by the user', details) }
  setDeleted(id: string, deleted: boolean) {
    return this.patch(id, deleted ? 'starter.deleted' : 'starter.restored', 'Chosen by the user', { deletedAt: deleted ? nowIso() : null })
  }
  finishReactivation(id: string) { return this.patch(id, 'starter.reactivated', 'Marked active by the user', { reactivatingSince: null }) }

  /** A correction keeps the old record and points to it. */
  feed(starterId: string, details: FeedingDetails, replaces: string | null = null) { return this.addFeeding(starterId, details, replaces, false) }
  cancelFeeding(feeding: Feeding) { return this.addFeeding(feeding.starterId, feeding, feeding.id, true) }
  private addFeeding(starterId: string, details: FeedingDetails, replaces: string | null, cancelled: boolean) {
    const { at, starterGrams, flourGrams, waterGrams, flour, tempC, startHeightMm, note } = details
    return this.write(async deviceId => {
      if (!await this.db.starters.get(starterId)) throw new Error('This starter no longer exists.')
      const feeding = feedingSchema.parse({
        id: newId(), ownerId: OWNER, deviceId, starterId, at, createdAt: nowIso(), starterGrams, flourGrams, waterGrams, flour, tempC, startHeightMm, note, replaces, cancelled,
      })
      await this.db.feedings.add(feeding)
      if (replaces) await this.db.auditLog.add(audit(cancelled ? 'feeding.removed' : 'feeding.corrected', starterId, `Replaces the feeding of ${at}`))
      return feeding.id
    })
  }
  observe(subjectId: string, details: ObservationDetails) {
    return this.write(async deviceId => {
      const observation = observationSchema.parse({ ...details, id: newId(), ownerId: OWNER, deviceId, subjectId, createdAt: nowIso() })
      await this.db.observations.add(observation)
      return observation.id
    })
  }
  /** Corrects the times of one feed. Every old record is kept and pointed to. */
  setTimes(starterId: string, feedingId: string, times: FeedTimes) {
    return this.write(async deviceId => {
      const starter = await this.db.starters.get(starterId), feed = await this.db.feedings.get(feedingId)
      if (!starter || feed?.starterId !== starterId) throw new Error('This feeding no longer exists.')
      const file = await this.fileOf(starter), marks = feedMarks(feed, file.feedings, file.observations)
      if (file.feedings.some(item => item.replaces === feedingId)) throw new Error('This feeding was changed somewhere else. Open it again.')
      const problem = timesProblem(times, marks, Date.now())
      if (problem) throw new Error(problem)
      const createdAt = nowIso(), iso = (at: number) => new Date(at).toISOString()
      let changed = false
      if (times.fedAt !== marks.times.fedAt) {
        await this.db.feedings.add(feedingSchema.parse({ ...feed, id: newId(), deviceId, createdAt, at: iso(times.fedAt), replaces: feed.id }))
        changed = true
      }
      const set = async (kind: 'peak' | 'falling', records: Observation[], before: number | null, after: number | null) => {
        if (before === after) return
        changed = true
        const [first, ...rest] = records
        for (const old of after === null ? records : rest) await this.db.observations.add(observationSchema.parse({ ...old, id: newId(), deviceId, createdAt, replaces: old.id, cancelled: true }))
        if (after === null) return
        const blank = { ownerId: OWNER, subjectId: starterId, kind, heightMm: null, tempC: null, bubbles: null, consistency: null, aroma: null, note: '' }
        await this.db.observations.add(observationSchema.parse({ ...(first ?? blank), id: newId(), deviceId, createdAt, at: iso(after), ...(first && { replaces: first.id }) }))
      }
      await set('peak', marks.peaks, marks.times.peakAt, times.peakAt)
      await set('falling', marks.falls, marks.times.fellAt, times.fellAt)
      if (changed) await this.db.auditLog.add(audit('starter.timesCorrected', starterId, `Times of the feeding of ${feed.at}`))
      return changed
    })
  }
  /** The move is stored as an event too, because fridge hours count differently. */
  moveFridge(id: string, inside: boolean) {
    const at = nowIso()
    return this.write(async deviceId => {
      const starter = await this.db.starters.get(id)
      if (!starter) throw new Error('This starter no longer exists.')
      if (Boolean(starter.fridgeSince) === inside) return
      await this.db.observations.add(observationSchema.parse({
        id: newId(), ownerId: OWNER, deviceId, subjectId: id, at, createdAt: at, kind: inside ? 'fridge-in' : 'fridge-out',
        heightMm: null, tempC: null, bubbles: null, consistency: null, aroma: null, note: '',
      }))
      await this.db.starters.put(starterSchema.parse({
        ...starter, deviceId, revision: starter.revision + 1, updatedAt: at, fridgeSince: inside ? at : null, reactivatingSince: inside ? null : at,
      }))
      await this.db.auditLog.add(audit(inside ? 'starter.fridgeIn' : 'starter.fridgeOut', id, 'Chosen by the user'))
    })
  }

  private patch(id: string, action: string, reason: string, change: Partial<Starter>) {
    return this.write(async deviceId => {
      const starter = await this.db.starters.get(id)
      if (!starter) throw new Error('This starter no longer exists.')
      await this.db.starters.put(starterSchema.parse({ ...starter, ...change, deviceId, revision: starter.revision + 1, updatedAt: nowIso() }))
      await this.db.auditLog.add(audit(action, id, reason))
    })
  }
  private write<T>(work: (deviceId: string) => Promise<T>) {
    const { starters, feedings, observations, auditLog, settings } = this.db
    return this.db.transaction('rw', [starters, feedings, observations, auditLog, settings], async () => work((await requireSettings(this.db)).deviceId))
  }
}
